// Planeamiento › Status de oleadas: reglas puras (sin red). Contrato: src/schemas/planificacion/statusOleadas.ts.

import { z } from "zod";

import type { FilaPickingWms } from "@/lib/planificacion/pickersReglas";
import type { EstadoOleada, Oleada, PisoOleada, TipoOleada } from "@/schemas/planificacion/statusOleadas";

const cantidad = z.preprocess((v) => (v === null || v === undefined || v === "" ? 0 : v), z.coerce.number().int().min(0));

/** Una fila de GET picking/find_avance_by: una ola en un piso. */
export const FilaAvanceWmsSchema = z.looseObject({
  pickingId: z.coerce.number().int().positive(),
  nombre: z.string().trim(),
  tipo_orden: z.string().nullish(),
  fecha: z.iso.date(),
  piso: z.coerce.number().int(),
  requeridas: cantidad,
  pickeadas: cantidad,
  separadas: cantidad,
});
export const AvanceWmsSchema = z.array(FilaAvanceWmsSchema);
export type FilaAvanceWms = z.infer<typeof FilaAvanceWmsSchema>;

const ESTADO_WMS_FINALIZADA = "PI_FINALIZADO";

type Unidades = Pick<PisoOleada, "requeridas" | "pickeadas" | "separadas">;

/** Estado por unidades; el del WMS solo distingue la ola finalizada con faltante. */
export function estadoDe({ requeridas, pickeadas, separadas }: Unidades, estadoWms: string | null): EstadoOleada {
  if (pickeadas >= requeridas && pickeadas > 0) return separadas >= pickeadas ? "terminada" : "en_separacion";
  // Con algo pickeado sin separar sigue en curso aunque el WMS la haya finalizado.
  if (estadoWms === ESTADO_WMS_FINALIZADA && separadas >= pickeadas) return "cerrada_con_faltante";
  if (pickeadas === 0) return "sin_empezar";
  if (separadas === 0) return "en_picking";
  return separadas >= pickeadas ? "falta_pickear" : "picking_y_separacion";
}

/** % entero sin redondear hacia arriba (99,7 % → 99): 100 solo si está completo. null si no hay base. */
export function porcentaje(parte: number, base: number): number | null {
  if (base <= 0) return null;
  return Math.min(100, Math.floor((parte * 100) / base));
}

export function sumar(xs: readonly Unidades[]): Unidades {
  const t = { requeridas: 0, pickeadas: 0, separadas: 0 };
  for (const x of xs) {
    t.requeridas += x.requeridas;
    t.pickeadas += x.pickeadas;
    t.separadas += x.separadas;
  }
  return t;
}

export const tipoDe = (tipoOrden: string | null | undefined): TipoOleada =>
  tipoOrden?.trim().toUpperCase() === "ECOM" ? "ecom" : "noecom";

/** Filas ola × piso + lista de olas → una oleada por pickingId, más nuevas primero. */
export function armarOleadas(
  avance: readonly FilaAvanceWms[],
  olas: readonly Pick<FilaPickingWms, "pickingId" | "estado" | "pedidos">[],
  tipos: readonly TipoOleada[],
): Oleada[] {
  const porOla = new Map<number, FilaAvanceWms[]>();
  for (const f of avance) {
    if (!tipos.includes(tipoDe(f.tipo_orden))) continue;
    const filas = porOla.get(f.pickingId);
    if (filas) filas.push(f);
    else porOla.set(f.pickingId, [f]);
  }
  const datos = new Map(olas.map((o) => [o.pickingId, o]));

  return [...porOla.values()]
    .map((filas): Oleada => {
      const primera = filas[0]!;
      const porPiso = new Map<number, PisoOleada>();
      for (const f of filas) porPiso.set(f.piso, { piso: f.piso, ...sumar([porPiso.get(f.piso) ?? sumar([]), f]) });
      const pisos = [...porPiso.values()].filter((p) => p.requeridas > 0).sort((a, b) => a.piso - b.piso);
      const total = sumar(pisos);
      const ola = datos.get(primera.pickingId);
      return {
        pickingId: primera.pickingId,
        nombre: primera.nombre,
        tipo: tipoDe(primera.tipo_orden),
        fecha: primera.fecha,
        pedidos: ola?.pedidos ?? null,
        estado: estadoDe(total, ola?.estado ?? null),
        ...total,
        pisos,
      };
    })
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.pickingId - a.pickingId);
}
