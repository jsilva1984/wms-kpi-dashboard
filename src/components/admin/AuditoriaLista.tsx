"use client";

import { useMemo, useState } from "react";
import { ChevronDown, History, Loader2, RotateCw } from "lucide-react";
import { Aviso, BOTON_SECUNDARIO, INPUT_CLASS, NUM_CLASS } from "@/components/admin/primitivas";
import { TablaSkeleton } from "@/components/admin/AdminSkeletons";
import { useAuditoria } from "@/hooks/queries/useAdmin";
import { fmtEntero, fmtFechaHora } from "@/lib/format";
import { ETIQUETA_PERMISO } from "@/lib/permisos-etiquetas";
import { cn } from "@/lib/utils";
import type { AuditoriaEntrada } from "@/schemas/admin/admin";

type Entidad = AuditoriaEntrada["entidad"];
type Accion = AuditoriaEntrada["accion"];

const ACCION_ESTILO: Record<Accion, { texto: string; clase: string; punto: string }> = {
  otorgar: {
    texto: "Otorgar",
    clase: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    punto: "bg-emerald-500",
  },
  revocar: {
    texto: "Revocar",
    clase: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    punto: "bg-rose-500",
  },
  crear: {
    texto: "Crear",
    clase: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
    punto: "bg-blue-500",
  },
  actualizar: {
    texto: "Actualizar",
    clase: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    punto: "bg-amber-500",
  },
  eliminar: {
    texto: "Eliminar",
    clase: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    punto: "bg-rose-500",
  },
};

const ENTIDAD_TEXTO: Record<Entidad, string> = {
  permiso: "Permiso",
  perfil: "Perfil",
  marca: "Marca",
};

const FILTROS: ReadonlyArray<{ valor: Entidad | "todas"; texto: string }> = [
  { valor: "todas", texto: "Todas las entidades" },
  { valor: "permiso", texto: "Permisos" },
  { valor: "perfil", texto: "Perfiles" },
  { valor: "marca", texto: "Marcas" },
];

/* ---------------- Detalle legible ---------------- */

function fmtValor(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "sí" : "no";
  if (typeof v === "string" || typeof v === "number") return String(v);
  return JSON.stringify(v);
}

function esObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Convierte `detalle` en líneas "campo: antes → después". Soporta:
 *  - { antes: {...}, despues: {...} }  (diff de fila completa; muestra solo lo que cambió)
 *  - { campo: { antes, despues } } / { campo: { de, a } }
 *  - { campo: valor }
 */
function lineasDetalle(detalle: Record<string, unknown>): string[] {
  // Marcas (actualizar): { nombre: <actual>, cambios: { campo: { antes, despues } } }
  if (esObjeto(detalle.cambios)) return lineasDetalle(detalle.cambios);
  const antes = detalle.antes ?? detalle.old;
  const despues = detalle.despues ?? detalle["después"] ?? detalle.new;
  if (esObjeto(antes) || esObjeto(despues)) {
    const a = esObjeto(antes) ? antes : {};
    const d = esObjeto(despues) ? despues : {};
    const claves = [...new Set([...Object.keys(a), ...Object.keys(d)])];
    return claves
      .filter((k) => JSON.stringify(a[k]) !== JSON.stringify(d[k]))
      .map((k) =>
        esObjeto(antes) && esObjeto(despues)
          ? `${k}: ${fmtValor(a[k])} → ${fmtValor(d[k])}`
          : `${k}: ${fmtValor(esObjeto(despues) ? d[k] : a[k])}`
      );
  }
  return Object.entries(detalle).map(([k, v]) => {
    if (esObjeto(v)) {
      const de = v.antes ?? v.de;
      const a = v.despues ?? v.a;
      if (de !== undefined || a !== undefined) return `${k}: ${fmtValor(de)} → ${fmtValor(a)}`;
    }
    return `${k}: ${fmtValor(v)}`;
  });
}

/* ---------------- Componente ---------------- */

