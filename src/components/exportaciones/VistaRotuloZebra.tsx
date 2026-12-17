import { cn } from "@/lib/utils";
import type { RotuloExportacion } from "@/lib/exportaciones/rotulos";
import { ETIQUETA_ZEBRA } from "@/schemas/exportaciones/zebra";

/**
 * Vista previa ORIENTATIVA de un rótulo de la Zebra (10×15 vertical, 832×1206 dots a 203 dpi), con las mismas filas
 * que el ZPL. Se dibuja en SVG con el viewBox en dots, así escala a cualquier ancho. Negro sobre blanco porque
 * representa el papel de la etiqueta, no la UI.
 */

const { anchoDots: W, largoDots: H } = ETIQUETA_ZEBRA;
const M = 14; // margen del marco
const FUENTE = "Arial, Helvetica, sans-serif";
const NEGRO = "#000000";
const BLANCO = "#FFFFFF";

/** Recorta a `n` caracteres con "…" (la etiqueta real hace lo suyo; esto es solo para que no desborde). */
function cortar(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

/** Parte en hasta `maxLineas` renglones de ~`ancho` caracteres, cortando por palabras. */
function renglones(s: string, ancho: number, maxLineas: number): string[] {
  const out: string[] = [];
  let actual = "";
  for (const palabra of s.split(/\s+/).filter(Boolean)) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (prueba.length <= ancho || !actual) {
      actual = prueba;
    } else {
      out.push(actual);
      actual = palabra;
    }
  }
  if (actual) out.push(actual);
  if (out.length > maxLineas) {
    const resto = out.slice(maxLineas - 1).join(" ");
    return [...out.slice(0, maxLineas - 1), cortar(resto, ancho)];
  }
  return out.map((l) => cortar(l, ancho));
}

function Rotulo({ x, y, children }: { x: number; y: number; children: string }) {
  return (
    <text x={x} y={y} fontFamily={FUENTE} fontSize={24} fontWeight={700} fill={NEGRO} letterSpacing={2}>
      {children}
    </text>
  );
}

function Linea({ y }: { y: number }) {
  return <line x1={M} x2={W - M} y1={y} y2={y} stroke={NEGRO} strokeWidth={4} />;
}

export function VistaRotuloZebra({ rotulo, className }: { rotulo: RotuloExportacion; className?: string }) {
  const x = 40;
  const importador = renglones(rotulo.importador, 30, 2);
  const nt = `${rotulo.numero}/${rotulo.total}`;
  // "n/T" lo más grande posible sin pasarse del ancho (~0,6 em por carácter).
  const tamNt = Math.min(240, Math.floor((W - 2 * M - 60) / (nt.length * 0.6)));

  return (
    <figure className={cn("flex w-[220px] shrink-0 flex-col gap-1.5", className)}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Vista previa del rótulo ${nt} para ${rotulo.destino}`}
        className="h-auto w-full rounded-md shadow-sm ring-1 ring-indigo-500/30"
      >
        <rect x={0} y={0} width={W} height={H} fill={BLANCO} />
        <rect x={M} y={M} width={W - 2 * M} height={H - 2 * M} fill="none" stroke={NEGRO} strokeWidth={5} />

        {/* Exportador + CUIT */}
        <Rotulo x={x} y={62}>EXPORTADOR</Rotulo>
        <text x={x} y={118} fontFamily={FUENTE} fontSize={48} fontWeight={700} fill={NEGRO}>
          {cortar(rotulo.exportador, 28)}
        </text>
        <text x={x} y={166} fontFamily={FUENTE} fontSize={34} fill={NEGRO}>
          CUIT {rotulo.cuitExportador}
        </text>
        <Linea y={190} />

        {/* Importador + ID fiscal */}
        <Rotulo x={x} y={232}>IMPORTADOR</Rotulo>
        {importador.map((l, i) => (
          <text key={i} x={x} y={282 + i * 46} fontFamily={FUENTE} fontSize={40} fontWeight={700} fill={NEGRO}>
            {l}
          </text>
        ))}
        <text x={x} y={282 + importador.length * 46 + 4} fontFamily={FUENTE} fontSize={32} fill={NEGRO}>
          ID FISCAL {cortar(rotulo.idFiscalImportador, 30)}
        </text>
        <Linea y={400} />

        {/* Descripción */}
        <Rotulo x={x} y={442}>DESCRIPCIÓN</Rotulo>
        {renglones(rotulo.descripcion, 36, 2).map((l, i) => (
          <text key={i} x={x} y={490 + i * 40} fontFamily={FUENTE} fontSize={34} fill={NEGRO}>
            {l}
          </text>
        ))}
        <Linea y={550} />

        {/* Destino */}
        <Rotulo x={x} y={592}>DESTINO</Rotulo>
        <text x={x} y={658} fontFamily={FUENTE} fontSize={60} fontWeight={700} fill={NEGRO}>
          {cortar(rotulo.destino, 22)}
        </text>
        <Linea y={685} />

        {/* Origen */}
        <Rotulo x={x} y={727}>ORIGEN</Rotulo>
        <text x={x} y={775} fontFamily={FUENTE} fontSize={34} fill={NEGRO}>
          {cortar(rotulo.origen, 38)}
        </text>
        <Linea y={800} />

        {/* Kg brutos / netos */}
        <line x1={W / 2} x2={W / 2} y1={800} y2={950} stroke={NEGRO} strokeWidth={4} />
        <Rotulo x={x} y={842}>KG BRUTOS</Rotulo>
        <text x={x} y={918} fontSize={60} fontWeight={700} fill={NEGRO} className="font-mono tabular-nums tracking-tight">
          {rotulo.kgBrutos}
        </text>
        <Rotulo x={W / 2 + 26} y={842}>KG NETOS</Rotulo>
        <text
          x={W / 2 + 26}
          y={918}
          fontSize={60}
          fontWeight={700}
          fill={NEGRO}
          className="font-mono tabular-nums tracking-tight"
        >
          {rotulo.kgNetos}
        </text>
        <Linea y={950} />

        {/* Bulto n/T */}
        <Rotulo x={x} y={992}>BULTO</Rotulo>
        <text
          x={W / 2}
          y={H - M - 50}
          textAnchor="middle"
          fontSize={tamNt}
          fontWeight={700}
          fill={NEGRO}
          className="font-mono tabular-nums tracking-tight"
        >
          {nt}
        </text>
      </svg>
      <figcaption className="text-center text-[11px] text-muted-foreground">
        Vista orientativa · 10 × 15 cm · rótulo{" "}
        <span className="font-mono font-semibold tabular-nums tracking-tight text-indigo-700 dark:text-indigo-300">{nt}</span>
      </figcaption>
    </figure>
  );
}
