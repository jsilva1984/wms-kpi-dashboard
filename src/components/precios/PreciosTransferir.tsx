"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Eraser, Loader2, ScanBarcode, Search } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, Confirmacion } from "@/components/admin/primitivas";
import {
  cantidadDe,
  Encabezado,
  ETIQUETA,
  estadoFila,
  filasDeValidacion,
  lecturasTexto,
  NUM,
  TARJETA,
  type FilaPrecios,
} from "@/components/precios/comunes";
import { DialogoTransferir, type ItemTransferencia } from "@/components/precios/DialogoTransferir";
import { HistorialPrecios } from "@/components/precios/HistorialPrecios";
import { ResultadoPrecios } from "@/components/precios/ResultadoPrecios";
import { resumirSeleccion, TablaValidacion } from "@/components/precios/TablaValidacion";
import { useValidarPrecios } from "@/hooks/queries/usePrecios";
import { agruparLecturas } from "@/lib/precios/logica";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  MAX_SKU_PRECIOS,
  type SkuValidado,
  type TransferirPreciosResponse,
  type ValidarPreciosResponse,
} from "@/schemas/precios/precios";

type OrigenValidacion = "carga" | "revalidar" | "reintento";

const TEXTAREA_CLASS =
  "h-[11.5rem] w-full resize-y rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm tabular-nums tracking-tight text-foreground uppercase placeholder:font-sans placeholder:normal-case placeholder:text-muted-foreground/70 transition-colors duration-150 ease-out focus-visible:border-amber-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/30 read-only:bg-muted/40 read-only:text-muted-foreground";

