import { metricas } from "@/lib/reglas/noecom";
import { cn } from "@/lib/utils";
import { CeldaEficiencia } from "@/components/noecom/CeldaEficiencia";
import { entero, NUM } from "@/components/noecom/util";
import type { Sumas } from "@/schemas/noecom/noecom";

/* ---------------- Contenedor y encabezados ---------------- */

/** Tarjeta con título y tabla con scroll horizontal (sin backdrop-blur). */
export function TablaContenedor({
  titulo,
  descripcion,
  acciones,
  acento = "blue",
  children,
}: {
  titulo: string;
  descripcion?: React.ReactNode;
  acciones?: React.ReactNode;
  acento?: "blue" | "violet" | "emerald" | "amber";
  children: React.ReactNode;
}) {
  const borde = {
    blue: "border-t-blue-500",
    violet: "border-t-violet-500",
    emerald: "border-t-emerald-500",
    amber: "border-t-amber-500",
  }[acento];
  return (
    <section className={cn("rounded-xl border border-border/70 border-t-2 bg-card shadow-xs", borde)}>
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight text-foreground">{titulo}</h2>
          {descripcion && <p className="mt-0.5 text-sm text-muted-foreground">{descripcion}</p>}
        </div>
        {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
      </div>
      <div className="overflow-x-auto border-t border-border/70">{children}</div>
    </section>
  );
}

export const TABLA_CLASS = "w-full min-w-[720px] border-collapse text-sm";

export function Th({
  children,
  numerico = false,
  className,
}: {
  children: React.ReactNode;
  numerico?: boolean;
  className?: string;
}) {
  return (
    <th
      scope="col"
      className={cn(
        "whitespace-nowrap bg-muted/40 px-3 py-2.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase",
        numerico ? "text-right" : "text-left",
        className
      )}
    >
      {children}
    </th>
  );
}

/** `<td>` numérica: derecha, mono, tabular. */
export function TdNum({
  valor,
  className,
  tono,
}: {
  valor: number;
  className?: string;
  /** "pendiente": amber si > 0, emerald atenuado si 0. */
  tono?: "pendiente";
}) {
  const color =
    tono === "pendiente"
      ? valor > 0
        ? "text-amber-600 dark:text-amber-400"
        : "text-emerald-600/80 dark:text-emerald-400/80"
      : "text-foreground";
  return (
    <td className={cn("whitespace-nowrap px-3 py-2 text-right align-middle", NUM, color, className)}>
      {entero(valor)}
    </td>
  );
}

/* ---------------- Grupos de columnas ---------------- */

/** Rótulos según la pantalla (spec §5.6 / §6): Resumen "Fillrate", Por Fecha "Efic. Pick.", Por Pedidos "Efic. Pick %". */
export type RotulosEficiencia = "fillrate" | "fecha" | "pedidos";

const ROTULOS: Record<RotulosEficiencia, readonly [string, string, string, string]> = {
  fillrate: ["Pend. Picking", "Pend. Sep.", "Fillrate Picking", "Fillrate Separación"],
  fecha: ["Pend. Picking", "Pend. Sep.", "Efic. Pick.", "Efic. Sep."],
  pedidos: ["Pend. Pick", "Pend. Sep", "Efic. Pick %", "Efic. Sep %"],
};

/** Encabezados de las columnas de métricas: Unidades … Efic./Fillrate Sep. */
export function ThMetricas({
  rotulos = "pedidos",
  conPickSep = true,
}: {
  rotulos?: RotulosEficiencia;
  /** Incluir "Pickeadas" y "Separadas". */
  conPickSep?: boolean;
}) {
  const [pendPick, pendSep, eficPick, eficSep] = ROTULOS[rotulos];
  return (
    <>
      <Th numerico>Unidades</Th>
      {conPickSep && <Th numerico>Pickeadas</Th>}
      {conPickSep && <Th numerico>Separadas</Th>}
      <Th numerico>{pendPick}</Th>
      <Th numerico>{pendSep}</Th>
      <Th numerico>{eficPick}</Th>
      <Th numerico>{eficSep}</Th>
    </>
  );
}

/** Celdas de métricas derivadas SIEMPRE de las sumas (nunca promedios de %). */
export function CeldasMetricas({
  sumas,
  conPickSep = true,
  conBarra = true,
}: {
  sumas: Sumas;
  conPickSep?: boolean;
  conBarra?: boolean;
}) {
  const m = metricas(sumas);
  const hay = sumas.uni > 0;
  return (
    <>
      <TdNum valor={sumas.uni} className="font-semibold" />
      {conPickSep && <TdNum valor={sumas.pick} />}
      {conPickSep && <TdNum valor={sumas.sep} />}
      <TdNum valor={m.pendPick} tono="pendiente" />
      <TdNum valor={m.pendSep} tono="pendiente" />
      <CeldaEficiencia valor={m.eficPick} hayUnidades={hay} conBarra={conBarra} />
      <CeldaEficiencia valor={m.eficSep} hayUnidades={hay} conBarra={conBarra} />
    </>
  );
}

/** Fila de subtotal destacada (arriba de la tabla), con eficiencias desde las sumas. */
export function SubtotalFila({
  etiqueta = "Subtotal",
  columnasEtiqueta,
  sumas,
  conPickSep = true,
  detalle,
}: {
  etiqueta?: string;
  /** Cuántas columnas de texto ocupa la etiqueta antes de las métricas. */
  columnasEtiqueta: number;
  sumas: Sumas;
  conPickSep?: boolean;
  /** Texto secundario (p. ej. "123 pedidos"). */
  detalle?: string;
}) {
  return (
    <tr className="border-b-2 border-blue-500/30 bg-blue-500/[0.06] font-semibold">
      <th scope="row" colSpan={columnasEtiqueta} className="px-3 py-2.5 text-left text-foreground">
        <span className="inline-flex items-baseline gap-2">
          <span className="text-xs font-bold tracking-wide text-blue-700 uppercase dark:text-blue-300">
            {etiqueta}
          </span>
          {detalle && (
            <span className={cn(NUM, "text-xs font-medium text-muted-foreground")}>{detalle}</span>
          )}
        </span>
      </th>
      <CeldasMetricas sumas={sumas} conPickSep={conPickSep} conBarra={false} />
    </tr>
  );
}

/** Clase de fila de datos (hover sutil, sin transiciones en tablas grandes). */
export const FILA_CLASS = "border-b border-border/60 last:border-b-0 hover:bg-blue-500/[0.04]";
