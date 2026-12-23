"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, ClipboardCheck, Clock, Loader2 } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, Dialogo, INPUT_CLASS } from "@/components/admin/primitivas";
import { diaHoraCorta } from "@/components/predespacho/comunes";
import { SelectorReparto, TextoCreados } from "@/components/predespacho/OpcionesPlan";
import { useCrearPlan } from "@/hooks/queries/usePredespacho";
import { fmtEntero, fmtFechaHora } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CajaPendiente } from "@/schemas/despacho/despacho";
import {
  CrearPlanBodySchema,
  MAX_DESPACHO,
  MAX_POR_PLAN,
  PAGINA_PREDESPACHO,
} from "@/schemas/predespacho/predespacho";

const NUM = "font-mono tabular-nums tracking-tight";
const MAX_NOMBRE = 100;
const entero = (n: number): string => fmtEntero.format(n);
const contenedorValido = (c: string) => CrearPlanBodySchema.shape.contenedores.element.safeParse(c).success;

/**
 * Nombre por defecto a partir de los filtros activos: "Propios · Curva R · CHEEKY · 16/12 10:30".
 * Si no entra en 100 caracteres se recorta la parte de filtros (la fecha queda siempre).
 */
function nombrePorDefecto(filtros: readonly string[]): string {
  const sufijo = ` · ${diaHoraCorta()}`;
  const base = ["Propios", ...filtros].join(" · ");
  const lugar = MAX_NOMBRE - sufijo.length;
  const recortado = base.length > lugar ? `${base.slice(0, lugar - 1).trimEnd()}…` : base;
  return `${recortado}${sufijo}`;
}

type Totales = { contenedores: string[]; invalidos: number; locales: number; unidades: number };

function totalesDe(filas: readonly CajaPendiente[]): Totales {
  const numeros = new Set<string>();
  const locales = new Set<string>();
  let unidades = 0;
  for (const f of filas) {
    numeros.add(f.numero.trim().toUpperCase());
    locales.add(f.codigoCliente);
    unidades += f.unidades;
  }
  const todos = [...numeros];
  const contenedores = todos.filter(contenedorValido);
  return { contenedores, invalidos: todos.length - contenedores.length, locales: locales.size, unidades };
}

/* ---------------- Barra (arriba de la tabla de Propios) ---------------- */

/**
 * "Filtro actual → N contenedores de M locales · U u." + botón "Armar plan de predespacho".
 * Solo se muestra con filtros activos (no se arma un plan con la lista entera).
 */
export function BarraArmarPlan({
  filas,
  filtros,
  actualizadoEn,
}: {
  /** Filas que quedan con los filtros actuales. */
  filas: readonly CajaPendiente[];
  /** Descripción corta de cada filtro activo ("Curva R", "CHEEKY"…), para el nombre del plan. */
  filtros: readonly string[];
  /** Foto del WMS (ISO) de Pendiente de Despacho. */
  actualizadoEn: string | null;
}) {
  const totales = useMemo(() => totalesDe(filas), [filas]);
  /** Lo que se veía al abrir el diálogo: si la lista se refresca sola, el plan no cambia por debajo. */
  const [abierto, setAbierto] = useState<Omit<React.ComponentProps<typeof DialogoArmarPlan>, "onCerrar"> | null>(null);
  const n = totales.contenedores.length;
  const demasiados = n > MAX_DESPACHO;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-500/30 border-l-4 border-l-blue-500 bg-blue-500/[0.06] px-4 py-3">
      <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
        <span className="font-semibold text-blue-700 dark:text-blue-300">Filtro actual</span>
        <ArrowRight aria-hidden className="h-4 w-4 text-blue-500" strokeWidth={1.75} />
        <span className={cn(NUM, "font-semibold text-foreground")}>{entero(n)}</span>
        {n === 1 ? "contenedor" : "contenedores"} de
        <span className={cn(NUM, "font-semibold text-foreground")}>{entero(totales.locales)}</span>
        {totales.locales === 1 ? "local" : "locales"}
        <span aria-hidden>·</span>
        <span className={cn(NUM, "font-semibold text-blue-600 dark:text-blue-400")}>{entero(totales.unidades)}</span>
        u.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {demasiados && (
          <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
            Máximo <span className={NUM}>{entero(MAX_DESPACHO)}</span> contenedores: filtrá más
          </span>
        )}
        <button
          type="button"
          onClick={() => setAbierto({ totales, filtros, actualizadoEn })}
          disabled={demasiados || n === 0}
          className={BOTON_PRIMARIO}
        >
          <ClipboardCheck aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          Armar plan de predespacho
        </button>
      </div>
      {abierto && (
        <DialogoArmarPlan {...abierto} onCerrar={() => setAbierto(null)} />
      )}
    </div>
  );
}

/* ---------------- Diálogo ---------------- */