export function PreciosTransferir() {
  const idTexto = useId();
  const idAyuda = useId();
  const textoRef = useRef<HTMLTextAreaElement>(null);

  const [texto, setTexto] = useState("");
  /** Texto con el que se hizo la última validación (para detectar cambios posteriores). */
  const [textoValidado, setTextoValidado] = useState<string | null>(null);
  const [filas, setFilas] = useState<FilaPrecios[] | null>(null);
  const [resultado, setResultado] = useState<TransferirPreciosResponse | null>(null);
  const [aTransferir, setATransferir] = useState<ItemTransferencia[] | null>(null);
  const [confirmarLimpiar, setConfirmarLimpiar] = useState(false);
  const [errorValidar, setErrorValidar] = useState<string | null>(null);
  const [validando, setValidando] = useState<{ origen: OrigenValidacion; cantidad: number } | null>(null);

  const validar = useValidarPrecios();

  const agrupado = useMemo(() => agruparLecturas(texto), [texto]);
  const lecturas = agrupado.reduce((acc, i) => acc + i.cantidad, 0);
  const excedido = agrupado.length > MAX_SKU_PRECIOS;
  const pendiente = validar.isPending;
  const conResultado = resultado !== null;
  const desactualizada = filas !== null && texto !== textoValidado;

  /* ---------------- Acciones ---------------- */

  const ejecutarValidacion = (
    origen: OrigenValidacion,
    items: Pick<SkuValidado, "sku" | "cantidad">[],
    onOk: (r: ValidarPreciosResponse) => void
  ) => {
    if (pendiente || items.length === 0) return;
    setErrorValidar(null);
    setValidando({ origen, cantidad: items.length });
    validar.mutate(
      { items },
      {
        onSuccess: onOk,
        onError: (e) => setErrorValidar(e.message),
        onSettled: () => setValidando(null),
      }
    );
  };

  const validarDesdeTexto = () => {
    if (excedido || conResultado) return;
    const textoAlPedir = texto;
    const previas = filas ?? [];
    ejecutarValidacion("carga", agrupado, (r) => {
      setFilas(filasDeValidacion(r.items, previas));
      setTextoValidado(textoAlPedir);
    });
  };

  const revalidar = () => {
    if (!filas || desactualizada) return;
    const previas = filas;
    const items = filas.map((f) => ({ sku: f.sku, cantidad: cantidadDe(f.cantidadTexto) ?? f.cantidadValidada }));
    ejecutarValidacion("revalidar", items, (r) => setFilas(filasDeValidacion(r.items, previas)));
  };

  const reintentarFallidas = () => {
    if (!resultado) return;
    const items = resultado.resultados.filter((r) => !r.ok).map((r) => ({ sku: r.sku, cantidad: r.cantidad }));
    ejecutarValidacion("reintento", items, (r) => {
      const nuevoTexto = `${items.map((i) => i.sku).join("\n")}\n`;
      setTexto(nuevoTexto);
      setTextoValidado(nuevoTexto);
      setFilas(filasDeValidacion(r.items));
      setResultado(null);
    });
  };

  const limpiar = () => {
    setTexto("");
    setTextoValidado(null);
    setFilas(null);
    setResultado(null);
    setATransferir(null);
    setErrorValidar(null);
    setConfirmarLimpiar(false);
    validar.reset();
    requestAnimationFrame(() => textoRef.current?.focus());
  };

  const pedirLimpiar = () => {
    if (filas !== null || resultado !== null) setConfirmarLimpiar(true);
    else limpiar();
  };

  const cambiarFila = (sku: string, cambio: Partial<Pick<FilaPrecios, "cantidadTexto" | "ptNumero" | "marcado">>) => {
    setFilas((prev) => prev?.map((f) => (f.sku === sku ? { ...f, ...cambio } : f)) ?? null);
  };

  const marcarTodos = (valor: boolean) => {
    setFilas((prev) => prev?.map((f) => (estadoFila(f) === "listo" ? { ...f, marcado: valor } : f)) ?? null);
  };

  const abrirTransferencia = () => {
    if (!filas || desactualizada || pendiente) return;
    const items = resumirSeleccion(filas).seleccionadas.flatMap((f): ItemTransferencia[] => {
      const n = cantidadDe(f.cantidadTexto);
      return f.ptNumero !== null && n !== null ? [{ sku: f.sku, pt: f.ptNumero, cantidad: n }] : [];
    });
    if (items.length > 0) setATransferir(items);
  };

  const alTransferir = (r: TransferirPreciosResponse) => {
    // Las filas transferidas no deben poder volver a transferirse: se cierra la validación y queda el resultado.
    setATransferir(null);
    setFilas(null);
    setResultado(r);
  };

  /* ---------------- Render ---------------- */

  return (
    <div className="flex flex-col gap-6">
      {/* Paso 1: carga */}
      <section className={cn(TARJETA, "border-t-amber-500")} aria-labelledby="precios-carga">
        <Encabezado
          id="precios-carga"
          icono={ScanBarcode}
          paso={1}
          titulo="Escaneá o pegá los SKU"
          descripcion={
            <>
              Una lectura por línea; los SKU repetidos se suman. Hasta{" "}
              <span className={NUM}>{fmtEntero.format(MAX_SKU_PRECIOS)}</span> SKU distintos por carga.
            </>
          }
        />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={idTexto} className={ETIQUETA}>
              Lecturas
            </label>
            <textarea
              id={idTexto}
              ref={textoRef}
              rows={8}
              autoFocus
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="characters"
              placeholder="Un SKU por línea: escaneá con el lector o pegá desde Excel"
              value={texto}
              readOnly={conResultado || pendiente}
              aria-describedby={idAyuda}
              onChange={(e) => setTexto(e.target.value)}
              className={TEXTAREA_CLASS}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className={ETIQUETA}>Agrupado</span>
              <span id={idAyuda} className="text-xs text-muted-foreground" aria-live="polite">
                <span className={cn(NUM, "font-semibold text-foreground")}>{fmtEntero.format(lecturas)}</span>{" "}
                {lecturasTexto(lecturas)} ·{" "}
                <span
                  className={cn(
                    NUM,
                    "font-semibold",
                    excedido ? "text-rose-700 dark:text-rose-300" : "text-amber-700 dark:text-amber-300"
                  )}
                >
                  {fmtEntero.format(agrupado.length)}
                </span>{" "}
                SKU
              </span>
            </div>
            <div className="h-[11.5rem] overflow-y-auto rounded-lg border border-border/70 bg-background">
              {agrupado.length === 0 ? (
                <p className="p-3 text-sm text-muted-foreground">Todavía no hay lecturas.</p>
              ) : (
                <ul className="divide-y divide-border/50">
                  {agrupado.map((i) => (
                    <li key={i.sku} className={cn(NUM, "flex items-center justify-between gap-3 px-3 py-1.5 text-sm")}>
                      <span className="truncate font-semibold text-foreground">{i.sku}</span>
                      <span
                        className={cn(
                          "shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold",
                          i.cantidad > 1
                            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            : "bg-muted text-muted-foreground"
                        )}
                      >
                        ×{fmtEntero.format(i.cantidad)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        {excedido && (
          <Aviso tono="rose" role="alert">
            Hay <span className={NUM}>{fmtEntero.format(agrupado.length)}</span> SKU distintos: el máximo por validación es{" "}
            <span className={NUM}>{fmtEntero.format(MAX_SKU_PRECIOS)}</span>. Dividí la carga.
          </Aviso>
        )}

        {errorValidar && (
          <Aviso tono="rose" role="alert" onCerrar={() => setErrorValidar(null)}>
            No se pudo validar: {errorValidar}
          </Aviso>
        )}

        {conResultado && (
          <p className="text-xs text-muted-foreground">
            La carga ya se transfirió. Tocá <span className="font-semibold text-foreground">Nueva carga</span> para empezar
            otra.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-border/60 pt-4">
          <button
            type="button"
            onClick={pedirLimpiar}
            disabled={pendiente || (texto === "" && filas === null && resultado === null)}
            className={BOTON_SECUNDARIO}
          >
            <Eraser aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            Limpiar
          </button>
          <button
            type="button"
            onClick={validarDesdeTexto}
            disabled={agrupado.length === 0 || excedido || pendiente || conResultado}
            aria-busy={validando?.origen === "carga"}
            className={BOTON_PRIMARIO}
          >
            {validando?.origen === "carga" ? (
              <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <Search aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            )}
            Validar
          </button>
          {validando && (
            <span role="status" className="inline-flex items-center gap-2 text-sm text-amber-700 dark:text-amber-300">
              <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
              <span>
                Validando <span className={cn(NUM, "font-semibold")}>{fmtEntero.format(validando.cantidad)}</span> SKU en el
                WMS… puede tardar unos segundos por SKU
              </span>
            </span>
          )}
        </div>
      </section>

      {/* Paso 2: validación */}
      {filas !== null && (
        <TablaValidacion
          filas={filas}
          desactualizada={desactualizada}
          revalidando={validando?.origen === "revalidar"}
          onCambiarFila={cambiarFila}
          onMarcarTodos={marcarTodos}
          onRevalidar={revalidar}
          onTransferir={abrirTransferencia}
        />
      )}

      {/* Paso 4: resultado */}
      {resultado && (
        <ResultadoPrecios
          resultado={resultado}
          reintentando={validando?.origen === "reintento"}
          onNuevaCarga={limpiar}
          onReintentarFallidas={reintentarFallidas}
        />
      )}

      <HistorialPrecios />

      {/* Paso 3: diálogo de transferencia (se monta solo abierto) */}
      {aTransferir && (
        <DialogoTransferir items={aTransferir} onCerrar={() => setATransferir(null)} onTransferido={alTransferir} />
      )}

      <Confirmacion
        abierto={confirmarLimpiar}
        titulo="Limpiar la carga"
        mensaje={
          resultado
            ? "Se borran las lecturas y el resultado de la transferencia de la pantalla (el historial no se toca)."
            : "Se borran las lecturas y la validación. Vas a tener que volver a escanear."
        }
        textoConfirmar="Limpiar"
        onConfirmar={limpiar}
        onCancelar={() => setConfirmarLimpiar(false)}
      />
    </div>
  );
}
