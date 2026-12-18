import { cn } from "@/lib/utils";
import { ETIQUETA_ZEBRA } from "@/schemas/exportaciones/zebra";

/**
 * Vista previa ORIENTATIVA de una etiqueta física de la Zebra (10×15 vertical, 832×1206 dots a 203 dpi) con los
 * 2 códigos que lleva: barras simuladas (no es un Code128 real) + el texto. SVG con viewBox en dots. Negro sobre
 * blanco porque representa el papel, no la UI.
 */

const { anchoDots: W, largoDots: H } = ETIQUETA_ZEBRA;
const NEGRO = "#000000";
const BLANCO = "#FFFFFF";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/** Anchos (en módulos) alternando barra/espacio, deterministas a partir del texto. */
function patron(texto: string): number[] {
  const anchos: number[] = [2, 1, 1, 2, 3, 1]; // "inicio"
  for (const ch of texto) {
    const c = ch.charCodeAt(0);
    anchos.push((c % 3) + 1, ((c >> 2) % 3) + 1, ((c >> 4) % 2) + 1, ((c >> 1) % 3) + 1, (c % 2) + 1, ((c >> 3) % 3) + 1);
  }
  anchos.push(2, 3, 3, 1, 1, 1, 2); // "fin"
  return anchos;
}

function Codigo({ texto, y0, alto }: { texto: string; y0: number; alto: number }) {
  const anchos = patron(texto);
  const modulos = anchos.reduce((a, b) => a + b, 0);
  const anchoBarras = W - 2 * 70;
  const modulo = anchoBarras / modulos;
  const altoBarras = alto * 0.5;
  const yBarras = y0 + alto * 0.16;

  let x = 70;
  const barras: React.ReactNode[] = [];
  anchos.forEach((a, i) => {
    const w = a * modulo;
    if (i % 2 === 0) barras.push(<rect key={i} x={x} y={yBarras} width={w} height={altoBarras} fill={NEGRO} />);
    x += w;
  });

  return (
    <g>
      {barras}
      <text
        x={W / 2}
        y={yBarras + altoBarras + 95}
        textAnchor="middle"
        fontFamily={MONO}
        fontSize={64}
        fontWeight={700}
        fill={NEGRO}
      >
        {texto}
      </text>
    </g>
  );
}

export function VistaEtiqueta({
  codigos,
  className,
}: {
  /** Hasta 2 textos (`interlocal-03724`, `interlocal-03725`); la mitad sin código queda en blanco. */
  codigos: readonly string[];
  className?: string;
}) {
  const [a, b] = codigos;
  const mitad = H / 2;
  return (
    <figure className={cn("flex w-[220px] shrink-0 flex-col gap-1.5", className)}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Vista previa de la etiqueta con ${codigos.slice(0, 2).join(" y ") || "ningún código"}`}
        className="h-auto w-full rounded-md shadow-sm ring-1 ring-teal-500/40"
      >
        <rect x={0} y={0} width={W} height={H} fill={BLANCO} />
        {a && <Codigo texto={a} y0={0} alto={mitad} />}
        <line x1={30} x2={W - 30} y1={mitad} y2={mitad} stroke={NEGRO} strokeWidth={3} strokeDasharray="18 14" opacity={0.35} />
        {b && <Codigo texto={b} y0={mitad} alto={mitad} />}
      </svg>
      <figcaption className="text-center text-[11px] text-muted-foreground">
        Vista orientativa · <span className="font-mono tabular-nums tracking-tight">10 × 15</span> cm · 2 códigos por etiqueta
      </figcaption>
    </figure>
  );
}
