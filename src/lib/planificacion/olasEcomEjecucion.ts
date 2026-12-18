// Planeamiento › Olas Ecom: ejecución de UNA ola contra el WMS. Port fiel de `ejecutarOla` de
// applogistica/wms-reportes/olas-ecom-planificar.js. Sin red ni base: todo lo que toca el WMS entra por `DepsOlaEcom`
// (así se prueba con un WMS falso).
//
// ESCRITURA: el único punto que escribe en el WMS es deps.enviar (POST wms/planificar_picking, el submit de la ventana
// "Planificación de picking consolidado" de Ecom). Reglas:
//  - Antes de enviar se verifica que TODOS los paquetes de la ola existan en el WMS y sigan OD_PENDIENTE. Si alguno
//    falta o ya no está pendiente, la ola se OMITE sin enviarla: nunca se planifica dos veces el mismo pedido.
//  - Después de enviar se espera ESPERA_ASENTAR_MS y se relee (aunque el envío haya fallado: una respuesta perdida no
//    significa que no se haya planificado). La ola cuenta como planificada solo si el WMS respondió EXITO (o una
//    ADVERTENCIA con "PLAN GENERADO") y TODOS sus paquetes figuran OD_PLANIFICADA.

import { ESTADO_PENDIENTE, ESTADO_PLANIFICADA, type ModalidadEcom } from "@/schemas/planificacion/olasEcom";

import { advertenciaDePlanGenerado, mensajeDe, recortar, resultadoDe } from "./grtEjecucion";

export const ESPERA_ASENTAR_MS = 1500;

export type ParametrosEnvio = {
  /** id del sector del WMS (N2_ALMACEN o N3_ALMACEN). */
  sectorId: number;
  /** id del usuario picker; null = sin picker (SU: el campo no se envía). */
  pickerId: number | null;
  modalidad: ModalidadEcom;
};

export type OlaAEnviar = ParametrosEnvio & { nombre: string; paqueteIds: readonly number[] };

/**
 * Lo que envía el formulario de la ventana (urlencoded, igual que ExtJS y que `formularioDe` del Panel):
 * type=OLA, nombre, sectores=<id>, picker=<id> (solo si hay), mod_ecom=SM|SU, paquetes[i].paquete_id, tipo_orden=ECOM.
 * `sectores` va una vez con un solo id (el combo es multiselección y el No Ecom lo repite por sector; acá hay uno).
 */
export function formularioOla(ola: { nombre: string; paqueteIds: readonly number[] }, { sectorId, pickerId, modalidad }: ParametrosEnvio): URLSearchParams {
  const form = new URLSearchParams();
  form.append("type", "OLA");
  form.append("nombre", ola.nombre);
  form.append("sectores", String(sectorId));
  if (pickerId !== null) form.append("picker", String(pickerId));
  form.append("mod_ecom", modalidad);
  ola.paqueteIds.forEach((id, i) => form.append(`paquetes[${i}].paquete_id`, String(id)));
  form.append("tipo_orden", "ECOM");
  return form;
}

export type DepsOlaEcom = {
  /** Filas de `pedido/find_by` (sin filtro de pendientes) de los paquetes de la ola. Puede traer otras: se filtran acá. */
  estadoPaquetes(ola: OlaAEnviar): Promise<Record<string, unknown>[]>;
  /** POST del formulario de planificación. Único punto que escribe en el WMS. */
  enviar(form: URLSearchParams): Promise<{ status: number; cuerpo: string }>;
  esperar(ms: number): Promise<void>;
};

export type ResultadoOlaEcom = {
  resultado: "ok" | "error" | "omitida";
  mensaje: string;
  /** Se envió: "ok" si quedó planificada, "error" si no; null = no se envió (cuenta para cortar por fallas seguidas). */
  envio: "ok" | "error" | null;
};

/** Estados de cada paquete de la ola según las filas leídas (un paquete puede venir en más de una fila). */
function estadosPorPaquete(filas: readonly Record<string, unknown>[], ids: ReadonlySet<string>): Map<string, string[]> {
  const estados = new Map<string, string[]>();
  for (const f of filas) {
    const id = String(f.paquete_id);
    if (!ids.has(id)) continue;
    const lista = estados.get(id) ?? [];
    lista.push(String(f.estado_pedido ?? "").trim());
    estados.set(id, lista);
  }
  return estados;
}