export function AuditoriaLista() {
  const auditoria = useAuditoria();
  const [filtro, setFiltro] = useState<Entidad | "todas">("todas");

  const entradas = useMemo(
    () => auditoria.data?.pages.flatMap((p) => p.entradas) ?? [],
    [auditoria.data]
  );
  const visibles = filtro === "todas" ? entradas : entradas.filter((e) => e.entidad === filtro);

  if (auditoria.isPending) {
    return <TablaSkeleton tono="violet" columnas={6} filas={8} etiqueta="Cargando auditoría" />;
  }

  // Si falla "cargar más", la query queda en error pero conserva `data`: no ocultar lo cargado.
  if (auditoria.isError && !auditoria.data) {
    return (
      <Aviso tono="rose" role="alert">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>No se pudo cargar la auditoría: {auditoria.error?.message}</span>
          <button
            type="button"
            onClick={() => void auditoria.refetch()}
            className={cn(BOTON_SECUNDARIO, "h-8")}
          >
            <RotateCw className="h-4 w-4" strokeWidth={1.75} />
            Reintentar
          </button>
        </div>
      </Aviso>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="filtro-entidad" className="text-xs font-medium text-muted-foreground">
            Entidad
          </label>
          <select
            id="filtro-entidad"
            value={filtro}
            onChange={(e) => {
              const v = FILTROS.find((f) => f.valor === e.target.value);
              if (v) setFiltro(v.valor);
            }}
            className={cn(INPUT_CLASS, "h-9 w-auto cursor-pointer border-violet-500/30 bg-violet-500/5 font-semibold")}
          >
            {FILTROS.map((f) => (
              <option key={f.valor} value={f.valor}>
                {f.texto}
              </option>
            ))}
          </select>
        </div>
        <p className="text-xs text-muted-foreground">
          <span className={cn(NUM_CLASS, "font-semibold text-foreground")}>
            {fmtEntero.format(visibles.length)}
          </span>{" "}
          de{" "}
          <span className={NUM_CLASS}>{fmtEntero.format(entradas.length)}</span> cargadas
        </p>
      </div>

      {auditoria.isFetchNextPageError && (
        <Aviso tono="rose" role="alert">
          No se pudieron cargar más entradas: {auditoria.error?.message}
        </Aviso>
      )}

      <section className="overflow-hidden rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card shadow-xs">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <History className="h-4 w-4 text-violet-600 dark:text-violet-400" strokeWidth={1.75} />
          <h2 className="text-sm font-semibold text-foreground">Línea de tiempo</h2>
        </div>

        {visibles.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
            <span className="rounded-xl bg-violet-500/10 p-3 text-violet-600 dark:text-violet-400">
              <History className="h-5 w-5" strokeWidth={1.75} />
            </span>
            <p className="text-sm font-medium text-foreground">
              {entradas.length === 0
                ? "Todavía no hay movimientos registrados."
                : "No hay movimientos de esta entidad entre los cargados."}
            </p>
            {entradas.length > 0 && auditoria.hasNextPage && (
              <p className="text-xs text-muted-foreground">Probá con “Cargar más”.</p>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <th scope="col" className="px-4 py-2.5">Fecha y hora</th>
                  <th scope="col" className="px-4 py-2.5">Actor</th>
                  <th scope="col" className="px-4 py-2.5">Acción</th>
                  <th scope="col" className="px-4 py-2.5">Entidad</th>
                  <th scope="col" className="px-4 py-2.5">Usuario afectado</th>
                  <th scope="col" className="px-4 py-2.5">Marca</th>
                  <th scope="col" className="px-4 py-2.5">Permiso</th>
                  <th scope="col" className="px-4 py-2.5">Detalle</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((e) => {
                  const accion = ACCION_ESTILO[e.accion];
                  const lineas = e.entidad === "permiso" ? [] : lineasDetalle(e.detalle);
                  return (
                    <tr
                      key={e.id}
                      className="border-b border-border/60 align-top transition-colors duration-150 ease-out last:border-b-0 hover:bg-violet-500/5"
                    >
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <span className="flex items-center gap-2">
                          <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", accion.punto)} />
                          <time dateTime={e.creadoEn} className={cn(NUM_CLASS, "text-xs text-foreground")}>
                            {fmtFechaHora.format(new Date(e.creadoEn))}
                          </time>
                        </span>
                      </td>
                      <td className="max-w-[200px] px-4 py-2.5">
                        <span className="block truncate text-xs text-foreground" title={e.actorEmail ?? undefined}>
                          {e.actorEmail ?? <span className="italic text-muted-foreground">Sistema</span>}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={cn(
                            "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold",
                            accion.clase
                          )}
                        >
                          {accion.texto}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-xs font-medium text-foreground">
                        {ENTIDAD_TEXTO[e.entidad]}
                      </td>
                      <td className="max-w-[200px] px-4 py-2.5">
                        <span className="block truncate text-xs text-foreground" title={e.usuarioEmail ?? undefined}>
                          {e.usuarioEmail ?? <span className="text-muted-foreground">—</span>}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-foreground">
                        {e.marcaNombre ?? <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-foreground">
                        {e.permiso ? (
                          <span title={e.permiso}>{ETIQUETA_PERMISO[e.permiso]}</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="max-w-[280px] px-4 py-2.5">
                        {lineas.length === 0 ? (
                          <span className="text-xs text-muted-foreground">—</span>
                        ) : (
                          <ul className="flex flex-col gap-0.5">
                            {lineas.map((l, i) => (
                              <li key={i} className="break-words font-mono text-[11px] text-muted-foreground">
                                {l}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {auditoria.hasNextPage && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => void auditoria.fetchNextPage()}
            disabled={auditoria.isFetchingNextPage}
            aria-busy={auditoria.isFetchingNextPage}
            className={cn(
              BOTON_SECUNDARIO,
              "border-violet-500/30 text-violet-700 hover:border-violet-500/50 hover:bg-violet-500/10 dark:text-violet-300"
            )}
          >
            {auditoria.isFetchingNextPage ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <ChevronDown className="h-4 w-4" strokeWidth={1.75} />
            )}
            Cargar más
          </button>
        </div>
      )}
    </div>
  );
}
