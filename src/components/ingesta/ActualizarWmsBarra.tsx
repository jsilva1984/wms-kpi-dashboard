"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Database, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtEntero, fmtFechaHora } from "@/lib/format";
import {
  Aviso,
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  Dialogo,
  NUM_CLASS,
} from "@/components/admin/primitivas";
import {
  IngestaApiError,
  useActualizarWms,
  useEstadoIngesta,
} from "@/hooks/queries/useIngesta";
import { useSesion } from "@/hooks/queries/useSesion";
import {
  DIAS_INGESTA,
  TABLAS_DE_MODULO,
  type Ejecucion,
  type ModuloIngesta,
  type TablaIngesta,
} from "@/schemas/ingesta/ingesta";

/* ---------------- Reloj del cliente ---------------- */

/**
 * "Ahora" redondeado a `intervaloMs`, actualizado por un timer (sin pedir nada al
 * servidor). El snapshot es estable dentro de cada intervalo; en SSR devuelve 0.
 */
function useAhora(intervaloMs: number): number {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const id = window.setInterval(onChange, intervaloMs);
      return () => window.clearInterval(id);
    },
    [intervaloMs]
  );
  const getSnapshot = useCallback(
    () => Math.floor(Date.now() / intervaloMs) * intervaloMs,
    [intervaloMs]
  );
  return useSyncExternalStore(subscribe, getSnapshot, () => 0);
}

/* ---------------- Helpers ---------------- */

const ETIQUETA_TABLA: Record<TablaIngesta, string> = {
  grupo_pedidos: "grupos",
  tiendas_destino: "tiendas",
  grupo_tienda_pedidos: "grupo-tienda",
  pedidos_ecom: "pedidos",
  productividad: "filas de productividad",
};

/** Texto del diálogo de confirmación según el módulo. */
function TextoConfirmacion({ modulo }: { modulo: ModuloIngesta }) {
  if (modulo === "produccion") {
    return (
      <p className="text-sm text-muted-foreground">
        Se va a leer la productividad del día hábil anterior y de hoy, por marca, y reemplazar
        esos días. Tarda hasta 1 o 2 minutos.
      </p>
    );
  }
  return (
    <p className="text-sm text-muted-foreground">
      Se van a leer los pedidos de los últimos{" "}
      <span className={NUM_CLASS}>{DIAS_INGESTA}</span> días del WMS y reemplazar los datos de
      este módulo para todas las marcas. Tarda hasta 1 o 2 minutos.
    </p>
  );
}

const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;

function haceTexto(ms: number): string {
  if (ms < MIN) return "hace menos de 1 min";
  if (ms < HORA) return `hace ${Math.floor(ms / MIN)} min`;
  if (ms < DIA) {
    const h = Math.floor(ms / HORA);
    const m = Math.floor((ms % HORA) / MIN);
    return m > 0 ? `hace ${h} h ${m} min` : `hace ${h} h`;
  }
  const d = Math.floor(ms / DIA);
  return d === 1 ? "hace 1 día" : `hace ${d} días`;
}

type Tono = "emerald" | "amber" | "rose";

function tonoAntiguedad(ms: number): Tono {
  if (ms < 30 * MIN) return "emerald";
  if (ms < 4 * HORA) return "amber";
  return "rose";
}

const PUNTO: Record<Tono, string> = {
  emerald: "bg-emerald-500 ring-[3px] ring-emerald-500/20",
  amber: "bg-amber-500 ring-[3px] ring-amber-500/20",
  rose: "bg-rose-500 ring-[3px] ring-rose-500/20",
};

const TEXTO_TONO: Record<Tono, string> = {
  emerald: "text-emerald-600 dark:text-emerald-400",
  amber: "text-amber-600 dark:text-amber-400",
  rose: "text-rose-600 dark:text-rose-400",
};

function totalFilas(e: Ejecucion): number {
  return Object.values(e.filas).reduce((a, b) => a + b, 0);
}

const MS_AVISO_EXITO = 8_000;

/* ---------------- Subcomponentes ---------------- */

function SegundosDesde({ desde }: { desde: number }) {
  const ahora = useAhora(1_000);
  if (ahora === 0) return null;
  const seg = Math.max(0, Math.floor((ahora - desde) / 1_000));
  return <span className={cn(NUM_CLASS, "text-blue-600 dark:text-blue-400")}>{seg} s</span>;
}

