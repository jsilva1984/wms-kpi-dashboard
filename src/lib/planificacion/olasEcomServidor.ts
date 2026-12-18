// Solo servidor: Planeamiento › Olas Ecom (F5). Lee los pedidos Ecom pendientes del WMS en vivo (cuenta de
// planificación), arma la propuesta con las reglas puras de olasEcomReglas.ts y ejecuta las corridas ola por ola.
// La autorización final la hacen las RPC (olas_ecom_*); las lecturas de tablas van con RLS.
//
// ESCRITURA EN EL WMS: solo `ejecutarSiguiente`, vía `sesion.escribirFormTexto("wms/planificar_picking", …)`.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { FILTROS_ECOM } from "@/lib/ingesta/mappers";
import { leerPaginado, llamarRpc } from "@/lib/maestros/supabase";
import { mensajeDe } from "@/lib/planificacion/grtEjecucion";
import { ErrorGrt } from "@/lib/planificacion/grtServidor";
import { ejecutarOla, type DepsOlaEcom, type ResultadoOlaEcom } from "@/lib/planificacion/olasEcomEjecucion";
import {
  ErrorFiltroOlas,
  clasificarFilas,
  mismasOlas,
  proponerOlas,
  unidadesDe,
  type ClasificacionEcom,
  type GrupoEcom,
} from "@/lib/planificacion/olasEcomReglas";
import { abrirSesionPlanificacion, leerIdsDeUsuarios, leerSectores } from "@/lib/planificacion/wms";
import { WmsError, type SesionWms } from "@/lib/wms/cliente";
import { fechaHaceDias, pedirTodo } from "@/lib/wms/paginar";
import {
  DATOS_COURIER,
  DIAS_LECTURA_ECOM,
  TIPOS_OLA_ECOM,
  modalidadDe,
  pickerDe,
  sectorDe,
  type CorridaEcom,
  type CourierEcom,
  type CrearCorridaEcomBody,
  type FiltroOlasEcom,
  type OlaEcom,
  type PropuestaOlasEcomResponse,
  type SiguienteEcomResponse,
} from "@/schemas/planificacion/olasEcom";

/* ---------------- Lectura del WMS ---------------- */

/** Tope de unidades del filtro; fuera de rango → ErrorGrt INVALIDO (400). */
function unidadesValidadas(filtro: FiltroOlasEcom): number {
  try {
    return unidadesDe(filtro);
  } catch (err) {
    if (err instanceof ErrorFiltroOlas) throw new ErrorGrt("INVALIDO", err.message);
    throw err;
  }
}

/**
 * Pedidos Ecom del courier, normales y same day ("" = sin filtrar: el "0" del WMS tampoco filtra), solo pendientes de
 * picking, desde DIAS_LECTURA_ECOM días atrás. `pedirTodo` arranca con pendientes_picking "0" y los filtros lo pisan.
 */
async function leerPendientes(sesion: SesionWms, courier: CourierEcom): Promise<ClasificacionEcom> {
  const filas = await pedirTodo(sesion, "pedido/find_by", fechaHaceDias(DIAS_LECTURA_ECOM), {
    ...FILTROS_ECOM,
    canal: DATOS_COURIER[courier].canal,
    pendientes_picking: "1",
    es_sameday: "",
  });
  return clasificarFilas(filas, courier);
}

function propuestaDe(clasificacion: ClasificacionEcom, filtro: FiltroOlasEcom): PropuestaOlasEcomResponse {
  const { olas, sobrantes, unidades, incluirSu } = proponerOlas(clasificacion.porGrupo, filtro);
  const grupos: [GrupoEcom, boolean][] = [
    ["normal", false],
    ["sameday", true],
  ];
  return {
    filtro: { courier: filtro.courier, sameday: filtro.sameday, tipo: filtro.tipo, unidades, incluirSu, incompleta: filtro.incompleta },
    leidoEn: new Date().toISOString(),
    conteos: grupos.flatMap(([g, sameday]) =>
      TIPOS_OLA_ECOM.map((tipo) => {
        const lista = clasificacion.porGrupo[g][tipo];
        return { sameday, tipo, pedidos: lista.length, unidades: lista.reduce((s, p) => s + p.unidades, 0) };
      }),
    ),
    olas,
    sobrantes,
    descartados: clasificacion.descartados,
    sector: sectorDe(filtro.tipo),
    picker: pickerDe(filtro.tipo),
    modalidad: modalidadDe(filtro.tipo),
  };
}

/** GET de la propuesta: lee el WMS en vivo y arma las olas del filtro (no guarda nada). */
export async function leerPropuesta(filtro: FiltroOlasEcom): Promise<PropuestaOlasEcomResponse> {
  unidadesValidadas(filtro);
  const sesion = await abrirSesionPlanificacion();
  return propuestaDe(await leerPendientes(sesion, filtro.courier), filtro);
}

