// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { ErrorSupabase, llamarRpc } from "@/lib/maestros/supabase";
import {
  clasificar,
  clientesDe,
  elegirSucursal,
  errorDeResultado,
  esPdf,
  filtrarClientes,
  formRemitos,
  formReasignar,
  necesitaReasignar,
  palletDelContenedor,
  preDelContenedor,
} from "@/lib/predespacho/logica";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { abrirSesionWms, WmsError, type SesionWms } from "@/lib/wms/cliente";
import {
  ContenedorValidadoSchema,
  EstadoPlanSchema,
  ResultadoContenedorSchema,
  VALIDACION_INCLUIBLE,
  type ClienteWms,
  type ContenedorValidado,
  type CrearPlanBody,
  type EstadoPlan,
  type Plan,
  type PredespachoResponse,
  type ResultadoContenedor,
} from "@/schemas/predespacho/predespacho";

/** Error con código propio para las rutas (409 EN_CURSO, 400 DATOS_INVALIDOS, 404 NO_ENCONTRADO). */
export class ErrorPredespacho extends Error {
  constructor(
    readonly codigo: "EN_CURSO" | "DATOS_INVALIDOS" | "NO_ENCONTRADO",
    mensaje: string,
  ) {
    super(mensaje);
    this.name = "ErrorPredespacho";
  }
}

/** Consultas de lectura al WMS a la vez al validar. */
const EN_PARALELO = 6;
/** Pre despacho: hasta 2 años atrás (como el Seguimiento). */
const DIAS_PRE = 730;

function restarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}

const leerPre = async (sesion: SesionWms, contenedor: string) =>
  preDelContenedor(
    await sesion.getJson("pallet/find_pre_despacho", new URLSearchParams({ fecha_desde: restarDias(hoyArgentina(), DIAS_PRE), numero: contenedor })),
    contenedor,
  );

const leerPallet = async (sesion: SesionWms, contenedor: string) =>
  palletDelContenedor(
    await sesion.getJson("pallet/find_by_paginated", new URLSearchParams({ numero: contenedor, page: "1", start: "0", limit: "25" })),
    contenedor,
  );

/* ---------------- Clientes del WMS (cache por instancia, 10 min) ---------------- */

let cacheClientes: { hasta: number; lista: ClienteWms[] } | null = null;

async function clientesWms(sesion?: SesionWms): Promise<ClienteWms[]> {
  if (cacheClientes && cacheClientes.hasta > Date.now()) return cacheClientes.lista;
  const s = sesion ?? (await abrirSesionWms());
  const lista = clientesDe(await s.getJson("cliente/find_all", new URLSearchParams()));
  cacheClientes = { hasta: Date.now() + 10 * 60_000, lista };
  return lista;
}

export async function buscarClientes(q: string): Promise<ClienteWms[]> {
  if (q.trim().length < 2) return [];
  return filtrarClientes(await clientesWms(), q);
}

async function clientePorId(clienteId: number, sesion?: SesionWms): Promise<ClienteWms> {
  const c = (await clientesWms(sesion)).find((x) => x.clienteId === clienteId);
  if (!c) throw new ErrorPredespacho("DATOS_INVALIDOS", "El cliente elegido no existe en el WMS.");
  return c;
}

/* ---------------- Planes (Supabase) ---------------- */

const COLUMNAS =
  "id, nombre, cliente_wms_id, cliente_codigo, cliente_nombre, contenedores, unidades, estado, creado_por_email, creado_en, ejecutado_por_email, ejecutado_en, resultados, mensaje, tiene_pdf";

const PlanRow = z.object({
  id: z.string(),
  nombre: z.string(),
  cliente_wms_id: z.number(),
  cliente_codigo: z.string(),
  cliente_nombre: z.string(),
  contenedores: z.array(ContenedorValidadoSchema),
  unidades: z.coerce.number(),
  estado: EstadoPlanSchema,
  creado_por_email: z.string().nullable(),
  creado_en: z.string(),
  ejecutado_por_email: z.string().nullable(),
  ejecutado_en: z.string().nullable(),
  resultados: z.array(ResultadoContenedorSchema),
  mensaje: z.string().nullable(),
  tiene_pdf: z.boolean(),
});
const iso = (s: string | null) => (s ? new Date(s).toISOString() : null);