function Antiguedad({ ultimaOk }: { ultimaOk: Ejecucion }) {
  const ahora = useAhora(30_000);
  const fin = Date.parse(ultimaOk.finalizadaEn ?? ultimaOk.iniciadaEn);
  const ms = ahora === 0 ? 0 : Math.max(0, ahora - fin);
  const tono = tonoAntiguedad(ms);
  const exacta = fmtFechaHora.format(new Date(fin));
  const quien = ultimaOk.iniciadoPorEmail;

  return (
    <div className="flex min-w-0 items-start gap-2.5" title={`${exacta}${quien ? ` · ${quien}` : ""}`}>
      <span aria-hidden className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", PUNTO[tono])} />
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">
          Datos del WMS actualizados{" "}
          <span className={cn("font-semibold", TEXTO_TONO[tono])}>{haceTexto(ms)}</span>
        </p>
        <p className="truncate text-xs text-muted-foreground">
          <span className={NUM_CLASS}>{exacta}</span>
          {quien && <> · por {quien}</>}
        </p>
      </div>
    </div>
  );
}

function ResumenFilas({ modulo, ultimaOk }: { modulo: ModuloIngesta; ultimaOk: Ejecucion }) {
  const tablas: readonly TablaIngesta[] = TABLAS_DE_MODULO[modulo];
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
      <Database aria-hidden className="h-3.5 w-3.5 text-violet-500" strokeWidth={1.75} />
      {tablas.map((t, i) => (
        <span key={t}>
          {i > 0 && <span aria-hidden className="mr-1.5">·</span>}
          <span className={cn(NUM_CLASS, "font-semibold text-foreground")}>
            {fmtEntero.format(ultimaOk.filas[t] ?? 0)}
          </span>{" "}
          {ETIQUETA_TABLA[t]}
        </span>
      ))}
    </p>
  );
}

/* ---------------- Barra ---------------- */

const CAJA =
  "flex min-h-16 flex-col gap-3 rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card px-4 py-3 text-card-foreground sm:flex-row sm:items-center sm:justify-between";

