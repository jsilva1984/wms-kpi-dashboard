// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import {
  agruparOlas,
  CajasGuiaWmsSchema,
  clavePedido,
  ContenidoWmsSchema,
  esCajaDePedido,
  EstadosWmsSchema,
  GrupoTiendaWmsSchema,
  GuiasWmsSchema,
  hitosDe,
  instanteAr,
  LineasOlaWmsSchema,
  mercaderiaPorPedido,
  pedidosDeCaja,
  PedidoTiendaWmsSchema,
  PreDespachoWmsSchema,
  tipoDe,
  type PedidoTiendaWms,
} from "@/lib/ciclo/mapear";
import { fmtEntero } from "@/lib/format";
import { correrEjecucion, progreso } from "@/lib/ingesta/ejecutar";
import { cargarMaestros } from "@/lib/maestros/cargar";
import { llamarRpc } from "@/lib/maestros/supabase";
import { aplicarTemporal, regiaEl } from "@/lib/maestros/temporales";
import { leerTemporalConPeriodo } from "@/lib/maestros/temporalesServidor";
import type { Maestros } from "@/lib/reglas/derivados";
import { resolverGrupoClienteUnico } from "@/lib/reglas/noecom";
import {
  abrirSesionWms,
  endpointCajasGuia,
  endpointContenidoCaja,
  endpointEstadosPedido,
  WmsError,
  type EndpointWms,
  type SesionWms,
} from "@/lib/wms/cliente";
import { fechaHaceDias, pedirTodo } from "@/lib/wms/paginar";
import type { Ejecucion } from "@/schemas/ingesta/ingesta";
import type { Mercaderia } from "@/schemas/noecom/noecom";
import type { WmsFilaCruda } from "@/schemas/wms/raw/pedidos";

/**
 * Actualización del Ciclo del pedido (incremental):
 *  1. Fotos de una sola llamada: pedidos, olas, guías y Pre despacho → `ciclo_guardar`.
 *  2. `ciclo_por_leer` dice qué falta: cajas de guías nuevas o cambiadas, historial de pedidos con movimientos
 *     y contenido de cajas nunca leídas. Se lee de a uno, en paralelo, y se guarda por tandas.
 *  3. Al llegar a LIMITE_MS deja de pedir: lo que falta queda para la próxima (la pantalla lo avisa).
 */

/** Las rutas cortan a los 300 s: queda margen para terminar lo pedido (TOPE_LECTURA_MS), guardar y confirmar. */
const LIMITE_MS = 220_000;
/** Tope de cada lectura individual (con sus reintentos): si no llega, queda para la próxima. */
const TOPE_LECTURA_MS = 40_000;
const EN_PARALELO = 10;
const FILAS_POR_LOTE = 1000;
/** Lecturas individuales que pueden fallar sin abortar (quedan pendientes). Pasado esto, corta solo si fallan más de las que andan. */
const FALLOS_MAX = 25;
/** Días de olas que se leen (~3.000 a 5.000 líneas por día). Igual que en `ciclo_confirmar`. */
const DIAS_OLAS = 14;

const PorLeerSchema = z.object({
  desde: z.iso.date(),
  guias: z.array(z.number().int()),
  pedidos: z.array(z.object({ tracking: z.string(), pedido_id: z.number().int() })),
  cajas: z.array(z.string()),
});

