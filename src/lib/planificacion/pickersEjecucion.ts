// Planeamiento › Asignar pickers: asignación de UNA ola contra el WMS. Sin red ni base: todo entra por `DepsPickers`
// (así se prueba con un WMS falso).
//
// ESCRITURA: el único punto que escribe en el WMS es deps.guardar (POST picking/agrupacion/guardar). Reglas:
//  - resumen y asignar no persisten nada; si asignar no responde EXITO, NO se llama a guardar.
//  - asignar y guardar se llaman UNA vez: nunca se reintentan (un reintento podría duplicar la agrupación).
//  - Después de guardar se relee find_by: la ola cuenta como asignada solo si trae agrupacion_nombre.
//  - Si el registro en Supabase falla, la ola igual queda "ok" (el WMS ya guardó) con registrada = false.

import type { OlaPickers, PisoRegistro, ReglaPickers, RepartoWms, ResultadoAsignacion } from "@/schemas/planificacion/pickers";

import { mensajeDe, recortar } from "./grtEjecucion";
import {
  RespuestaAsignarWmsSchema,
  RespuestaGuardarWmsSchema,
  ResumenWmsSchema,
  calcularOla,
  cuerpoAgrupacion,
  pickersWmsPorPiso,
  pisosDeResumen,
  textoMensajes,
  type CuerpoAgrupacion,
  type FilaPickingWms,
} from "./pickersReglas";

/** Lo que pidió el usuario para una ola (un ítem de AsignarPickersBody.olas). */
export type EntradaPickers = { pickingId: number; nombreAgrupacion: string; pickers: number };

/** Payload de la RPC planificar_pickers_registrar (ver la migración 20261218230000_planificar_pickers.sql). */
export type RegistroPickers = {
  pickingId: number;
  olaNombre: string;
  agrupacionNombre: string | null;
  regla: ReglaPickers;
  tipoOrden: string;
  unidades: number;
  pickersRegla: number;
  pickers: number;
  repartoWms: RepartoWms[];
  pisos: PisoRegistro[];
};

export type DepsPickers = {
  /** POST picking/agrupacion/resumen {pickingIds:[id]} → respuesta cruda (lectura). */
  resumen(pickingId: number): Promise<unknown>;
  /** POST picking/agrupacion/asignar → respuesta cruda (arma el reparto, no persiste). */
  asignar(cuerpo: CuerpoAgrupacion): Promise<unknown>;
  /** POST picking/agrupacion/guardar → respuesta cruda. ÚNICO punto que escribe en el WMS. */
  guardar(cuerpo: CuerpoAgrupacion): Promise<unknown>;
  /** Fila actual de la ola en picking/find_by (null si no aparece). */
  releer(pickingId: number): Promise<FilaPickingWms | null>;
  /** RPC planificar_pickers_registrar. */
  registrar(registro: RegistroPickers): Promise<void>;
};

const conMensajesWms = (mensajes: readonly string[]): string => {
  const t = textoMensajes(mensajes);
  return t ? `: ${recortar(t)}` : ".";
};

/**
 * Asigna y guarda la agrupación de una ola. `ola` es la ola releída del WMS (con o sin pisos); el resumen se vuelve a
 * pedir y el cálculo de la regla se rehace con él. Nunca lanza: todo error termina en el resultado.
 */
