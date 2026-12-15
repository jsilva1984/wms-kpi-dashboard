"use client";

import { useCallback, useEffect, useId, useSyncExternalStore } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, NUM_CLASS } from "@/components/admin/primitivas";
import { BarraActualizarSkeleton } from "@/components/ingesta/BarraActualizarSkeleton";
import { useActualizarSimple } from "@/hooks/queries/useActualizarSimple";
import { IngestaApiError, useEstadoIngesta } from "@/hooks/queries/useIngesta";
import { useSesion } from "@/hooks/queries/useSesion";
import { fmtEntero, fmtFechaHora } from "@/lib/format";
import { ETIQUETA_MODULO } from "@/lib/permisos-etiquetas";
import { cn } from "@/lib/utils";
import type { Ejecucion, ModuloIngesta } from "@/schemas/ingesta/ingesta";

/* ---------------- Reloj del cliente ---------------- */

/** "Ahora" redondeado a `intervaloMs` (timer local, sin pedir nada al servidor). SSR → 0. */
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

const MS_AVISO_EXITO = 8_000;

/** Qué registros quedan en 'Sin seller' cuando el WMS trae marcas sin dar de alta. */
const REGISTROS_SELLER: Partial<Record<ModuloIngesta, string>> = {
  despacho: "contenedores",
  carga_inicial: "pedidos",
  remanentes: "pedidos",
};

const CAJA =
  "flex min-h-16 flex-col gap-3 rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card px-4 py-3 text-card-foreground sm:flex-row sm:items-center sm:justify-between";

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

/* ---------------- Barra ---------------- */

export interface ActualizarSimpleBarraProps {
  /** Módulo de ingesta (estado, permisos y datos a invalidar). */
  modulo: ModuloIngesta;
  /** POST sin body que dispara la lectura completa y responde la `Ejecucion` final. */
  endpoint: string;
  /** Qué lee y cuánto tarda (se muestra debajo del botón). */
  descripcion: string;
}

/**
 * Estado de la foto de un módulo + "Actualizar desde WMS" de un solo botón (sin rango):
 * un POST que reemplaza los datos del módulo. No muestra conteos de filas por tabla.
 */
export function ActualizarSimpleBarra({ modulo, endpoint, descripcion }: ActualizarSimpleBarraProps) {
  const estadoQ = useEstadoIngesta(modulo);
  const sesion = useSesion();
  const actualizar = useActualizarSimple(modulo, endpoint);
  const descId = useId();
  const nombre = ETIQUETA_MODULO[modulo];

  const { isSuccess: exitoso, submittedAt, reset } = actualizar;
  useEffect(() => {
    if (!exitoso) return;
    const id = window.setTimeout(() => reset(), MS_AVISO_EXITO);
    return () => window.clearTimeout(id);
  }, [exitoso, reset, submittedAt]);

  if (estadoQ.isPending) return <BarraActualizarSkeleton />;

  if (estadoQ.isError) {
    return (
      <Aviso tono="rose" role="alert">
        No se pudo consultar el estado de {nombre}: {estadoQ.error.message}
      </Aviso>
    );
  }

  const estado = estadoQ.data;
  if (estado === null) return null;

  const { ultimaOk, enCurso, ultimoError, puedeActualizar } = estado;
  const propia = actualizar.isPending;
  const ocupado = enCurso !== null || propia;
  const emailSesion = sesion.data?.email ?? null;
  const deOtro =
    !propia &&
    enCurso !== null &&
    enCurso.iniciadoPorEmail !== null &&
    emailSesion !== null &&
    enCurso.iniciadoPorEmail.toLowerCase() !== emailSesion.toLowerCase();

  const desde = enCurso
    ? Date.parse(enCurso.iniciadaEn)
    : propia && submittedAt > 0
      ? submittedAt
      : null;

  const sellers = ultimaOk?.sellersDesconocidos ?? [];
  const esAdmin = sesion.data?.esAdmin === true;
  const error = actualizar.error;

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
                Todavía no se leyeron datos del WMS para {nombre}.
              </p>
            </div>
          )}
        </div>

        {puedeActualizar && (
          <div className="flex shrink-0 flex-col items-start gap-1 self-start sm:items-end sm:self-auto">
            <button
              type="button"
              onClick={() => actualizar.mutate()}
              disabled={ocupado}
              aria-busy={ocupado}
              aria-describedby={descId}
              title={descripcion}
              className={BOTON_PRIMARIO}
            >
              <RefreshCw
                aria-hidden
                className={cn("h-4 w-4", ocupado && "animate-spin")}
                strokeWidth={1.75}
              />
              {ocupado ? "Actualizando…" : "Actualizar desde WMS"}
            </button>
            <p id={descId} className="max-w-xs text-[11px] text-muted-foreground sm:text-right">
              {descripcion}
            </p>
          </div>
        )}
      </section>

      {error ? (
        <Aviso tono="rose" role="alert" onCerrar={() => reset()}>
          {error.message}
          {error instanceof IngestaApiError && error.codigo === "EN_CURSO" && enCurso?.iniciadoPorEmail && (
            <> (lo inició {enCurso.iniciadoPorEmail})</>
          )}
          {error instanceof IngestaApiError &&
            error.codigo === "MUY_PRONTO" &&
            error.reintentarEnSeg !== undefined && (
              <>
                {" "}
                Podés reintentar en{" "}
                <span className={NUM_CLASS}>{fmtEntero.format(error.reintentarEnSeg)}</span> s.
              </>
            )}
        </Aviso>
      ) : (
        ultimoError &&
        !ocupado && (
          <Aviso tono="amber" role="status">
            La última actualización falló (
            <span className={NUM_CLASS}>
              {fmtFechaHora.format(new Date(ultimoError.finalizadaEn ?? ultimoError.iniciadaEn))}
            </span>
            ): {ultimoError.error ?? "error desconocido."}
          </Aviso>
        )
      )}

      {exitoso && (
        <Aviso tono="emerald" role="status" onCerrar={() => reset()}>
          Listo: {nombre} actualizado desde el WMS.
        </Aviso>
      )}

      {esAdmin && sellers.length > 0 && (
        <Aviso tono="amber" role="status">
          Hay {REGISTROS_SELLER[modulo] ?? "registros"} con marcas del WMS sin dar de alta (
          {sellers.join(", ")}). Quedaron en &apos;Sin seller&apos;. Dalas de alta en{" "}
          <Link
            href="/admin/marcas"
            className="font-semibold underline underline-offset-2 hover:opacity-80"
          >
            Administración → Marcas
          </Link>
          .
        </Aviso>
      )}
    </div>
  );
}
