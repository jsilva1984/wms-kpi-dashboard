// Solo servidor: Planeamiento › Status de oleadas. Solo lectura del WMS; las reglas están en statusOleadasReglas.ts.

import { z } from "zod";

import { ErrorGrt } from "@/lib/planificacion/grtServidor";
import { leerFilasPicking } from "@/lib/planificacion/pickersServidor";
import { AvanceWmsSchema, armarOleadas, type FilaAvanceWms } from "@/lib/planificacion/statusOleadasReglas";
import { WmsError, type SesionWms } from "@/lib/wms/cliente";
import { MAX_DIAS_STATUS_OLEADAS, type StatusOleadasResponse, type TipoOleada } from "@/schemas/planificacion/statusOleadas";

const MS_DIA = 86_400_000;
/** YYYY-MM-DD → ms en UTC puro (sin zona horaria de por medio). */
const msUtc = (fecha: string) => Date.parse(`${fecha}T00:00:00Z`);
const diaSiguiente = (fecha: string) => new Date(msUtc(fecha) + MS_DIA).toISOString().slice(0, 10);

function validarRango(desde: string, hasta: string): void {
  const dias = Math.round((msUtc(hasta) - msUtc(desde)) / MS_DIA) + 1;
  if (!Number.isFinite(dias) || dias < 1) throw new ErrorGrt("INVALIDO", "La fecha desde no puede ser posterior a la fecha hasta.");
  if (dias > MAX_DIAS_STATUS_OLEADAS) throw new ErrorGrt("INVALIDO", `El rango puede tener hasta ${MAX_DIAS_STATUS_OLEADAS} días.`);
}

/** Avance por ola y piso. Sin `finishing=true` faltan las olas en separación y las finalizadas. */
async function leerAvance(sesion: SesionWms, desde: string, hastaExclusiva: string): Promise<FilaAvanceWms[]> {
  const params = new URLSearchParams({
    _dc: String(Date.now()),
    nombre: "",
    fecha_dd: desde,
    fecha_hh: hastaExclusiva,
    finishing: "true",
  });
  const r = AvanceWmsSchema.safeParse(await sesion.getJson("picking/find_avance_by", params));
  if (!r.success) {
    throw new WmsError("WMS_ERROR", `picking/find_avance_by devolvió un formato inesperado: ${z.prettifyError(r.error)}`);
  }
  return r.data;
}

/** Oleadas de `desde` a `hasta` (inclusive) de los tipos indicados, con el estado calculado por unidades. */
export async function leerStatusOleadas(
  sesion: SesionWms,
  desde: string,
  hasta: string,
  tipos: readonly TipoOleada[],
): Promise<Pick<StatusOleadasResponse, "oleadas" | "leidoEn">> {
  validarRango(desde, hasta);
  // El WMS toma fecha_hh exclusiva.
  const hastaExclusiva = diaSiguiente(hasta);
  const leidoEn = new Date().toISOString();
  const [avance, olas] = await Promise.all([
    leerAvance(sesion, desde, hastaExclusiva),
    leerFilasPicking(sesion, desde, hastaExclusiva),
  ]);
  return { oleadas: armarOleadas(avance, olas, tipos), leidoEn };
}
