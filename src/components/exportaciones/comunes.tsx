"use client";

import { useId, type ChangeEvent } from "react";
import Link from "next/link";
import { Building2, FileSpreadsheet, Loader2, Pencil, type LucideIcon } from "lucide-react";
import { Aviso } from "@/components/admin/primitivas";
import { useSesion } from "@/hooks/queries/useSesion";
import { puede } from "@/lib/auth/permisos";
import { fmtEntero } from "@/lib/format";
import type { AlertaPl, ResultadoPl } from "@/lib/exportaciones/pl";
import { totalesVacios } from "@/lib/exportaciones/pl";
import { cn } from "@/lib/utils";
import {
  CAMPOS_CLIENTE,
  limpiarCampo,
  PAISES_EXPORTACION,
  type ClienteExportacion,
  type PaisExportacion,
} from "@/schemas/exportaciones/exportaciones";

/* ---------------- Clases compartidas (literales para Tailwind v4) ---------------- */

export const NUM = "font-mono tabular-nums tracking-tight";

/** Conteos (cajas, bultos, renglones): entero con separador de miles. `formatoCantidad` del PL lleva 3 decimales. */
export const entero = (n: number): string => fmtEntero.format(n);

export const ETIQUETA = "text-xs font-semibold tracking-wide text-muted-foreground uppercase";

/** Tarjeta del módulo: tema indigo (como "exportaciones" en MatrizPermisos / ModuloEnConstruccion). */
export const TARJETA = "flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 bg-card p-5 shadow-xs";

export const BOTON_INDIGO =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm shadow-indigo-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-50";

export const BOTON_EMERALD_SUAVE =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 text-sm font-semibold text-emerald-700 transition-colors duration-150 ease-out hover:bg-emerald-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:pointer-events-none disabled:opacity-60 dark:text-emerald-300";

export const PILL_OBLIGATORIO =
  "ml-1.5 inline-flex items-center rounded-md border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-normal text-rose-700 normal-case dark:text-rose-300";

export const nombrePais = (pais: PaisExportacion): string =>
  PAISES_EXPORTACION.find((p) => p.pais === pais)?.nombre ?? pais;

/** Campos del cliente que faltan cargar (con su nombre legible: "el ID fiscal"). */
export function camposFaltantes(c: ClienteExportacion | null | undefined): string[] {
  if (!c) return CAMPOS_CLIENTE.map((x) => x.nombre);
  return CAMPOS_CLIENTE.filter(({ campo }) => limpiarCampo(c[campo]) === "").map((x) => x.nombre);
}

/** "a, b y c". */
export function listaHumana(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
}

/** Un archivo que no se pudo leer queda como alerta de error (igual que en el Panel), no como excepción. */
export function resultadoIlegible(err: unknown): ResultadoPl {
  return {
    cajas: [],
    alertas: [
      {
        nivel: "error",
        mensaje:
          err instanceof Error ? `No se pudo leer el archivo: ${err.message}` : "No se pudo leer el archivo.",
      },
    ],
    totales: totalesVacios,
    renglonesDetalle: 0,
  };
}

/* ---------------- Encabezado de paso ---------------- */

export function EncabezadoPaso({
  numero,
  icono: Icono,
  titulo,
  descripcion,
  tono = "indigo",
}: {
  numero?: string;
  icono?: LucideIcon;
  titulo: string;
  descripcion?: React.ReactNode;
  tono?: "indigo" | "emerald" | "rose" | "amber" | "violet";
}) {
  const caja = {
    indigo: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400",
    emerald: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    rose: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
    amber: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
    violet: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  }[tono];
  return (
    <div className="flex items-start gap-3">
      <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", caja)}>
        {Icono ? (
          <Icono aria-hidden className="h-4.5 w-4.5" strokeWidth={1.75} />
        ) : (
          <span className={cn(NUM, "text-sm font-bold")}>{numero}</span>
        )}
      </div>
      <div className="min-w-0">
        <h2 className="text-base font-semibold tracking-tight text-foreground">{titulo}</h2>
        {descripcion && <p className="mt-0.5 text-sm text-muted-foreground">{descripcion}</p>}
      </div>
    </div>
  );
}

/* ---------------- Selector de país (segmented) ---------------- */

export function SelectorPais({
  valor,
  onCambiar,
  deshabilitado,
}: {
  valor: PaisExportacion;
  onCambiar: (p: PaisExportacion) => void;
  deshabilitado?: boolean;
}) {
  return (
    <Segmentado
      etiqueta="País de destino"
      opciones={PAISES_EXPORTACION.map((p) => ({ valor: p.pais, texto: p.nombre }))}
      valor={valor}
      onCambiar={onCambiar}
      deshabilitado={deshabilitado}
    />
  );
}

export function Segmentado<T extends string>({
  etiqueta,
  opciones,
  valor,
  onCambiar,
  deshabilitado,
}: {
  etiqueta: string;
  opciones: readonly { valor: T; texto: string }[];
  valor: T | null;
  onCambiar: (v: T) => void;
  deshabilitado?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={etiqueta}
      className="inline-flex w-fit gap-1 rounded-lg border border-border/70 bg-muted/40 p-1"
    >
      {opciones.map((o) => {
        const activo = valor === o.valor;
        return (
          <button
            key={o.valor}
            type="button"
            aria-pressed={activo}
            disabled={deshabilitado}
            onClick={() => onCambiar(o.valor)}
            className={cn(
              "h-8 rounded-md px-4 text-sm font-semibold transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60",
              activo
                ? "bg-indigo-600 text-white shadow-sm shadow-indigo-500/30"
                : "text-muted-foreground hover:bg-indigo-500/10 hover:text-foreground"
            )}
          >
            {o.texto}
          </button>
        );
      })}
    </div>
  );
}