/* ---------------- Corridas: lectura ---------------- */

const iso = (v: string) => new Date(v).toISOString();
const IdSchema = z.coerce.number().int().positive();

const CorridaRowSchema = z.object({
  id: IdSchema,
  estado: z.enum(["en_curso", "completa", "cortada", "cancelada", "error"]),
  courier: z.enum(["intralog", "meli"]),
  sameday: z.boolean(),
  tipo: z.enum(TIPOS_OLA_ECOM),
  sector_id: z.coerce.number().int().nullable(),
  sector_nombre: z.string().nullable(),
  picker_id: z.coerce.number().int().nullable(),
  picker_sso: z.string().nullable(),
  modalidad: z.enum(["SM", "SU"]),
  pausa_seg: z.number().int(),
  olas_pedidas: z.number().int(),
  cortada_por_fallas: z.boolean(),
  mensaje: z.string().nullable(),
  creada_por_email: z.string().nullable(),
  creada_en: z.string(),
  finalizada_en: z.string().nullable(),
});
type CorridaRow = z.infer<typeof CorridaRowSchema>;
const COLUMNAS_CORRIDA =
  "id, estado, courier, sameday, tipo, sector_id, sector_nombre, picker_id, picker_sso, modalidad, pausa_seg, olas_pedidas, cortada_por_fallas, mensaje, creada_por_email, creada_en, finalizada_en";

const OlaRowSchema = z.object({
  id: IdSchema,
  corrida_id: IdSchema,
  orden: z.number().int(),
  nombre: z.string(),
  dia: z.string(),
  pedidos: z.number().int(),
  unidades: z.number().int(),
  desde: z.string().nullable(),
  hasta: z.string().nullable(),
  estado: z.enum(["pendiente", "ok", "error", "omitida", "cancelada"]),
  mensaje: z.string().nullable(),
  ejecutada_en: z.string().nullable(),
});
type OlaRow = z.infer<typeof OlaRowSchema>;
const COLUMNAS_OLA = "id, corrida_id, orden, nombre, dia, pedidos, unidades, desde, hasta, estado, mensaje, ejecutada_en";

const aOla = (r: OlaRow): OlaEcom => ({
  id: r.id,
  orden: r.orden,
  nombre: r.nombre,
  dia: r.dia.slice(0, 10),
  pedidos: r.pedidos,
  unidades: r.unidades,
  desde: r.desde ?? "",
  hasta: r.hasta ?? "",
  estado: r.estado,
  mensaje: r.mensaje,
  ejecutadaEn: r.ejecutada_en ? iso(r.ejecutada_en) : null,
});

function aCorrida(c: CorridaRow, olas: OlaRow[]): CorridaEcom {
  const contar = (estado: OlaRow["estado"]) => olas.filter((o) => o.estado === estado).length;
  return {
    id: c.id,
    estado: c.estado,
    courier: c.courier,
    sameday: c.sameday,
    tipo: c.tipo,
    sector: c.sector_nombre ?? sectorDe(c.tipo),
    picker: c.picker_sso,
    modalidad: c.modalidad,
    pausaSeg: c.pausa_seg,
    olasPedidas: c.olas_pedidas,
    olasOk: contar("ok"),
    olasError: contar("error"),
    olasOmitidas: contar("omitida"),
    olasCanceladas: contar("cancelada"),
    olasPendientes: contar("pendiente"),
    cortadaPorFallas: c.cortada_por_fallas,
    mensaje: c.mensaje,
    creadaPor: c.creada_por_email,
    creadaEn: iso(c.creada_en),
    finalizadaEn: c.finalizada_en ? iso(c.finalizada_en) : null,
    olas: olas.map(aOla),
  };
}

/** Olas de las corridas (paginado: una corrida puede tener cientos). Sin paquete_ids, que no hacen falta para mostrar. */
async function leerOlas(supabase: SupabaseClient, corridaIds: number[]): Promise<OlaRow[]> {
  if (corridaIds.length === 0) return [];
  return leerPaginado("olas_ecom_olas", OlaRowSchema, (d, h) =>
    supabase.from("olas_ecom_olas").select(COLUMNAS_OLA).in("corrida_id", corridaIds).order("corrida_id").order("orden").range(d, h),
  );
}

async function conOlas(supabase: SupabaseClient, filas: CorridaRow[]): Promise<CorridaEcom[]> {
  const olas = await leerOlas(
    supabase,
    filas.map((c) => c.id),
  );
  return filas.map((c) =>
    aCorrida(
      c,
      olas.filter((o) => o.corrida_id === c.id),
    ),
  );
}

