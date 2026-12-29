"use client";

import { useId, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Eye } from "lucide-react";
import { Aviso } from "@/components/admin/primitivas";
import { LINK_TEAL, NUM, TARJETA } from "@/components/expedicion/comunes";
import { Encabezado } from "@/components/expedicion/generador/piezas";
import {
  ALTO_TINTA,
  componerEtiqueta,
  medidasDots,
  rectangulosDeBarras,
  rectangulosDeQr,
  type ElementoEtiqueta,
  type Rectangulo,
  type RenglonEtiqueta,
} from "@/lib/expedicion/generador";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import { TAMANOS_ETIQUETA, type DisenoEtiqueta } from "@/schemas/expedicion/generador";

const BOTON_PASO =
  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-teal-500/40 bg-teal-500/10 text-teal-700 transition-colors duration-150 ease-out hover:bg-teal-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:pointer-events-none disabled:opacity-40 dark:text-teal-300";

/** Punto de anclaje del texto dentro de su caja. */
const ANCLAJE = {
  izquierda: { parte: 0, ancla: "start" },
  centro: { parte: 0.5, ancla: "middle" },
  derecha: { parte: 1, ancla: "end" },
} as const;
/** Alto de las mayúsculas de Arial respecto del cuerpo. */
const MAYUSCULA_ARIAL = 0.716;

const trazo = (rects: readonly Rectangulo[]) => rects.map((r) => `M${r.x} ${r.y}h${r.ancho}v${r.alto}h${-r.ancho}z`).join("");

function Elemento({ e, anchoEtiqueta }: { e: ElementoEtiqueta; anchoEtiqueta: number }) {
  switch (e.tipo) {
    case "barras":
      return <path d={trazo(rectangulosDeBarras(e))} fill="black" shapeRendering="crispEdges" />;
    case "qr":
      return <path d={trazo(rectangulosDeQr(e))} fill="black" shapeRendering="crispEdges" />;
    case "texto": {
      // Solo se comprime si se pasaría de la caja.
      const sePasa = e.texto.length * e.alto * 0.62 > e.ancho;
      const { parte, ancla } = ANCLAJE[e.alineacion];
      return (
        <text
          x={e.x + e.ancho * parte}
          y={e.y + e.alto * ALTO_TINTA}
          fontSize={(e.alto * ALTO_TINTA) / MAYUSCULA_ARIAL}
          fontWeight={700}
          fontFamily='"Arial Narrow", "Liberation Sans Narrow", "Roboto Condensed", Arial, sans-serif'
          textAnchor={ancla}
          fill="black"
          {...(sePasa ? { textLength: e.ancho, lengthAdjust: "spacingAndGlyphs" as const } : {})}
        >
          {e.texto}
        </text>
      );
    }
    case "corte":
      return <line x1={0} x2={anchoEtiqueta} y1={e.y} y2={e.y} stroke="#0d9488" strokeWidth={3} strokeDasharray="18 14" />;
  }
}

function Etiqueta({ diseno, hoja }: { diseno: DisenoEtiqueta; hoja: readonly RenglonEtiqueta[] }) {
  const { ancho, alto } = medidasDots(diseno.tamano);
  const elementos = useMemo(() => componerEtiqueta(diseno, hoja), [diseno, hoja]);
  return (
    <svg
      viewBox={`0 0 ${ancho} ${alto}`}
      role="img"
      aria-label={`Etiqueta con ${hoja.map((r) => r.codigo).join(" y ")}`}
      className="mx-auto block w-full max-w-[19rem] rounded-md bg-white shadow-md ring-1 ring-teal-500/30"
    >
      {elementos.map((e, i) => (
        <Elemento key={i} e={e} anchoEtiqueta={ancho} />
      ))}
    </svg>
  );
}

/** Dibuja una etiqueta por vez, con las mismas posiciones que salen en la Zebra. */
export function VistaPrevia({
  diseno,
  hojas,
  problema,
  className,
}: {
  diseno: DisenoEtiqueta;
  hojas: readonly (readonly RenglonEtiqueta[])[];
  /** Con un problema pendiente no se dibuja nada. */
  problema: string | null;
  className?: string;
}) {
  const idTitulo = useId();
  const [pedido, setPedido] = useState(0);
  const total = hojas.length;
  const indice = Math.max(0, Math.min(pedido, total - 1));

  return (
    <section className={cn(TARJETA, "border-t-teal-500", className)} aria-labelledby={idTitulo}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Encabezado icono={Eye} titulo="Vista previa" id={idTitulo} />
        <span className={cn(NUM, "text-xs font-semibold text-teal-700 dark:text-teal-300")}>
          {TAMANOS_ETIQUETA[diseno.tamano].nombre}
        </span>
      </div>
      {problema || total === 0 ? (
        <Aviso tono="amber" role="status">
          <span className="break-words">{problema ?? "No hay etiquetas para mostrar."}</span>
        </Aviso>
      ) : (
        <>
          <Etiqueta diseno={diseno} hoja={hojas[indice]} />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setPedido(indice - 1)}
              disabled={indice === 0}
              aria-label="Etiqueta anterior"
              className={BOTON_PASO}
            >
              <ChevronLeft aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <p className="text-center text-sm text-muted-foreground" aria-live="polite">
              Etiqueta <span className={cn(NUM, "font-semibold text-foreground")}>{fmtEntero.format(indice + 1)}</span> de{" "}
              <span className={cn(NUM, "font-semibold text-foreground")}>{fmtEntero.format(total)}</span>
            </p>
            <button
              type="button"
              onClick={() => setPedido(indice + 1)}
              disabled={indice >= total - 1}
              aria-label="Etiqueta siguiente"
              className={BOTON_PASO}
            >
              <ChevronRight aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setPedido(total - 1)}
            disabled={indice >= total - 1}
            className={cn(LINK_TEAL, "self-center")}
          >
            Ver la última
          </button>
        </>
      )}
    </section>
  );
}
