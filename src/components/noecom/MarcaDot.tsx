"use client";

import { useMemo } from "react";
import { colorDeMarca } from "@/components/auth/marca-color";
import { useSesion } from "@/hooks/queries/useSesion";
import { cn } from "@/lib/utils";

export type MarcaInfo = { id: string; nombre: string; color: string };

/**
 * Nombre y color de las marcas de la sesión, por id. Una marca que no esté en la
 * sesión (no debería pasar) se muestra como "Marca desconocida" con color de paleta.
 */
export function useMarcasInfo() {
  const { data: sesion } = useSesion();

  return useMemo(() => {
    const porId = new Map<string, MarcaInfo>();
    for (const m of sesion?.marcas ?? []) {
      porId.set(m.id, { id: m.id, nombre: m.nombre, color: colorDeMarca(m) });
    }
    const info = (id: string): MarcaInfo =>
      porId.get(id) ?? { id, nombre: "Marca desconocida", color: colorDeMarca({ id, color: null }) };
    /** Map id → nombre (para el CSV). */
    const nombres = new Map<string, string>([...porId].map(([id, m]) => [id, m.nombre]));
    return { porId, info, nombres };
  }, [sesion]);
}

/** Punto de color de marca (decorativo). */
export function MarcaDot({ color, className }: { color: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-card", className)}
      style={{ backgroundColor: color }}
    />
  );
}

/** Punto + nombre de la marca. */
export function MarcaEtiqueta({ marca }: { marca: MarcaInfo }) {
  return (
    <span className="inline-flex items-center gap-2 font-medium text-foreground">
      <MarcaDot color={marca.color} />
      {marca.nombre}
    </span>
  );
}