async function leerCorridaRow(supabase: SupabaseClient, corridaId: number): Promise<CorridaRow> {
  const { data, error } = await supabase.from("olas_ecom_corridas").select(COLUMNAS_CORRIDA).eq("id", corridaId).maybeSingle();
  if (error) throw new Error(`leer olas_ecom_corridas: ${error.message}`);
  if (!data) throw new ErrorGrt("NO_ENCONTRADO", "No existe la corrida (o no tenés permiso para verla).");
  return CorridaRowSchema.parse(data);
}

/** Últimas 10 corridas (la en curso primero) con sus olas. */
export async function leerCorridas(supabase: SupabaseClient): Promise<CorridaEcom[]> {
  const { data, error } = await supabase.from("olas_ecom_corridas").select(COLUMNAS_CORRIDA).order("id", { ascending: false }).limit(10);
  if (error) throw new Error(`leer olas_ecom_corridas: ${error.message}`);
  const filas = z.array(CorridaRowSchema).parse(data ?? []);
  filas.sort((a, b) => Number(b.estado === "en_curso") - Number(a.estado === "en_curso"));
  return conOlas(supabase, filas);
}

export async function leerCorrida(supabase: SupabaseClient, corridaId: number): Promise<CorridaEcom> {
  const [c] = await conOlas(supabase, [await leerCorridaRow(supabase, corridaId)]);
  if (!c) throw new ErrorGrt("NO_ENCONTRADO", "No existe la corrida.");
  return c;
}

/* ---------------- Corridas: crear / cancelar ---------------- */

/**
 * Crea una corrida (no escribe en el WMS todavía): relee el WMS, rearma la propuesta con el mismo filtro y exige que
 * cada ola pedida sea una de las propuestas (mismos paquetes). Resuelve el sector y el picker del tipo de ola.
 */
export async function crearCorrida(supabase: SupabaseClient, body: CrearCorridaEcomBody): Promise<CorridaEcom> {
  const { filtro } = body;
  unidadesValidadas(filtro);
  const sectorNombre = sectorDe(filtro.tipo);
  const pickerSso = pickerDe(filtro.tipo);

  const sesion = await abrirSesionPlanificacion();
  const [clasificacion, sectores, usuarios] = await Promise.all([
    leerPendientes(sesion, filtro.courier),
    leerSectores(sesion),
    pickerSso ? leerIdsDeUsuarios(sesion, [pickerSso]) : Promise.resolve(null),
  ]);

  const propuesta = propuestaDe(clasificacion, filtro);
  const emparejadas = mismasOlas(body.olas, propuesta.olas);
  if (!emparejadas.ok) {
    throw new ErrorGrt("CONFLICTO", "La propuesta cambió desde que la viste (alguien planificó o entraron pedidos). Volvé a leer.");
  }

  const sector = sectores.find((s) => s.nombre === sectorNombre);
  if (!sector) throw new WmsError("WMS_ERROR", `No encontré el sector ${sectorNombre} en el WMS: no se creó la corrida.`);
  const pickerId = pickerSso ? (usuarios?.ids[pickerSso] ?? null) : null;
  if (pickerSso && pickerId === null) throw new WmsError("WMS_ERROR", `No encontré el picker ${pickerSso} en el WMS: no se creó la corrida.`);

  const nuevo = await llamarRpc(supabase, "olas_ecom_crear_corrida", {
    p_corrida: {
      courier: filtro.courier,
      sameday: filtro.sameday,
      tipo: filtro.tipo,
      parametros: { unidades: propuesta.filtro.unidades, incluirSu: propuesta.filtro.incluirSu, incompleta: filtro.incompleta },
      sector_id: sector.id,
      sector_nombre: sector.nombre,
      picker_id: pickerId,
      picker_sso: pickerSso,
      modalidad: modalidadDe(filtro.tipo),
      pausa_seg: body.pausaSeg,
    },
    p_olas: emparejadas.olas.map((o) => ({
      nombre: o.nombre,
      dia: o.dia,
      motivo: o.motivo,
      pedidos: o.pedidos,
      unidades: o.unidades,
      paquete_ids: o.paqueteIds,
      desde: o.desde,
      hasta: o.hasta,
    })),
  });
  return leerCorrida(supabase, z.coerce.number().int().parse(nuevo));
}

/** Cancela la corrida: las olas sin ejecutar quedan `cancelada`. */
export async function cancelarCorrida(supabase: SupabaseClient, corridaId: number): Promise<CorridaEcom> {
  await llamarRpc(supabase, "olas_ecom_cancelar", { p_corrida: corridaId });
  return leerCorrida(supabase, corridaId);
}

