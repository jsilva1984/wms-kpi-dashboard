"use client";

import { useEffect, useId, useRef } from "react";
import { AlertTriangle, CheckCircle2, Info, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/* ---------------- Clases compartidas ---------------- */

export const INPUT_CLASS =
  "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground/70 transition-colors duration-150 ease-out focus-visible:border-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-60";

export const BOTON_PRIMARIO =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-blue-500 px-3.5 text-sm font-semibold text-white shadow-sm shadow-blue-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-60";

export const BOTON_SECUNDARIO =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-border bg-card px-3.5 text-sm font-semibold text-foreground transition-colors duration-150 ease-out hover:border-blue-500/40 hover:bg-blue-500/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60";

export const BOTON_PELIGRO =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-rose-500 px-3.5 text-sm font-semibold text-white shadow-sm shadow-rose-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-60";

export const NUM_CLASS = "font-mono tabular-nums tracking-tight";

/* ---------------- Avisos ---------------- */

type TonoAviso = "rose" | "amber" | "emerald" | "violet" | "blue";

const AVISO_TONOS: Record<TonoAviso, { caja: string; icono: LucideIcon }> = {
  rose: {
    caja: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    icono: AlertTriangle,
  },
  amber: {
    caja: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
    icono: AlertTriangle,
  },
  emerald: {
    caja: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    icono: CheckCircle2,
  },
  violet: {
    caja: "border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300",
    icono: Info,
  },
  blue: {
    caja: "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
    icono: Info,
  },
};

export function Aviso({
  tono,
  children,
  role,
  id,
  onCerrar,
  className,
}: {
  tono: TonoAviso;
  children: React.ReactNode;
  role?: "alert" | "status";
  id?: string;
  onCerrar?: () => void;
  className?: string;
}) {
  const { caja, icono: Icono } = AVISO_TONOS[tono];
  return (
    <div
      id={id}
      role={role}
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium",
        caja,
        className
      )}
    >
      <Icono aria-hidden className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
      <div className="min-w-0 flex-1">{children}</div>
      {onCerrar && (
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar aviso"
          className="-my-0.5 rounded-md p-0.5 opacity-70 transition-opacity duration-150 ease-out hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
      )}
    </div>
  );
}

/* ---------------- Diálogo nativo ---------------- */

/**
 * `<dialog>` nativo con `showModal()`: el navegador atrapa el foco (el resto
 * queda inert) y Escape dispara `close`. Sin backdrop-blur.
 */
export function Dialogo({
  abierto,
  onCerrar,
  titulo,
  descripcion,
  acento = "blue",
  ancho = "md",
  bloqueado = false,
  children,
}: {
  abierto: boolean;
  onCerrar: () => void;
  titulo: string;
  descripcion?: React.ReactNode;
  acento?: "blue" | "rose" | "amber" | "violet";
  /** Ancho máximo de la caja ("md" por defecto; "3xl" para vistas previas de tablas). */
  ancho?: "md" | "3xl";
  /** Mientras corre una escritura: no se cierra con Escape, backdrop ni la X. */
  bloqueado?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const tituloId = useId();
  const descId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);

  const borde = {
    blue: "border-t-blue-500",
    rose: "border-t-rose-500",
    amber: "border-t-amber-500",
    violet: "border-t-violet-500",
  }[acento];

  return (
    <dialog
      ref={ref}
      aria-labelledby={tituloId}
      aria-describedby={descripcion ? descId : undefined}
      onCancel={(e) => {
        if (bloqueado) e.preventDefault();
      }}
      onClose={() => {
        // Si el navegador lo cerró igual (Escape repetido) mientras está bloqueado, se vuelve a abrir.
        if (bloqueado && abierto) {
          ref.current?.showModal();
          return;
        }
        onCerrar();
      }}
      onClick={(e) => {
        // Click en el backdrop (fuera de la caja) cierra.
        if (e.target === e.currentTarget && !bloqueado) onCerrar();
      }}
      className={cn(
        "m-auto w-[calc(100%-2rem)] rounded-2xl border border-border/70 border-t-2 bg-card p-0 text-card-foreground shadow-xl backdrop:bg-background/80",
        ancho === "3xl" ? "max-w-3xl" : "max-w-md",
        borde
      )}
    >
      {abierto && (
        <div className="flex flex-col gap-4 p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id={tituloId} className="text-lg font-semibold tracking-tight text-foreground">
                {titulo}
              </h2>
              {descripcion && (
                <p id={descId} className="mt-1 text-sm text-muted-foreground">
                  {descripcion}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onCerrar}
              disabled={bloqueado}
              aria-label="Cerrar"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 ease-out hover:bg-rose-500/10 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 dark:hover:text-rose-400"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** Diálogo de confirmación para acciones destructivas. */
export function Confirmacion({
  abierto,
  titulo,
  mensaje,
  textoConfirmar,
  pendiente,
  onConfirmar,
  onCancelar,
}: {
  abierto: boolean;
  titulo: string;
  mensaje: React.ReactNode;
  textoConfirmar: string;
  pendiente?: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
}) {
  return (
    <Dialogo abierto={abierto} onCerrar={onCancelar} titulo={titulo} acento="rose">
      <div className="text-sm text-muted-foreground">{mensaje}</div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancelar} className={BOTON_SECUNDARIO} autoFocus>
          Cancelar
        </button>
        <button
          type="button"
          onClick={onConfirmar}
          disabled={pendiente}
          aria-busy={pendiente}
          className={BOTON_PELIGRO}
        >
          {textoConfirmar}
        </button>
      </div>
    </Dialogo>
  );
}

/* ---------------- Switch ---------------- */

const SWITCH_TONOS = {
  violet: "bg-violet-500",
  emerald: "bg-emerald-500",
} as const;

export function Switch({
  activo,
  onCambiar,
  etiqueta,
  disabled,
  title,
  tono = "emerald",
}: {
  activo: boolean;
  onCambiar: (valor: boolean) => void;
  /** Nombre accesible. */
  etiqueta: string;
  disabled?: boolean;
  title?: string;
  tono?: keyof typeof SWITCH_TONOS;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      aria-label={etiqueta}
      title={title}
      disabled={disabled}
      onClick={() => onCambiar(!activo)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-transparent transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-not-allowed disabled:opacity-50",
        activo ? SWITCH_TONOS[tono] : "bg-muted-foreground/30"
      )}
    >
      <span
        aria-hidden
        className={cn(
          "inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ease-out",
          activo ? "translate-x-5" : "translate-x-0.5"
        )}
      />
    </button>
  );
}

/* ---------------- Checkbox tri-estado ---------------- */

export type EstadoTri = "todos" | "algunos" | "ninguno";

export function CheckboxTri({
  estado,
  onCambiar,
  etiqueta,
  className,
  disabled,
}: {
  estado: EstadoTri;
  /** Recibe el nuevo valor para todo el conjunto (marcar o desmarcar). */
  onCambiar: (valor: boolean) => void;
  etiqueta: string;
  className?: string;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = estado === "algunos";
  }, [estado]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={etiqueta}
      title={etiqueta}
      checked={estado === "todos"}
      aria-checked={estado === "algunos" ? "mixed" : estado === "todos"}
      disabled={disabled}
      onChange={() => onCambiar(estado !== "todos")}
      className={cn("h-4 w-4 cursor-pointer rounded disabled:cursor-not-allowed", className)}
    />
  );
}

