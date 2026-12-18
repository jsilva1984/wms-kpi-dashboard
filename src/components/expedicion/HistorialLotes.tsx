"use client";

import { History, Info, Loader2, RotateCw } from "lucide-react";
import { BOTON_TEAL_SUAVE, NUM, TARJETA, etiquetasTexto } from "@/components/expedicion/comunes";
import { EncabezadoPaso } from "@/components/exportaciones/comunes";
import { fmtEntero, fmtFechaHora } from "@/lib/format";
import { cn } from "@/lib/utils";
import { textoEtiqueta, type EstadoLote, type LoteEtiquetas } from "@/schemas/expedicion/etiquetas";

/** Un `pendiente` más viejo que esto probablemente quedó así porque se cerró la pestaña antes de terminar. */
const PENDIENTE_VIEJO_MS = 10 * 60_000;

/** Última etiqueta impresa por el Panel (antes del tablero). */
const ULTIMA_DEL_PANEL = 3723;

const ESTADOS: Record<EstadoLote, { texto: string; pill: string; punto: string }> = {
  impreso: {
    texto: "Impreso",
    pill: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    punto: "bg-emerald-500",
  },
  pendiente: {
    texto: "Pendiente",
    pill: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
    punto: "bg-amber-500",
  },
  fallo: {
    texto: "Falló",
    pill: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    punto: "bg-rose-500",
  },
};

function PillEstado({ estado }: { estado: EstadoLote }) {
  const e = ESTADOS[estado];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold", e.pill)}>
      <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", e.punto)} />
      {e.texto}
    </span>
  );
}

function fecha(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : fmtFechaHora.format(d);
}

export interface HistorialLotesProps {
  lotes: readonly LoteEtiquetas[];
  /** Momento de referencia para "pendiente viejo" (p. ej. `dataUpdatedAt` de la query). 0 = no se marca. */
  referenciaMs: number;
  /** Se puede reimprimir ahora (permiso, impresora lista y nada imprimiéndose). */
  puedeReimprimir: boolean;
  /** Por qué no (title del botón) cuando `puedeReimprimir` es false. */
  motivoNoReimprimir?: string;
  /** Lote que se está imprimiendo en esta pestaña. */
  loteEnCurso: number | null;
  /** Si el usuario no tiene permiso de imprimir, no se muestran los botones. */
  conAcciones: boolean;
  onReimprimir: (lote: LoteEtiquetas) => void;
}

export function HistorialLotes({
  lotes,
  referenciaMs,
  puedeReimprimir,
  motivoNoReimprimir,
  loteEnCurso,
  conAcciones,
  onReimprimir,
}: HistorialLotesProps) {
  return (
    <section className={cn(TARJETA, "border-t-violet-500")} aria-labelledby="etq-historial">
      <div id="etq-historial">
        <EncabezadoPaso
          icono={History}
          tono="violet"
          titulo="Últimos lotes"
          descripcion="Cada impresión reserva un rango de números. Reimprimir usa los mismos números (no gasta nuevos)."
        />
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-blue-500/40 bg-blue-500/10 px-3 py-2.5 text-sm font-medium text-blue-700 dark:text-blue-300">
        <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
        <span>
          Las etiquetas hasta la <span className={cn(NUM, "font-semibold")}>{textoEtiqueta(ULTIMA_DEL_PANEL)}</span> se
          imprimieron en el Panel.
        </span>
      </div>

      {lotes.length === 0 ? (
        <p className="rounded-lg border border-dashed border-violet-500/30 bg-violet-500/5 px-3 py-6 text-center text-sm text-muted-foreground">
          Todavía no se imprimieron etiquetas desde el tablero.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border/70">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted/40 text-left text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              <tr>
                <th scope="col" className="px-3 py-2">
                  Números
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Cant.
                </th>
                <th scope="col" className="px-3 py-2">
                  Estado
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Reimpr.
                </th>
                <th scope="col" className="px-3 py-2">
                  Impresora
                </th>
                <th scope="col" className="px-3 py-2">
                  Quién · cuándo
                </th>
                {conAcciones && (
                  <th scope="col" className="px-3 py-2 text-right">
                    <span className="sr-only">Acciones</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {lotes.map((l) => {
                const enCurso = loteEnCurso === l.id;
                const creado = Date.parse(l.creadoEn);
                const pendienteViejo =
                  l.estado === "pendiente" && referenciaMs > 0 && !Number.isNaN(creado) && referenciaMs - creado > PENDIENTE_VIEJO_MS;
                return (
                  <tr key={l.id} className="transition-colors duration-150 ease-out hover:bg-violet-500/5">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className={cn(NUM, "font-semibold text-foreground")}>{textoEtiqueta(l.desde)}</span>
                      <span className="mx-1.5 text-muted-foreground">→</span>
                      <span className={cn(NUM, "font-semibold text-foreground")}>{textoEtiqueta(l.hasta)}</span>
                    </td>
                    <td className={cn(NUM, "px-3 py-2.5 text-right font-semibold text-blue-700 dark:text-blue-300")}>
                      {fmtEntero.format(l.cantidad)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-col items-start gap-1">
                        <PillEstado estado={l.estado} />
                        {pendienteViejo && (
                          <span className="text-[11px] text-amber-700 dark:text-amber-300">
                            Sin resultado: probablemente se cerró la pestaña.
                          </span>
                        )}
                        {l.estado === "fallo" && l.mensaje && (
                          <span className="max-w-[220px] truncate text-[11px] text-rose-700 dark:text-rose-300" title={l.mensaje}>
                            {l.mensaje}
                          </span>
                        )}
                      </div>
                    </td>
                    <td
                      className={cn(
                        NUM,
                        "px-3 py-2.5 text-right",
                        l.reimpresiones > 0 ? "font-semibold text-violet-700 dark:text-violet-300" : "text-muted-foreground"
                      )}
                    >
                      {fmtEntero.format(l.reimpresiones)}
                    </td>
                    <td className="max-w-[200px] truncate px-3 py-2.5 text-muted-foreground" title={l.impresora ?? undefined}>
                      {l.impresora ?? "—"}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="text-foreground">{l.creadoPor ?? "—"}</div>
                      <div className={cn(NUM, "text-xs text-muted-foreground")}>{fecha(l.creadoEn)}</div>
                    </td>
                    {conAcciones && (
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onReimprimir(l)}
                          disabled={!puedeReimprimir}
                          title={puedeReimprimir ? `Reimprimir ${l.cantidad} ${etiquetasTexto(l.cantidad)} con los mismos números` : motivoNoReimprimir}
                          className={BOTON_TEAL_SUAVE}
                        >
                          {enCurso ? (
                            <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
                          ) : (
                            <RotateCw aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                          )}
                          {enCurso ? "Imprimiendo…" : "Reimprimir"}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