/** GET validado. El detalle de Zod no se registra: puede citar valores de la respuesta. */
async function leer<S extends z.ZodType>(sesion: SesionWms, endpoint: EndpointWms, params: Record<string, string>, schema: S): Promise<z.output<S>> {
  const parsed = schema.safeParse(await sesion.getJson(endpoint, new URLSearchParams(params)));
  if (!parsed.success) {
    const donde = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.code}`).join("; ");
    console.error(`[ciclo] ${endpoint} fuera de formato: ${donde}`);
    throw new WmsError("WMS_ERROR", `${endpoint}: el WMS respondió en un formato inesperado.`);
  }
  return parsed.data;
}

function conTope<T>(lectura: Promise<T>): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new WmsError("WMS_ERROR", "la lectura tardó demasiado.")), TOPE_LECTURA_MS);
  });
  return Promise.race([lectura, tope]).finally(() => clearTimeout(reloj));
}

const TODO = { page: "1", start: "0", limit: "5000" };

/** Filas de una grilla paginada, validadas. */
function validarFilas<S extends z.ZodType>(que: string, crudos: WmsFilaCruda[], schema: S): z.output<S>[] {
  const parsed = z.array(schema).safeParse(crudos);
  if (!parsed.success) {
    console.error(`[ciclo] ${que} fuera de formato:`, z.prettifyError(parsed.error).slice(0, 500));
    throw new WmsError("WMS_ERROR", `${que}: el WMS respondió en un formato inesperado.`);
  }
  return parsed.data;
}

type GruposPorCodigo = Maestros["gruposPorCodigo"];

function aFilaPedido(
  p: PedidoTiendaWms,
  m: Maestros,
  /** Grupos que regían en esa fecha: un temporal no cambia el grupo de los pedidos anteriores a su activación. */
  gruposEl: (fecha: string) => GruposPorCodigo,
  mercaderias: ReadonlyMap<string, Mercaderia>,
) {
  const tipo = tipoDe(p.tracking_pedido);
  if (tipo === null) return null;
  const creado = instanteAr(p.fecha_creacion_str);
  if (creado === null) throw new WmsError("WMS_ERROR", `Fecha de creación ilegible en el pedido ${p.nro_pedido}.`);
  const tienda = p.tienda ?? "SIN TIENDA";
  const fecha = creado.slice(0, 10);
  return {
    tracking: p.tracking_pedido,
    pedido_id: p.pedido_id,
    seller: p.razon_social,
    pedido: p.nro_pedido,
    nombre: p.nombre,
    tipo,
    tienda,
    cliente: m.clientes.get(tienda)?.nombre ?? "SIN CLIENTE",
    grupo_cliente:
      m.asignaciones.get(p.nro_pedido) ??
      resolverGrupoClienteUnico(p.nombre, gruposEl(fecha).get(tienda) ?? [], fecha),
    // Sin dato (pedido que entró entre las dos lecturas): la base conserva el que tenía.
    mercaderia: mercaderias.get(clavePedido(p)) ?? null,
    estado: p.estado_pedido,
    unidades: p.unidades,
    planificadas: p.unidades_planificadas,
    pickeadas: p.unidades_pickeadas,
    separadas: p.unidades_separadas,
    creado_en: creado,
  };
}

/** Lee el WMS y actualiza la foto del ciclo. */
export async function ejecutarActualizacionCiclo(supabase: SupabaseClient): Promise<Ejecucion> {
  const limite = Date.now() + LIMITE_MS;
  return correrEjecucion(
    supabase,
    { rpc: "ingesta_iniciar_ciclo", args: {} },
    async (id) => {
      const guardar = async (tabla: string, filas: readonly object[], porLote = FILAS_POR_LOTE) => {
        for (let i = 0; i < filas.length; i += porLote) {
          await llamarRpc(supabase, "ciclo_guardar", { p_id: id, p_tabla: tabla, p_filas: filas.slice(i, i + porLote) });
        }
      };
      const porLeer = async () => PorLeerSchema.parse(await llamarRpc(supabase, "ciclo_por_leer", { p_id: id }));

      await progreso(supabase, id, "Entrando al WMS…");
      const [sesion, maestros, temporal, { desde }] = await Promise.all([
        abrirSesionWms(),
        cargarMaestros(supabase, undefined, false),
        leerTemporalConPeriodo(supabase),
        porLeer(),
      ]);
      const conTemporal = temporal ? aplicarTemporal(maestros.gruposPorCodigo, temporal.miembros) : maestros.gruposPorCodigo;
      const gruposEl = (fecha: string) => (temporal && regiaEl(temporal, fecha) ? conTemporal : maestros.gruposPorCodigo);

      /* 1. Fotos completas. */
      await progreso(supabase, id, "Leyendo pedidos, olas, guías y Pre despacho…");
      const desdeOlas = [desde, fechaHaceDias(DIAS_OLAS)].sort()[1] as string;
      // planes_picking toma `fecha_hh` como "desde" (verificado 2026-12-23): con la misma fecha en los dos trae todo desde ahí.
      const [crudos, crudosGrupo, lineas, guiasWms, pre] = await Promise.all([
        pedirTodo(sesion, "pedido/find_resumen_tienda_by", desde),
        pedirTodo(sesion, "pedido/find_resumen_grupo_tienda_by", desde),
        leer(sesion, "picking/planes_picking/find_by", { fecha_dd: desdeOlas, fecha_hh: desdeOlas }, LineasOlaWmsSchema),
        leer(sesion, "despacho/find_by_cab", { fecha_dd: desde, fecha_hh: fechaHaceDias(-1) }, GuiasWmsSchema),
        leer(sesion, "pallet/find_pre_despacho", { fecha_desde: desde }, PreDespachoWmsSchema),
      ]);
      const pedidos = validarFilas("Pedidos", crudos, PedidoTiendaWmsSchema);
      const mercaderias = mercaderiaPorPedido(validarFilas("Pedidos por grupo", crudosGrupo, GrupoTiendaWmsSchema));
      const filasPedidos = pedidos.map((p) => aFilaPedido(p, maestros, gruposEl, mercaderias)).filter((f) => f !== null);
      const guias = guiasWms.filter((g) => g.tipo.toUpperCase() !== "ECOM");
      // Sin pedidos o sin guías en 10 días algo anduvo mal: confirmar borraría lo ya guardado.
      if (filasPedidos.length === 0) throw new WmsError("SIN_DATOS", "El WMS no devolvió pedidos: no se cambió nada.");
      if (guias.length === 0) throw new WmsError("SIN_DATOS", "El WMS no devolvió guías: no se cambió nada.");

      // Si el WMS corrige ese filtro vendría un solo día: mejor cortar que borrar las olas ya guardadas.
      if (!lineas.some((l) => l.fecha.slice(0, 10) > desdeOlas)) {
        throw new WmsError("WMS_ERROR", "Olas: el WMS devolvió una lectura incompleta. No se cambió nada.");
      }

      await progreso(supabase, id, `Guardando ${fmtEntero.format(filasPedidos.length)} pedidos y ${fmtEntero.format(guias.length)} guías…`);
      await guardar("pedidos", filasPedidos);
      await guardar("olas", agruparOlas(lineas));
      await guardar(
        "guias",
        guias.map((g) => ({
          cab_id: g.despacho_cab_id,
          numero: g.guia,
          tipo: g.tipo,
          estado: g.estado_nombre,
          creada_en: g.fecha_creacion,
          usuario: g.usuario_creacion_nombre,
          transporte: g.transporte_nombre,
          cajas: g.cajas,
          unidades: g.unidades,
        })),
      );

      /* 2. Lecturas de a uno, hasta el límite de tiempo. */
      let fallos = 0;
      let leidas = 0;
      let cortar = false;
      /** Procesa `items` en paralelo, de a tandas que se guardan apenas se leen. Devuelve cuántos guardó. */
      const porTandas = async <T,>(items: readonly T[], tanda: number, que: string, tabla: string, uno: (item: T) => Promise<object>) => {
        let hechos = 0;
        for (let i = 0; i < items.length && Date.now() < limite; i += tanda) {
          await progreso(supabase, id, `Leyendo ${que} (${fmtEntero.format(i)} de ${fmtEntero.format(items.length)})…`);
          const lote = items.slice(i, i + tanda);
          const filas: object[] = [];
          let siguiente = 0;
          const corridas = await Promise.allSettled(
            Array.from({ length: Math.min(EN_PARALELO, lote.length) }, async () => {
              while (!cortar && siguiente < lote.length && Date.now() < limite) {
                const item = lote[siguiente++] as T;
                try {
                  filas.push(await conTope(uno(item)));
                  leidas++;
                } catch (err) {
                  // Sesión caída o WMS roto: se corta. Un caso suelto queda pendiente.
                  if (!(err instanceof WmsError) || err.codigo !== "WMS_ERROR" || (++fallos > FALLOS_MAX && fallos > leidas)) {
                    cortar = true;
                    throw err;
                  }
                  console.error(`[ciclo] ${que}: ${err.message}`);
                }
              }
            }),
          );
          // Lo ya leído se guarda aunque la tanda se haya cortado.
          if (filas.length > 0) await guardar(tabla, filas);
          const corte = corridas.find((c) => c.status === "rejected");
          if (corte) throw corte.reason;
          hechos += filas.length;
        }
        return hechos;
      };

      const cajasDeGuia = new Map(guias.map((g) => [g.despacho_cab_id, g.cajas]));
      const guiasLeidas = await porTandas((await porLeer()).guias, 100, "las cajas de las guías", "guia_cajas", async (cab) => {
        const cajas = await leer(sesion, endpointCajasGuia(cab), TODO, CajasGuiaWmsSchema);
        // Vacía cuando la guía dice tener cajas: no se marca como leída.
        if (cajas.length === 0 && (cajasDeGuia.get(cab) ?? 0) > 0) throw new WmsError("WMS_ERROR", `la guía ${cab} vino sin cajas.`);
        return {
          cab_id: cab,
          cajas: cajas.flatMap((c) => (esCajaDePedido(c.caja) ? [{ numero: c.caja, remito: c.remito }] : [])),
        };
      });

      // Después de las guías, y en un solo llamado aunque venga vacía: apaga las que ya salieron de Pre despacho.
      await llamarRpc(supabase, "ciclo_guardar", {
        p_id: id,
        p_tabla: "pre_despacho",
        p_filas: pre
          .filter((c) => esCajaDePedido(c.numero) && c.remito !== null)
          .map((c) => ({ numero: c.numero, remito: c.remito, creada_en: c.fecha ?? null })),
      });

      const falta = await porLeer();
      const historiales = await porTandas(falta.pedidos, 300, "el historial de los pedidos", "estados", async (p) =>
        hitosDe(p.tracking, await leer(sesion, endpointEstadosPedido(p.pedido_id), {}, EstadosWmsSchema)),
      );
      const cajasLeidas = await porTandas(falta.cajas, 400, "el contenido de las cajas", "contenido", async (caja) => ({
        caja,
        pedidos: pedidosDeCaja(await leer(sesion, endpointContenidoCaja(caja), {}, ContenidoWmsSchema)),
      }));

      return { pedidos: filasPedidos.length, guias: guias.length, guias_leidas: guiasLeidas, historiales, cajas: cajasLeidas };
    },
    "ciclo_confirmar",
  );
}
