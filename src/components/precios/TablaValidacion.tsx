"use client";

import { ArrowRightLeft, ListChecks, Loader2, RotateCw } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, CheckboxTri, type EstadoTri } from "@/components/admin/primitivas";
import {
  cantidadDe,
  Encabezado,
  estadoFila,
  filasTexto,
  fmtDiaHora,
  NUM,
  PILL,
  ptElegida,
  TARJETA,
  type EstadoFila,
  type FilaPrecios,
} from "@/components/precios/comunes";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MAX_CANTIDAD_SKU } from "@/schemas/precios/precios";

const ESTADOS: Record<EstadoFila, { texto: string; clase: string }> = {
  listo: { texto: "Listo", clase: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  supera: { texto: "Supera stock", clase: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  cantidad: { texto: "Cantidad inválida", clase: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  sin_pt: { texto: "Sin PT con stock", clase: "bg-rose-500/15 text-rose-700 dark:text-rose-300" },
  error: { texto: "Error WMS", clase: "bg-rose-500/15 text-rose-700 dark:text-rose-300" },
};

const SELECT_CLASS =
  "h-8 w-full min-w-[12rem] rounded-md border border-border bg-background px-2 font-mono text-xs tabular-nums tracking-tight text-blue-700 transition-colors duration-150 ease-out focus-visible:border-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 disabled:opacity-60 dark:text-blue-300";

const CANTIDAD_CLASS =
  "h-8 w-24 rounded-md border bg-background px-2 text-right font-mono text-sm tabular-nums tracking-tight text-foreground transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50";

export interface ResumenSeleccion {
  /** Filas marcadas y en estado "listo". */
  seleccionadas: FilaPrecios[];
  unidades: number;
  aCorregir: number;
}

export function resumirSeleccion(filas: FilaPrecios[]): ResumenSeleccion {
  const seleccionadas = filas.filter((f) => f.marcado && estadoFila(f) === "listo");
  const unidades = seleccionadas.reduce((acc, f) => acc + (cantidadDe(f.cantidadTexto) ?? 0), 0);
  const aCorregir = filas.filter((f) => {
    const e = estadoFila(f);
    return e === "supera" || e === "cantidad";
  }).length;
  return { seleccionadas, unidades, aCorregir };
}

export function TablaValidacion({
  filas,
  desactualizada,
  revalidando,
  onCambiarFila,
  onMarcarTodos,
  onRevalidar,
  onTransferir,
}: {
  filas: FilaPrecios[];
  /** El texto cambió después de validar: hay que volver a validar antes de transferir. */
  desactualizada: boolean;
  revalidando: boolean;
  onCambiarFila: (sku: string, cambio: Partial<Pick<FilaPrecios, "cantidadTexto" | "ptNumero" | "marcado">>) => void;
  onMarcarTodos: (valor: boolean) => void;
  onRevalidar: () => void;
  onTransferir: () => void;
}) {
  const seleccionables = filas.filter((f) => estadoFila(f) === "listo");
  const marcadas = seleccionables.filter((f) => f.marcado).length;
  const estadoTodos: EstadoTri =
    marcadas === 0 ? "ninguno" : marcadas === seleccionables.length ? "todos" : "algunos";
  const { seleccionadas, unidades, aCorregir } = resumirSeleccion(filas);
  const bloqueada = desactualizada || revalidando;

  return (
    <section className={cn(TARJETA, "border-t-amber-500")} aria-labelledby="precios-validacion">
      <Encabezado
        id="precios-validacion"
        icono={ListChecks}
        paso={2}
        titulo="Validación"
        descripcion="Se toma la PT más nueva con stock de cada SKU. Ajustá la cantidad y marcá lo que se transfiere."
      />

      {desactualizada && (
        <Aviso tono="amber" role="status">
          Cambiaste los SKU: volvé a validar.
        </Aviso>
      )}

      <div className="max-h-[32rem] overflow-auto rounded-lg border border-border/70">
        <table className="w-full min-w-[46rem] border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-card">
            <tr className="border-b border-border/70 text-left text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              <th scope="col" className="w-10 px-3 py-2.5">
                <CheckboxTri
                  estado={estadoTodos}
                  onCambiar={onMarcarTodos}
                  etiqueta="Marcar todas las filas listas"
                  disabled={seleccionables.length === 0 || bloqueada}
                  className="accent-blue-500"
                />
              </th>
              <th scope="col" className="px-3 py-2.5">SKU</th>
              <th scope="col" className="px-3 py-2.5">PT más nueva</th>
              <th scope="col" className="px-3 py-2.5 text-right">Disponible en PT</th>
              <th scope="col" className="px-3 py-2.5 text-right">Cantidad</th>
              <th scope="col" className="px-3 py-2.5">Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {filas.map((f) => (
              <FilaTabla key={f.sku} fila={f} bloqueada={bloqueada} onCambiar={(c) => onCambiarFila(f.sku, c)} />
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          A transferir:{" "}
          <span className={cn(NUM, "font-semibold text-foreground")}>{fmtEntero.format(seleccionadas.length)}</span> SKU ·{" "}
          <span className={cn(NUM, "font-semibold text-blue-700 dark:text-blue-300")}>{fmtEntero.format(unidades)}</span> u.
          {aCorregir > 0 && (
            <span className="font-semibold text-amber-700 dark:text-amber-300">
              {" "}
              · <span className={NUM}>{fmtEntero.format(aCorregir)}</span> {filasTexto(aCorregir)} a corregir
            </span>
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRevalidar}
            disabled={bloqueada}
            aria-busy={revalidando}
            className={BOTON_SECUNDARIO}
          >
            {revalidando ? (
              <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <RotateCw aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            )}
            Revalidar
          </button>
          <button
            type="button"
            onClick={onTransferir}
            disabled={bloqueada || seleccionadas.length === 0}
            className={BOTON_PRIMARIO}
          >
            <ArrowRightLeft aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            Transferir
          </button>
        </div>
      </div>
    </section>
  );
}

function FilaTabla({
  fila: f,
  bloqueada,
  onCambiar,
}: {
  fila: FilaPrecios;
  bloqueada: boolean;
  onCambiar: (cambio: Partial<Pick<FilaPrecios, "cantidadTexto" | "ptNumero" | "marcado">>) => void;
}) {
  const estado = estadoFila(f);
  const pt = ptElegida(f);
  const tienePt = pt !== null && f.resultado === "ok";
  const cantidadMal = estado === "supera" || estado === "cantidad";
  const { texto, clase } = ESTADOS[estado];

  return (
    <tr
      className={cn(
        "transition-colors duration-150 ease-out hover:bg-muted/40",
        (estado === "sin_pt" || estado === "error") && "bg-rose-500/[0.03]"
      )}
    >
      <td className="px-3 py-2">
        <input
          type="checkbox"
          aria-label={`Transferir ${f.sku}`}
          checked={f.marcado && estado === "listo"}
          disabled={estado !== "listo" || bloqueada}
          onChange={(e) => onCambiar({ marcado: e.target.checked })}
          className="h-4 w-4 cursor-pointer rounded accent-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed"
        />
      </td>
      <td className={cn(NUM, "px-3 py-2 font-semibold whitespace-nowrap text-foreground")}>{f.sku}</td>
      <td className="px-3 py-2">
        {f.pts.length > 1 ? (
          <div className="flex items-center gap-2">
            <select
              aria-label={`PT de ${f.sku}`}
              value={f.ptNumero ?? ""}
              disabled={bloqueada}
              onChange={(e) => onCambiar({ ptNumero: e.target.value })}
              className={SELECT_CLASS}
            >
              {f.pts.map((p) => (
                <option key={p.palletId} value={p.numero}>
                  {p.numero} · {fmtEntero.format(p.disponibles)} u.
                </option>
              ))}
            </select>
            <span className={cn(PILL, "bg-amber-500/15 text-amber-700 dark:text-amber-300")}>
              <span className={NUM}>{f.pts.length}</span> PT
            </span>
          </div>
        ) : tienePt ? (
          <div className="flex flex-col leading-tight">
            <span className={cn(NUM, "font-semibold text-blue-700 dark:text-blue-300")} title={pt.ubicacion ?? undefined}>
              {pt.numero}
            </span>
            {pt.fecha && !Number.isNaN(Date.parse(pt.fecha)) && (
              <span className={cn(NUM, "text-xs text-muted-foreground")}>{fmtDiaHora.format(new Date(pt.fecha))}</span>
            )}
          </div>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className={cn(NUM, "px-3 py-2 text-right text-foreground")}>
        {tienePt ? fmtEntero.format(pt.disponibles) : <span className="text-muted-foreground">—</span>}
      </td>
      <td className="px-3 py-2 text-right">
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={Math.min(MAX_CANTIDAD_SKU, pt?.disponibles ?? MAX_CANTIDAD_SKU)}
          step={1}
          aria-label={`Cantidad de ${f.sku}`}
          aria-invalid={cantidadMal ? true : undefined}
          value={f.cantidadTexto}
          disabled={!tienePt || bloqueada}
          onChange={(e) => onCambiar({ cantidadTexto: e.target.value })}
          className={cn(
            CANTIDAD_CLASS,
            cantidadMal
              ? "border-rose-500/70 focus-visible:ring-rose-500/30"
              : "border-border focus-visible:border-blue-500 focus-visible:ring-blue-500/30"
          )}
        />
      </td>
      <td className="px-3 py-2">
        <span className={cn(PILL, clase)} title={estado === "error" ? (f.mensaje ?? undefined) : undefined}>
          {texto}
        </span>
        {estado === "error" && f.mensaje && (
          <span className="mt-1 block max-w-[16rem] truncate text-xs text-rose-700 dark:text-rose-300" title={f.mensaje}>
            {f.mensaje}
          </span>
        )}
      </td>
    </tr>
  );
}