function aPlan(r: z.infer<typeof PlanRow>): Plan {
  return {
    id: r.id,
    nombre: r.nombre,
    clienteId: r.cliente_wms_id,
    clienteCodigo: r.cliente_codigo,
    clienteNombre: r.cliente_nombre,
    contenedores: r.contenedores,
    unidades: r.unidades,
    estado: r.estado,
    creadoPor: r.creado_por_email,
    creadoEn: new Date(r.creado_en).toISOString(),
    ejecutadoPor: r.ejecutado_por_email,
    ejecutadoEn: iso(r.ejecutado_en),
    resultados: r.resultados,
    mensaje: r.mensaje,
    tienePdf: r.tiene_pdf,
  };
}

export async function leerPlan(supabase: SupabaseClient, id: string): Promise<Plan> {
  const { data, error } = await supabase.from("predespacho_planes").select(COLUMNAS).eq("id", id).maybeSingle();
  if (error) throw new ErrorSupabase("leer predespacho_planes", error);
  if (!data) throw new ErrorPredespacho("NO_ENCONTRADO", "El plan no existe.");
  return aPlan(PlanRow.parse(data));
}

export async function leerVista(supabase: SupabaseClient, puedeEjecutar: boolean): Promise<PredespachoResponse> {
  const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [pend, ejec] = await Promise.all([
    supabase.from("predespacho_planes").select(COLUMNAS).in("estado", ["PENDIENTE", "EJECUTANDO"]).order("creado_en").limit(200),
    supabase
      .from("predespacho_planes")
      .select(COLUMNAS)
      .in("estado", ["EJECUTADO", "PARCIAL", "ERROR"])
      .gte("ejecutado_en", desde)
      .order("ejecutado_en", { ascending: false })
      .limit(200),
  ]);
  if (pend.error) throw new ErrorSupabase("leer predespacho_planes", pend.error);
  if (ejec.error) throw new ErrorSupabase("leer predespacho_planes", ejec.error);
  return {
    pendientes: z.array(PlanRow).parse(pend.data ?? []).map(aPlan),
    ejecutados: z.array(PlanRow).parse(ejec.data ?? []).map(aPlan),
    puedeEjecutar,
  };
}

/** Contenedor → nombre del plan pendiente (o en ejecución) que ya lo tiene. */
async function enOtrosPlanes(supabase: SupabaseClient): Promise<Map<string, string>> {
  const { data, error } = await supabase
    .from("predespacho_planes")
    .select("nombre, contenedores")
    .in("estado", ["PENDIENTE", "EJECUTANDO"])
    .limit(500);
  if (error) throw new ErrorSupabase("leer predespacho_planes", error);
  const filas = z.array(z.object({ nombre: z.string(), contenedores: z.array(z.looseObject({ contenedor: z.string() })) })).parse(data ?? []);
  const mapa = new Map<string, string>();
  for (const p of filas) for (const c of p.contenedores) mapa.set(c.contenedor, p.nombre);
  return mapa;
}

/* ---------------- Validar y crear ---------------- */

export async function validar(supabase: SupabaseClient, contenedores: readonly string[], clienteId: number): Promise<ContenedorValidado[]> {
  const sesion = await abrirSesionWms();
  const [cliente, otros] = await Promise.all([clientePorId(clienteId, sesion), enOtrosPlanes(supabase)]);
  const salida: ContenedorValidado[] = new Array<ContenedorValidado>(contenedores.length);
  let i = 0;
  const trabajador = async () => {
    while (i < contenedores.length) {
      const k = i++;
      const c = contenedores[k];
      const pre = await leerPre(sesion, c);
      const otroPlan = otros.get(c) ?? null;
      salida[k] = {
        contenedor: c,
        validacion: clasificar(pre, cliente.codigo, otroPlan !== null),
        clienteActual: pre[0]?.cliente ?? null,
        unidades: pre[0]?.unidades ?? null,
        remito: pre.find((p) => p.remito)?.remito ?? null,
        otroPlan,
      };
    }
  };
  await Promise.all(Array.from({ length: Math.min(EN_PARALELO, contenedores.length) }, trabajador));
  return salida;
}