export async function asignarOla(deps: DepsPickers, entrada: EntradaPickers, ola: OlaPickers): Promise<ResultadoAsignacion> {
  const resultado = (
    estado: ResultadoAsignacion["estado"],
    mensaje: string | null,
    agrupacionNombre: string | null = null,
    registrada = false,
  ): ResultadoAsignacion => ({
    pickingId: ola.pickingId,
    nombre: ola.nombre,
    estado,
    pickers: entrada.pickers,
    agrupacionNombre,
    mensaje,
    registrada,
  });

  // (1) Resumen por piso (lectura) y cálculo de la regla con los datos de ahora.
  let calculada: OlaPickers;
  try {
    const r = ResumenWmsSchema.safeParse(await deps.resumen(ola.pickingId));
    if (!r.success) return resultado("error", "El resumen de la ola del WMS vino en un formato inesperado: no se asignó.");
    calculada = calcularOla(
      { pickingId: ola.pickingId, nombre: ola.nombre, tipoOrden: ola.tipoOrden, fecha: ola.fecha, pedidos: ola.pedidos, unidades: ola.unidades },
      pisosDeResumen(r.data),
    );
  } catch (err) {
    return resultado("error", `No pude leer el resumen de la ola en el WMS (${recortar(mensajeDe(err))}): no se asignó.`);
  }
  const avisoUnidades =
    calculada.unidades !== ola.unidades ? ` Las unidades cambiaron desde la lectura (${ola.unidades} → ${calculada.unidades}).` : "";

  const cuerpo = cuerpoAgrupacion(ola.pickingId, entrada.nombreAgrupacion, entrada.pickers);

  // (2) Asignar: arma el reparto (no persiste). Sin EXITO no se guarda.
  let reparto: RepartoWms[];
  try {
    const r = RespuestaAsignarWmsSchema.safeParse(await deps.asignar(cuerpo));
    if (!r.success) return resultado("error", `El WMS respondió algo inesperado al asignar: no se guardó.${avisoUnidades}`);
    if (r.data.resultado !== "EXITO") {
      return resultado("error", `El WMS no armó la asignación (${r.data.resultado ?? "sin resultado"})${conMensajesWms(r.data.mensajes)} No se guardó.${avisoUnidades}`);
    }
    reparto = r.data.asignaciones;
  } catch (err) {
    return resultado("error", `Falló la asignación en el WMS (${recortar(mensajeDe(err))}): no se guardó.${avisoUnidades}`);
  }

  // (3) Guardar: única escritura. Un solo intento.
  try {
    const r = RespuestaGuardarWmsSchema.safeParse(await deps.guardar(cuerpo));
    if (!r.success) {
      return resultado("error", "El WMS respondió algo inesperado al guardar: puede haberse guardado igual, revisá la ola en el WMS antes de repetirla.");
    }
    if (r.data.resultado !== "EXITO") {
      return resultado("error", `El WMS no guardó la agrupación (${r.data.resultado ?? "sin resultado"})${conMensajesWms(r.data.mensajes)}`);
    }
  } catch (err) {
    return resultado(
      "error",
      `Falló el guardado en el WMS (${recortar(mensajeDe(err))}): puede haberse guardado igual, revisá la ola en el WMS antes de repetirla.`,
    );
  }

  // (4) Verificación: la ola tiene que aparecer con agrupación.
  let agrupacion: string | null;
  try {
    agrupacion = (await deps.releer(ola.pickingId))?.agrupacion_nombre?.trim() || null;
  } catch (err) {
    return resultado(
      "error",
      `El WMS respondió EXITO al guardar pero no pude verificarlo (${recortar(mensajeDe(err))}): puede haberse guardado igual, revisá la ola en el WMS.`,
    );
  }
  if (!agrupacion) {
    return resultado(
      "error",
      "El WMS respondió EXITO al guardar pero la ola no figura con agrupación: puede haberse guardado igual, revisá la ola en el WMS.",
    );
  }

  // (5) Registro en Supabase. Si falla, la ola igual quedó asignada en el WMS.
  const wmsPorPiso = reparto.length > 0 ? pickersWmsPorPiso(reparto) : null;
  const reglaPorPiso = new Map(calculada.pickersPorPiso.map((p) => [p.piso, p.pickers]));
  const registro: RegistroPickers = {
    pickingId: ola.pickingId,
    olaNombre: ola.nombre,
    agrupacionNombre: agrupacion,
    regla: calculada.regla,
    tipoOrden: ola.tipoOrden,
    unidades: calculada.unidades,
    pickersRegla: calculada.pickers,
    pickers: entrada.pickers,
    repartoWms: reparto,
    pisos: calculada.pisos.map((p) => ({
      ...p,
      pickersRegla: reglaPorPiso.get(p.piso) ?? 0,
      pickersWms: wmsPorPiso ? (wmsPorPiso.get(p.piso) ?? 0) : null,
    })),
  };
  try {
    await deps.registrar(registro);
  } catch (err) {
    return resultado(
      "ok",
      `Guardada en el WMS, pero no se pudo registrar en el historial (${recortar(mensajeDe(err))}).${avisoUnidades}`,
      agrupacion,
      false,
    );
  }
  return resultado("ok", avisoUnidades.trim() || null, agrupacion, true);
}