/* ---------------- Subir Excel ---------------- */

export function SubirExcel({
  archivo,
  leyendo,
  detalle,
  onArchivo,
}: {
  archivo: string | null;
  leyendo: boolean;
  /** Segunda línea: resumen de lo leído o ayuda. */
  detalle: React.ReactNode;
  onArchivo: (f: File) => void;
}) {
  const id = useId();
  const cambiar = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) onArchivo(f);
  };
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed border-indigo-500/30 bg-indigo-500/5 p-3 transition-colors duration-150 ease-out hover:border-indigo-500/60 hover:bg-indigo-500/10 has-focus-visible:ring-2 has-focus-visible:ring-indigo-500"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
        {leyendo ? (
          <Loader2 aria-hidden className="h-5 w-5 animate-spin" strokeWidth={1.75} />
        ) : (
          <FileSpreadsheet aria-hidden className="h-5 w-5" strokeWidth={1.75} />
        )}
      </span>
      <span className="min-w-0 text-sm">
        <span className="block truncate font-semibold text-foreground">
          {leyendo ? "Leyendo…" : (archivo ?? "Elegí el Excel con las hojas Resumen y Detalle")}
        </span>
        <span className="block text-xs text-muted-foreground">{detalle}</span>
      </span>
      <input
        id={id}
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="sr-only"
        onChange={cambiar}
        disabled={leyendo}
      />
    </label>
  );
}

/* ---------------- Alertas del PL ---------------- */

export function ListaAlertas({ alertas }: { alertas: readonly AlertaPl[] }) {
  if (alertas.length === 0) return null;
  // Errores primero, después avisos.
  const ordenadas = [...alertas].sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "error" ? -1 : 1));
  return (
    <ul className="flex flex-col gap-2">
      {ordenadas.map((a, i) => (
        <li key={`${a.nivel}-${i}`}>
          <Aviso tono={a.nivel === "error" ? "rose" : "amber"} role={a.nivel === "error" ? "alert" : undefined}>
            <span>{a.mensaje}</span>
            {a.detalle && <span className="mt-0.5 block text-xs font-normal opacity-80">{a.detalle}</span>}
          </Aviso>
        </li>
      ))}
    </ul>
  );
}

/* ---------------- Bloque del cliente del país ---------------- */

/**
 * Muestra el destinatario/importador del país. Si le faltan datos, aviso ámbar con lo que falta y link a
 * Clientes (si el usuario tiene `exportaciones.clientes`).
 */
export function BloqueCliente({
  pais,
  cliente,
  cargando,
  error,
}: {
  pais: PaisExportacion;
  cliente: ClienteExportacion | null;
  cargando: boolean;
  error: Error | null;
}) {
  const { data: sesion } = useSesion();
  const puedeEditar = !!sesion && puede(sesion, "exportaciones.clientes");

  if (cargando) {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-border/70 bg-muted/30 p-3" aria-busy="true">
        <div className="h-3 w-20 animate-pulse rounded bg-muted" />
        <div className="h-4 w-56 max-w-full animate-pulse rounded bg-muted" />
        <div className="h-3.5 w-44 max-w-full animate-pulse rounded bg-muted/70" />
      </div>
    );
  }
  if (error) {
    return (
      <Aviso tono="rose" role="alert">
        No se pudo cargar el cliente: {error.message}
      </Aviso>
    );
  }

  const faltan = camposFaltantes(cliente);
  if (faltan.length > 0) {
    return (
      <Aviso tono="amber" role="status">
        <span>
          El cliente de {nombrePais(pais)} está incompleto: falta {listaHumana(faltan)}.
        </span>
        <span className="mt-1 block text-xs font-normal">
          {puedeEditar ? (
            <Link
              href="/exportaciones/clientes"
              className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 hover:opacity-80"
            >
              <Pencil aria-hidden className="h-3 w-3" strokeWidth={1.75} />
              Completalo en Clientes
            </Link>
          ) : (
            "Pedile que lo complete a alguien con el permiso Exportaciones · Clientes."
          )}
        </span>
      </Aviso>
    );
  }

  // `faltan` vacío implica cliente no nulo.
  const c = cliente as ClienteExportacion;
  return (
    <div className="flex items-start gap-3 rounded-lg border border-indigo-500/30 bg-indigo-500/5 p-3 text-sm">
      <Building2 aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" strokeWidth={1.75} />
      <div className="min-w-0 flex-1">
        <div className={ETIQUETA}>Destinatario / importador</div>
        <div className="font-semibold text-foreground">
          <span className={cn(NUM, "text-indigo-700 dark:text-indigo-300")}>{c.codigo}</span> {c.razonSocial}
        </div>
        <div className="text-muted-foreground">
          ID fiscal: <span className={cn(NUM, "text-foreground")}>{c.idFiscal}</span>
        </div>
        <div className="text-muted-foreground">{c.direccion}</div>
        <div className="text-muted-foreground">
          {c.ciudad} · {c.paisNombre}
        </div>
      </div>
      {puedeEditar && (
        <Link
          href="/exportaciones/clientes"
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-indigo-700 transition-colors duration-150 ease-out hover:bg-indigo-500/10 dark:text-indigo-300"
        >
          <Pencil aria-hidden className="h-3 w-3" strokeWidth={1.75} />
          Editar
        </Link>
      )}
    </div>
  );
}