/** Revalida en el WMS y guarda el plan con los contenedores incluibles. */
export async function crearPlan(supabase: SupabaseClient, body: CrearPlanBody): Promise<void> {
  const validados = await validar(supabase, body.contenedores, body.clienteId);
  const incluidos = validados.filter((v) => VALIDACION_INCLUIBLE[v.validacion]);
  if (incluidos.length === 0) {
    throw new ErrorPredespacho("DATOS_INVALIDOS", "Ningún contenedor se puede predespachar (sin Pre despacho, con remito o en otro plan).");
  }
  const cliente = await clientePorId(body.clienteId);
  await llamarRpc(supabase, "predespacho_crear", {
    p_nombre: body.nombre,
    p_cliente_id: cliente.clienteId,
    p_cliente_codigo: cliente.codigo,
    p_cliente_nombre: cliente.nombre,
    p_contenedores: incluidos,
  });
}

/* ---------------- Ejecutar (ESCRIBE en el WMS) ---------------- */

function mensajeWms(err: unknown): string {
  if (err instanceof WmsError) {
    if (err.codigo === "WMS_LOGIN") {
      return "El WMS rechazó la operación con el usuario del tablero (sesión inválida o sin rol para editar contenedores / imprimir remitos).";
    }
    if (err.codigo === "FALTA_CONFIG_WMS") return "Falta configurar el acceso al WMS en el servidor.";
    return err.message;
  }
  return err instanceof Error ? err.message : "Error inesperado.";
}

/**
 * Ejecuta un plan: reasigna al destino lo que haga falta, genera los remitos con un único POST y verifica cada uno.
 * Siempre deja el plan en EJECUTADO / PARCIAL / ERROR con el detalle por contenedor.
 */