export function ActualizarWmsBarra({ modulo }: { modulo: ModuloIngesta }) {
  const estadoQ = useEstadoIngesta(modulo);
  const sesion = useSesion();
  const mutacion = useActualizarWms(modulo);
  const [confirmando, setConfirmando] = useState(false);

  const { isSuccess, reset, submittedAt } = mutacion;
  useEffect(() => {
    if (!isSuccess) return;
    const id = window.setTimeout(() => reset(), MS_AVISO_EXITO);
    return () => window.clearTimeout(id);
  }, [isSuccess, reset, submittedAt]);

  if (estadoQ.isPending) {
    return (
      <div className={CAJA} aria-hidden>
        <div className="flex items-center gap-2.5">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-muted" />
          <span className="h-4 w-64 max-w-[60vw] animate-pulse rounded bg-muted" />
        </div>
        <span className="h-9 w-48 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }

  if (estadoQ.isError) {
    return (
      <Aviso tono="rose" role="alert">
        No se pudo consultar el estado de los datos del WMS: {estadoQ.error.message}
      </Aviso>
    );
  }

  const estado = estadoQ.data;
  if (estado === null) return null;

  const { ultimaOk, enCurso, ultimoError, puedeActualizar } = estado;
  const ocupado = enCurso !== null || mutacion.isPending;
  const emailSesion = sesion.data?.email ?? null;
  const deOtro =
    enCurso !== null &&
    enCurso.iniciadoPorEmail !== null &&
    emailSesion !== null &&
    enCurso.iniciadoPorEmail.toLowerCase() !== emailSesion.toLowerCase() &&
    !mutacion.isPending;

  const desde = enCurso
    ? Date.parse(enCurso.iniciadaEn)
    : mutacion.isPending && submittedAt > 0
      ? submittedAt
      : null;

  const errorMut = mutacion.error;
  const sellers = ultimaOk?.sellersDesconocidos ?? [];
  const esAdmin = sesion.data?.esAdmin === true;

  return (
    <div className="flex flex-col gap-2">
      <section aria-label="Datos del WMS" className={CAJA}>
        <div aria-live="polite" className="flex min-w-0 flex-col gap-1.5">
          {ocupado ? (
            <div className="flex min-w-0 items-start gap-2.5">
              <RefreshCw
                aria-hidden
                className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-blue-500"
                strokeWidth={1.75}
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">
                  {deOtro
                    ? `Actualizando (lo inició ${enCurso?.iniciadoPorEmail ?? "otra persona"})…`
                    : "Actualizando desde el WMS…"}
                </p>
                <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                  <span>{enCurso?.paso ?? "Iniciando…"}</span>
                  {desde !== null && (
                    <>
                      <span aria-hidden>·</span>
                      <SegundosDesde desde={desde} />
                    </>
                  )}
                </p>
              </div>
            </div>
          ) : ultimaOk ? (
            <Antiguedad ultimaOk={ultimaOk} />
          ) : (
            <div className="flex items-center gap-2.5">
              <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-full", PUNTO.rose)} />
              <p className="text-sm font-medium text-foreground">
                Todavía no se leyeron datos del WMS para este módulo.
              </p>
            </div>
          )}
          {ultimaOk && <ResumenFilas modulo={modulo} ultimaOk={ultimaOk} />}
        </div>

        {puedeActualizar && (
          <button
            type="button"
            onClick={() => setConfirmando(true)}
            disabled={ocupado}
            aria-busy={ocupado}
            className={cn(BOTON_PRIMARIO, "shrink-0 self-start sm:self-auto")}
          >
            <RefreshCw
              aria-hidden
              className={cn("h-4 w-4", ocupado && "animate-spin")}
              strokeWidth={1.75}
            />
            {ocupado ? "Actualizando…" : "Actualizar desde WMS"}
          </button>
        )}
      </section>

      {errorMut ? (
        <Aviso tono="rose" role="alert" onCerrar={() => reset()}>
          {errorMut.message}
          {errorMut instanceof IngestaApiError &&
            errorMut.codigo === "MUY_PRONTO" &&
            errorMut.reintentarEnSeg !== undefined && (
              <>
                {" "}
                Podés reintentar en{" "}
                <span className={NUM_CLASS}>{fmtEntero.format(errorMut.reintentarEnSeg)}</span> s.
              </>
            )}
        </Aviso>
      ) : (
        ultimoError &&
        !ocupado && (
          <Aviso tono="amber" role="status">
            La última actualización falló
            {" ("}
            <span className={NUM_CLASS}>
              {fmtFechaHora.format(new Date(ultimoError.finalizadaEn ?? ultimoError.iniciadaEn))}
            </span>
            {"): "}
            {ultimoError.error ?? "error desconocido."}
          </Aviso>
        )
      )}

      {mutacion.isSuccess && (
        <Aviso tono="emerald" role="status" onCerrar={() => reset()}>
          Datos actualizados:{" "}
          <span className={NUM_CLASS}>{fmtEntero.format(totalFilas(mutacion.data))}</span> filas.
        </Aviso>
      )}

      {esAdmin && sellers.length > 0 && (
        <Aviso tono="amber" role="status">
          {modulo === "produccion"
            ? "Hay productividad de marcas del WMS sin marca dada de alta"
            : "Hay pedidos de sellers sin marca dada de alta"}{" "}
          ({sellers.join(", ")}). Quedaron en
          &apos;Sin seller&apos;. Dalos de alta en{" "}
          <Link
            href="/admin/marcas"
            className="font-semibold underline underline-offset-2 hover:opacity-80"
          >
            Administración → Marcas
          </Link>
          .
        </Aviso>
      )}

      <Dialogo
        abierto={confirmando}
        onCerrar={() => setConfirmando(false)}
        titulo="Actualizar desde WMS"
        acento="blue"
      >
        <TextoConfirmacion modulo={modulo} />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmando(false)}
            className={BOTON_SECUNDARIO}
            autoFocus
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={ocupado}
            onClick={() => {
              setConfirmando(false);
              mutacion.mutate();
            }}
            className={BOTON_PRIMARIO}
          >
            <RefreshCw aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            Actualizar
          </button>
        </div>
      </Dialogo>
    </div>
  );
}