/* ---------------- Corridas: ejecutar ---------------- */

const TomarRowSchema = z.array(z.object({ ola_id: z.coerce.number().int().positive().nullable(), ocupado: z.boolean(), fallas_seguidas: z.number().int() }));

const OlaEnvioSchema = z.object({
  id: IdSchema,
  nombre: z.string(),
  dia: z.string(),
  paquete_ids: z.array(z.coerce.number().int().positive()).min(1),
});

/** Día anterior (YYYY-MM-DD) por las dudas de la zona horaria entre el WMS y el día guardado. */
function diaAnterior(dia: string): string {
  const d = new Date(`${dia.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return fechaHaceDias(DIAS_LECTURA_ECOM);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Deps reales contra el WMS (cuenta de planificación). Estado de los paquetes = `pedido/find_by` SIN el filtro de
 * pendientes (un pedido ya planificado sale de ese listado), del canal y la modalidad de la corrida, desde el día
 * anterior al de la ola. El único envío es el submit de "Planificación de picking consolidado" (ECOM).
 */
function depsWms(sesion: SesionWms, corrida: CorridaRow, desde: string): DepsOlaEcom {
  return {
    estadoPaquetes: () =>
      pedirTodo(sesion, "pedido/find_by", desde, {
        ...FILTROS_ECOM,
        canal: DATOS_COURIER[corrida.courier].canal,
        pendientes_picking: "0",
        es_sameday: corrida.sameday ? "1" : "",
      }),
    enviar: async (form) => ({ status: 200, cuerpo: await sesion.escribirFormTexto("wms/planificar_picking", form) }),
    esperar: (ms) => new Promise((ok) => setTimeout(ok, ms)),
  };
}

/**
 * Ejecuta la siguiente ola pendiente de la corrida: la toma (nadie más la ejecuta), la manda al WMS verificando antes
 * y después, y guarda el resultado (la RPC lleva las fallas seguidas y corta la corrida). Sin olas libres devuelve
 * `ola: null` y `continuar` = sigue en curso y otra ola está tomada por otro pedido.
 */
export async function ejecutarSiguiente(supabase: SupabaseClient, corridaId: number): Promise<SiguienteEcomResponse> {
  const tomado = TomarRowSchema.parse(await llamarRpc(supabase, "olas_ecom_tomar", { p_corrida: corridaId }))[0];
  if (!tomado?.ola_id) {
    const corrida = await leerCorrida(supabase, corridaId);
    return { corrida, ola: null, continuar: corrida.estado === "en_curso" && tomado?.ocupado === true };
  }
  const olaId = tomado.ola_id;
  const [olaRes, corridaRow] = await Promise.all([
    supabase.from("olas_ecom_olas").select("id, nombre, dia, paquete_ids").eq("id", olaId).maybeSingle(),
    leerCorridaRow(supabase, corridaId),
  ]);
  if (olaRes.error) throw new Error(`leer olas_ecom_olas: ${olaRes.error.message}`);

  let r: ResultadoOlaEcom;
  const ola = OlaEnvioSchema.safeParse(olaRes.data);
  if (!ola.success) {
    r = { resultado: "error", mensaje: "La ola guardada no se pudo leer (sin paquetes o ilegible): no se envió.", envio: null };
  } else if (corridaRow.sector_id === null || (corridaRow.modalidad === "SM" && corridaRow.picker_id === null)) {
    r = { resultado: "error", mensaje: "La corrida no tiene sector o picker del WMS: no se envió la ola.", envio: null };
  } else {
    try {
      const sesion = await abrirSesionPlanificacion();
      r = await ejecutarOla(
        {
          nombre: ola.data.nombre,
          paqueteIds: ola.data.paquete_ids,
          sectorId: corridaRow.sector_id,
          pickerId: corridaRow.modalidad === "SU" ? null : corridaRow.picker_id,
          modalidad: corridaRow.modalidad,
        },
        depsWms(sesion, corridaRow, diaAnterior(ola.data.dia)),
      );
    } catch (err) {
      // Sin sesión del WMS (o caída) antes de enviar: la ola queda con error y no cuenta como envío.
      r = { resultado: "error", mensaje: `No se pudo planificar: ${mensajeDe(err)}`, envio: null };
    }
  }

  await llamarRpc(supabase, "olas_ecom_resultado", { p_ola: olaId, p_resultado: r.resultado, p_mensaje: r.mensaje, p_envio: r.envio });
  const corrida = await leerCorrida(supabase, corridaId);
  return { corrida, ola: corrida.olas.find((o) => o.id === olaId) ?? null, continuar: corrida.estado === "en_curso" };
}