export async function ejecutarPlan(supabase: SupabaseClient, planId: string): Promise<Plan> {
  const plan = await leerPlan(supabase, planId);
  const tomado = z.boolean().parse(await llamarRpc(supabase, "predespacho_iniciar", { p_id: planId }));
  if (!tomado) throw new ErrorPredespacho("EN_CURSO", `El plan "${plan.nombre}" ya se ejecutó o se está ejecutando.`);

  const resultados = new Map<string, ResultadoContenedor>(
    plan.contenedores.map((c) => [c.contenedor, { contenedor: c.contenedor, ok: false, reasignadoDesde: null, remito: null, error: "No se procesó." }]),
  );
  const actualizar = (c: string, cambios: Partial<ResultadoContenedor>) => {
    const previo = resultados.get(c);
    if (previo) resultados.set(c, { ...previo, ...cambios });
  };
  const fallar = (c: string, error: string) => actualizar(c, { ok: false, error });
  let mensaje: string | null = null;
  let pdf: string | null = null;

  try {
    const sesion = await abrirSesionWms();
    const suc = elegirSucursal(
      await sesion.getJson("sucursal/find_by", new URLSearchParams({ deleted: "false", "cliente.clienteId": String(plan.clienteId) })),
      plan.clienteCodigo,
    );
    if ("error" in suc) throw new ErrorPredespacho("DATOS_INVALIDOS", suc.error);

    // 1. Reasignar al destino lo que haga falta (de a uno).
    const listos: { contenedor: string; palletId: number }[] = [];
    for (const { contenedor } of plan.contenedores) {
      try {
        const pre = await leerPre(sesion, contenedor);
        if (pre.length === 0) {
          fallar(contenedor, "Ya no figura en Pre despacho.");
          continue;
        }
        const conRemito = pre.find((p) => p.generado);
        if (conRemito) {
          fallar(contenedor, `Ya tenía el remito ${conRemito.remito ?? "generado"}; no se tocó.`);
          continue;
        }
        const pallet = await leerPallet(sesion, contenedor);
        const palletId = typeof pallet?.palletId === "number" ? pallet.palletId : null;
        if (!pallet || palletId === null) {
          fallar(contenedor, "No se encontró el contenedor en el WMS.");
          continue;
        }
        if (necesitaReasignar(pallet, plan.clienteId, suc.sucursalId)) {
          const errValidar = errorDeResultado(await sesion.escribirJson("pallet/validar_edicion", { palletId }));
          if (errValidar) {
            fallar(contenedor, `El WMS no permite editarlo: ${errValidar}`);
            continue;
          }
          console.info(`[predespacho] reasignar ${contenedor} → cliente ${plan.clienteCodigo} (plan ${planId})`);
          const errAct = errorDeResultado(
            await sesion.escribirForm("pallet/actualizar", formReasignar(pallet, plan.clienteId, suc.sucursalId)),
          );
          if (errAct) {
            fallar(contenedor, `No se pudo reasignar: ${errAct}`);
            continue;
          }
          const despues = await leerPallet(sesion, contenedor);
          if (!despues || necesitaReasignar(despues, plan.clienteId, suc.sucursalId)) {
            fallar(contenedor, "Se reasignó pero el WMS no muestra el cliente o el lugar de entrega nuevos.");
            continue;
          }
          actualizar(contenedor, { reasignadoDesde: pre[0]?.cliente ?? "otro cliente" });
        }
        listos.push({ contenedor, palletId });
      } catch (err) {
        fallar(contenedor, mensajeWms(err));
        if (err instanceof WmsError && err.codigo === "WMS_LOGIN") throw err;
      }
    }

    // 2. Generar los remitos (un solo POST) y 3. verificar cada uno (aunque el POST falle, puede haberlos generado).
    if (listos.length > 0) {
      console.info(`[predespacho] remitos de ${listos.length} contenedor(es) (plan ${planId})`);
      try {
        const archivo = await sesion.escribirFormArchivo("despacho/imprimir_pre_remito_pdf", formRemitos(listos.map((l) => l.palletId)));
        if (esPdf(archivo.bytes)) pdf = Buffer.from(archivo.bytes).toString("base64");
        else mensaje = `El WMS no devolvió el PDF: ${new TextDecoder().decode(archivo.bytes.slice(0, 300)).trim() || "respuesta vacía"}`;
      } catch (err) {
        mensaje = `Error al generar los remitos: ${mensajeWms(err)}`;
      }
      for (const { contenedor } of listos) {
        try {
          const gen = (await leerPre(sesion, contenedor)).find((p) => p.generado);
          if (gen) actualizar(contenedor, { ok: true, remito: gen.remito, error: null });
          else fallar(contenedor, "El WMS no generó el remito.");
        } catch (err) {
          fallar(contenedor, `No se pudo verificar el remito: ${mensajeWms(err)}`);
        }
      }
    } else {
      mensaje = "Ningún contenedor quedó listo para generar el remito.";
    }
  } catch (err) {
    mensaje = err instanceof ErrorPredespacho ? err.message : mensajeWms(err);
    if (!(err instanceof ErrorPredespacho) && !(err instanceof WmsError)) console.error("[predespacho] ejecutar:", err);
  }

  const lista = [...resultados.values()];
  const oks = lista.filter((r) => r.ok).length;
  const estado: EstadoPlan = oks === 0 ? "ERROR" : oks === lista.length ? "EJECUTADO" : "PARCIAL";
  await llamarRpc(supabase, "predespacho_terminar", { p_id: planId, p_estado: estado, p_resultados: lista, p_mensaje: mensaje, p_pdf: pdf });
  return leerPlan(supabase, planId);
}

/** PDF guardado de un plan (o null). */
export async function leerPdf(supabase: SupabaseClient, planId: string): Promise<{ nombre: string; bytes: Buffer } | null> {
  const { data, error } = await supabase.from("predespacho_planes").select("nombre, pdf").eq("id", planId).maybeSingle();
  if (error) throw new ErrorSupabase("leer predespacho_planes", error);
  const r = z.object({ nombre: z.string(), pdf: z.string().nullable() }).nullable().parse(data);
  if (!r?.pdf) return null;
  return { nombre: r.nombre, bytes: Buffer.from(r.pdf, "base64") };
}