/** Se monta al abrir: el nombre por defecto se arma con la hora de ese momento. */
function DialogoArmarPlan({
  totales,
  filtros,
  actualizadoEn,
  onCerrar,
}: {
  totales: Totales;
  filtros: readonly string[];
  actualizadoEn: string | null;
  onCerrar: () => void;
}) {
  const [nombre, setNombre] = useState(() => nombrePorDefecto(filtros));
  const [porLocal, setPorLocal] = useState(false);
  const crear = useCrearPlan("despacho");
  const idNombre = useId();
  const n = totales.contenedores.length;
  const ocupado = crear.isPending;
  const puedeCrear = !ocupado && !crear.isSuccess && n > 0 && n <= MAX_DESPACHO && nombre.trim() !== "";

  const onCrear = () => {
    if (!puedeCrear) return;
    crear.mutate({ nombre: nombre.trim(), contenedores: totales.contenedores, porLocal });
  };

  // Escape cierra el <dialog> nativo igual: si se cierra mientras crea, la mutación termina sola
  // y actualiza la caché de Predespacho.
  const cerrar = onCerrar;

  return (
    <Dialogo
      abierto
      onCerrar={cerrar}
      titulo="Armar plan de predespacho"
      descripcion="Con los contenedores del filtro actual. Cada uno se despacha al local que ya tiene en el WMS."
      acento="blue"
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <label
            htmlFor={idNombre}
            className="text-xs font-semibold tracking-wide text-muted-foreground uppercase"
          >
            Nombre del plan
          </label>
          <input
            id={idNombre}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            maxLength={MAX_NOMBRE}
            disabled={ocupado || crear.isSuccess}
            className={INPUT_CLASS}
          />
        </div>

        <dl className="grid grid-cols-3 gap-2">
          <Total etiqueta="Contenedores" valor={n} clase="text-foreground" borde="border-t-violet-500" />
          <Total etiqueta="Locales" valor={totales.locales} clase="text-foreground" borde="border-t-emerald-500" />
          <Total
            etiqueta="Unidades"
            valor={totales.unidades}
            clase="text-blue-600 dark:text-blue-400"
            borde="border-t-blue-500"
          />
        </dl>

        <SelectorReparto porLocal={porLocal} onCambiar={setPorLocal} deshabilitado={ocupado || crear.isSuccess} />
        {n > MAX_POR_PLAN && (
          <p className="-mt-2 text-xs text-muted-foreground">
            Más de <span className={NUM}>{entero(MAX_POR_PLAN)}</span> contenedores: el servidor los divide en planes de
            hasta <span className={NUM}>{entero(MAX_POR_PLAN)}</span>.
          </p>
        )}

        <p className="flex items-start gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          <Clock aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          <span>
            Lista de la última actualización (
            <span className={cn(NUM, "font-semibold")}>
              {actualizadoEn ? fmtFechaHora.format(new Date(actualizadoEn)) : "—"}
            </span>
            ). Al crear, cada contenedor se revalida en el WMS: los que ya tienen remito o no están en Pre despacho
            quedan afuera.
            {totales.invalidos > 0 && (
              <>
                {" "}
                <span className={cn(NUM, "font-semibold")}>{entero(totales.invalidos)}</span> no tienen formato de
                contenedor y no se envían.
              </>
            )}
          </span>
        </p>

        {crear.error && (
          <Aviso tono="rose" role="alert" onCerrar={() => crear.reset()}>
            {crear.error.message}
          </Aviso>
        )}
        {crear.data && (
          <Aviso tono={crear.data.excluidos.length > 0 ? "amber" : "emerald"} role="status">
            <p>
              <TextoCreados respuesta={crear.data} />
            </p>
            <Link
              href={PAGINA_PREDESPACHO.despacho}
              className="mt-1 inline-flex items-center gap-1 font-semibold underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Ir a Predespacho
              <ArrowRight aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Link>
          </Aviso>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={cerrar} disabled={ocupado} className={BOTON_SECUNDARIO}>
            {crear.isSuccess ? "Cerrar" : "Cancelar"}
          </button>
          {!crear.isSuccess && (
            <button
              type="button"
              onClick={onCrear}
              disabled={!puedeCrear}
              aria-busy={ocupado}
              className={BOTON_PRIMARIO}
            >
              {ocupado ? (
                <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
              ) : (
                <ClipboardCheck aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              )}
              {ocupado ? "Creando y validando en el WMS…" : "Crear plan"}
            </button>
          )}
        </div>
      </div>
    </Dialogo>
  );
}

function Total({
  etiqueta,
  valor,
  clase,
  borde,
}: {
  etiqueta: string;
  valor: number;
  clase: string;
  borde: string;
}) {
  return (
    <div className={cn("rounded-lg border border-border/70 border-t-2 bg-muted/30 px-3 py-2", borde)}>
      <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{etiqueta}</dt>
      <dd className={cn(NUM, "text-lg font-semibold", clase)}>{entero(valor)}</dd>
    </div>
  );
}