/** Planifica una ola en el WMS verificando antes y después. Nunca lanza: todo error termina en el resultado. */
export async function ejecutarOla(ola: OlaAEnviar, deps: DepsOlaEcom): Promise<ResultadoOlaEcom> {
  const ids = ola.paqueteIds.map(String);
  const idsDeLaOla = new Set(ids);
  const sinEnvio = (resultado: "error" | "omitida", mensaje: string): ResultadoOlaEcom => ({ resultado, mensaje, envio: null });

  let antes: Map<string, string[]>;
  try {
    antes = estadosPorPaquete(await deps.estadoPaquetes(ola), idsDeLaOla);
  } catch (err) {
    return sinEnvio("error", `No pude verificar el estado de los pedidos en el WMS (${recortar(mensajeDe(err))}): no se envió la ola.`);
  }
  const faltan = ids.filter((id) => !antes.has(id));
  if (faltan.length > 0) {
    return sinEnvio("omitida", `No encontré en el WMS ${faltan.length} de los pedidos de la ola (${faltan.slice(0, 5).join(", ")}): no se envió.`);
  }
  const noPendientes = ids.filter((id) => (antes.get(id) ?? []).some((e) => e !== ESTADO_PENDIENTE));
  if (noPendientes.length > 0) {
    const estados = [...new Set(noPendientes.flatMap((id) => (antes.get(id) ?? []).filter((e) => e !== ESTADO_PENDIENTE)))].join(", ");
    return sinEnvio("omitida", `${noPendientes.length} pedido(s) ya no están pendientes en el WMS (${estados || "sin estado"}): no se envió la ola.`);
  }

  let respuesta: { status: number; cuerpo: string } | null = null;
  let falloEnvio: string | null = null;
  try {
    respuesta = await deps.enviar(formularioOla(ola, ola));
  } catch (err) {
    falloEnvio = mensajeDe(err);
  }
  await deps.esperar(ESPERA_ASENTAR_MS);

  let despues: Map<string, string[]>;
  try {
    despues = estadosPorPaquete(await deps.estadoPaquetes(ola), idsDeLaOla);
  } catch (err) {
    const envio = falloEnvio !== null ? `El envío al WMS falló (${recortar(falloEnvio)}) y` : "Se envió la ola pero";
    return {
      resultado: "error",
      mensaje: `${envio} no pude verificar el resultado (${recortar(mensajeDe(err))}). Revisá en el WMS antes de repetirla.`,
      envio: "error",
    };
  }
  const planificados = ids.every((id) => {
    const estados = despues.get(id);
    return estados !== undefined && estados.length > 0 && estados.every((e) => e === ESTADO_PLANIFICADA);
  });
  const resultadoWms = respuesta ? resultadoDe(respuesta.cuerpo) : null;
  const avisos = respuesta && resultadoWms === "ADVERTENCIA" ? advertenciaDePlanGenerado(respuesta.cuerpo) : null;
  const exito = resultadoWms === "EXITO" || avisos !== null;

  if (exito && planificados) {
    const conAvisos = avisos && avisos.length > 0 ? ` con avisos del WMS (SKU sin stock o con surtido parcial): ${recortar(avisos.join(" · "))}` : "";
    return { resultado: "ok", mensaje: `EXITO${conAvisos}`, envio: "ok" };
  }

  const partes: string[] = [];
  if (falloEnvio !== null) partes.push(`El envío al WMS falló (${recortar(falloEnvio)}).`);
  else if (!exito) partes.push(`El WMS respondió ${resultadoWms || "algo inesperado"} (HTTP ${respuesta?.status ?? "?"}): ${recortar(respuesta?.cuerpo)}`);
  else partes.push("El WMS respondió EXITO pero los pedidos no figuran planificados.");
  if (planificados) partes.push("Los pedidos figuran planificados: revisá la planificación en el WMS.");
  else if (falloEnvio !== null) partes.push("Los pedidos todavía no figuran planificados. Revisá en el WMS antes de repetirla.");
  else partes.push("Los pedidos siguen sin planificar.");
  return { resultado: "error", mensaje: partes.join(" "), envio: "error" };
}
