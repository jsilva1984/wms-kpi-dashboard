import { PERMISOS, type Permiso, type PermisoOtorgado } from "@/schemas/auth/permisos";
import type { GuardarPlantillaInput, PlantillaPermisos } from "@/schemas/admin/admin";

export type PlantillaRow = {
  id: string;
  nombre: string;
  descripcion: string;
  permisos: string[];
  marca_ids: string[];
};

export const COLUMNAS_PLANTILLA = "id, nombre, descripcion, permisos, marca_ids";
export const MENSAJE_PLANTILLA_DUPLICADA = "Ya hay una plantilla con ese nombre.";

/** Los permisos salen en el orden del catálogo; uno que ya no exista se ignora. */
export function mapearPlantilla(f: PlantillaRow): PlantillaPermisos {
  const tiene = new Set(f.permisos);
  return {
    id: f.id,
    nombre: f.nombre,
    descripcion: f.descripcion,
    permisos: PERMISOS.filter((p: Permiso) => tiene.has(p)),
    marcaIds: f.marca_ids,
  };
}

export const filaDePlantilla = (p: GuardarPlantillaInput) => ({
  nombre: p.nombre,
  descripcion: p.descripcion,
  permisos: [...new Set(p.permisos)],
  marca_ids: [...new Set(p.marcaIds)],
  actualizado_en: new Date().toISOString(),
});

/* ---------------- Aplicar a un usuario ---------------- */

export type Cambio = PermisoOtorgado & { valor: boolean };

export const claveCelda = (marcaId: string, permiso: Permiso) => `${marcaId}|${permiso}`;

/** Lo que cambia para un usuario al darle estos permisos en estas marcas, según lo que ya tiene (`actuales`). */
export function cambiosDePlantilla({
  permisos,
  marcaIds,
  visibles,
  actuales,
  quitarResto,
}: {
  permisos: readonly Permiso[];
  marcaIds: readonly string[];
  /** Marcas de la matriz: fuera de ellas no se quita nada. */
  visibles: readonly string[];
  actuales: ReadonlySet<string>;
  quitarResto: boolean;
}): Map<string, Cambio> {
  const cambios = new Map<string, Cambio>();
  const incluidos = new Set(marcaIds.flatMap((m) => permisos.map((p) => claveCelda(m, p))));
  // Sin marcas elegidas todavía no hay nada que aplicar: tampoco se quita.
  if (incluidos.size === 0) return cambios;
  for (const marcaId of visibles) {
    for (const permiso of PERMISOS) {
      const k = claveCelda(marcaId, permiso);
      if (incluidos.has(k) && !actuales.has(k)) cambios.set(k, { marcaId, permiso, valor: true });
      else if (quitarResto && !incluidos.has(k) && actuales.has(k)) cambios.set(k, { marcaId, permiso, valor: false });
    }
  }
  return cambios;
}
