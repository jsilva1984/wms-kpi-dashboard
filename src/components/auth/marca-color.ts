import type { Marca } from "@/schemas/auth/permisos";

/** Paleta Industrial Vibrant para marcas sin color definido en la base. */
const PALETA_MARCAS = ["#3B82F6", "#10B981", "#8B5CF6", "#F59E0B", "#F43F5E"] as const;

/** Color de una marca: el de la base o uno estable de la paleta (hash del id). */
export function colorDeMarca(marca: Pick<Marca, "id" | "color">): string {
  if (marca.color) return marca.color;
  let hash = 0;
  for (let i = 0; i < marca.id.length; i++) {
    hash = (hash * 31 + marca.id.charCodeAt(i)) >>> 0;
  }
  return PALETA_MARCAS[hash % PALETA_MARCAS.length] ?? PALETA_MARCAS[0];
}
