/**
 * Piezas compartidas de Precios (acento ámbar). Sin hooks ni "use client": las usan también los skeletons.
 * Literales completos de clases para que Tailwind v4 las detecte.
 */
import type { LucideIcon } from "lucide-react";
import { LOCALE, TIMEZONE } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MAX_CANTIDAD_SKU, type PtDisponible, type SkuValidado } from "@/schemas/precios/precios";

/* ---------------- Clases ---------------- */

export const NUM = "font-mono tabular-nums tracking-tight";

export const ETIQUETA = "text-xs font-semibold tracking-wide text-muted-foreground uppercase";

export const TARJETA = "flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 bg-card p-5 shadow-xs";

export const PILL = "inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold";

/** "dd/mm HH:mm" en hora argentina. */
export const fmtDiaHora = new Intl.DateTimeFormat(LOCALE, {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIMEZONE,
});

/* ---------------- Encabezado de tarjeta ---------------- */

export function Encabezado({
  icono: Icono,
  titulo,
  descripcion,
  paso,
  id,
}: {
  icono: LucideIcon;
  titulo: string;
  descripcion?: React.ReactNode;
  /** Número de paso (1–4) que se muestra en el ícono. */
  paso?: number;
  id?: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
        <Icono aria-hidden className="h-4.5 w-4.5" strokeWidth={1.75} />
        {paso !== undefined && (
          <span
            aria-hidden
            className={cn(
              NUM,
              "absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white"
            )}
          >
            {paso}
          </span>
        )}
      </div>
      <div className="min-w-0">
        <h2 id={id} className="text-base font-semibold tracking-tight text-foreground">
          {titulo}
        </h2>
        {descripcion && <p className="mt-0.5 text-sm text-muted-foreground">{descripcion}</p>}
      </div>
    </div>
  );
}

/* ---------------- Filas de validación ---------------- */

/** Fila editable de la tabla de validación. */
export interface FilaPrecios {
  sku: string;
  resultado: SkuValidado["resultado"];
  pts: PtDisponible[];
  mensaje: string | null;
  /** Cantidad validada (la que se mandó al validar); se usa si el input queda inválido al revalidar. */
  cantidadValidada: number;
  /** Texto del input de cantidad (se valida en cada render). */
  cantidadTexto: string;
  /** Número de la PT elegida (null si no hay PT). */
  ptNumero: string | null;
  /** Marcado por el operador; solo cuenta si la fila está "listo". */
  marcado: boolean;
}

export type EstadoFila = "listo" | "supera" | "cantidad" | "sin_pt" | "error";

/** Cantidad del input → entero válido (1..MAX_CANTIDAD_SKU) o null. */
export function cantidadDe(texto: string): number | null {
  if (texto.trim() === "") return null;
  const n = Number(texto);
  if (!Number.isInteger(n) || n < 1 || n > MAX_CANTIDAD_SKU) return null;
  return n;
}

export function ptElegida(f: FilaPrecios): PtDisponible | null {
  if (f.ptNumero === null) return null;
  return f.pts.find((p) => p.numero === f.ptNumero) ?? null;
}

export function estadoFila(f: FilaPrecios): EstadoFila {
  if (f.resultado === "error") return "error";
  const pt = ptElegida(f);
  if (f.resultado === "sin_pt" || pt === null) return "sin_pt";
  const cantidad = cantidadDe(f.cantidadTexto);
  if (cantidad === null) return "cantidad";
  if (cantidad > pt.disponibles) return "supera";
  return "listo";
}

/**
 * Respuesta de validar → filas. Si hay filas previas del mismo SKU, se conserva la PT elegida (si sigue
 * disponible) y el marcado.
 */
export function filasDeValidacion(items: SkuValidado[], previas: FilaPrecios[] = []): FilaPrecios[] {
  const porSku = new Map(previas.map((f) => [f.sku, f]));
  return items.map((it) => {
    const previa = porSku.get(it.sku);
    const ptPrevia = previa?.ptNumero && it.pts.some((p) => p.numero === previa.ptNumero) ? previa.ptNumero : null;
    const base: FilaPrecios = {
      sku: it.sku,
      resultado: it.resultado,
      pts: it.pts,
      mensaje: it.mensaje,
      cantidadValidada: it.cantidad,
      cantidadTexto: String(it.cantidad),
      ptNumero: ptPrevia ?? it.pts[0]?.numero ?? null,
      marcado: false,
    };
    const listo = estadoFila(base) === "listo";
    return { ...base, marcado: listo && (previa ? previa.marcado || estadoFila(previa) !== "listo" : true) };
  });
}

export const filasTexto = (n: number) => (n === 1 ? "fila" : "filas");
export const lecturasTexto = (n: number) => (n === 1 ? "lectura" : "lecturas");
