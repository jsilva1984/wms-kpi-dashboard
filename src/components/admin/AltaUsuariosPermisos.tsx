"use client";

import Link from "next/link";
import { RotateCw, Wand2 } from "lucide-react";
import { colorDeMarca } from "@/components/auth/marca-color";
import { Aviso, BOTON_SECUNDARIO, NUM_CLASS } from "@/components/admin/primitivas";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MarcaAdmin, PlantillaPermisos } from "@/schemas/admin/admin";

const BOTON_TEXTO =
  "rounded-sm font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60";

/** Lo que hace falta de una consulta para mostrarla, su carga o su error. */
export interface Carga<T> {
  /** undefined = todavía no llegó. */
  datos: readonly T[] | undefined;
  error: string | null;
  reintentar: () => void;
}

function ErrorCarga({ que, error, onReintentar }: { que: string; error: string; onReintentar: () => void }) {
  return (
    <Aviso tono="rose" role="alert">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>
          No se pudieron cargar las {que}: {error}
        </span>
        <button type="button" onClick={onReintentar} className={cn(BOTON_SECUNDARIO, "h-8")}>
          <RotateCw aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          Reintentar
        </button>
      </div>
    </Aviso>
  );
}

function Cargando({ que }: { que: string }) {
  return (
    <div role="status" className="flex flex-wrap gap-2">
      <span className="sr-only">Cargando {que}</span>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} aria-hidden className="h-7 w-28 animate-pulse rounded-full bg-violet-500/15" />
      ))}
    </div>
  );
}

export interface AltaUsuariosPermisosProps {
  plantillas: Carga<PlantillaPermisos>;
  /** Solo las activas, ya ordenadas. */
  marcas: Carga<MarcaAdmin>;
  plantillaIds: ReadonlySet<string>;
  marcaIds: ReadonlySet<string>;
  onPlantillas: (ids: Set<string>) => void;
  onMarcas: (ids: Set<string>) => void;
  faltanMarcas: boolean;
  disabled: boolean;
}

function alternar(ids: ReadonlySet<string>, id: string): Set<string> {
  const sig = new Set(ids);
  if (!sig.delete(id)) sig.add(id);
  return sig;
}

/** Paso 2: plantillas y marcas para los usuarios marcados. */
export function AltaUsuariosPermisos({
  plantillas,
  marcas,
  plantillaIds,
  marcaIds,
  onPlantillas,
  onMarcas,
  faltanMarcas,
  disabled,
}: AltaUsuariosPermisosProps) {
  const listaPlantillas = plantillas.datos ?? [];
  const listaMarcas = marcas.datos ?? [];
  const nPlantillas = listaPlantillas.filter((p) => plantillaIds.has(p.id)).length;
  const nMarcas = listaMarcas.filter((m) => marcaIds.has(m.id)).length;

  return (
    <section
      aria-labelledby="alta-permisos-titulo"
      className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-5 shadow-xs"
    >
      <div className="flex flex-col gap-1">
        <h2 id="alta-permisos-titulo" className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
          <Wand2 aria-hidden className="h-4 w-4 text-violet-600 dark:text-violet-400" strokeWidth={1.75} />
          <span>
            <span className={NUM_CLASS}>2</span>. Permisos para los marcados{" "}
            <span className="font-normal text-muted-foreground">(opcional)</span>
          </span>
        </h2>
        <p className="text-xs text-muted-foreground">
          Se aplican solo a los usuarios marcados arriba. Si hay gente de otro puesto, creá primero un grupo y
          después marcá el siguiente con otras plantillas.
        </p>
      </div>

      <fieldset disabled={disabled} className="flex min-w-0 flex-col">
        <legend className="mb-2 text-sm font-medium text-foreground">
          Plantillas{" "}
          <span className={cn(NUM_CLASS, "font-semibold text-violet-600 dark:text-violet-400")}>
            ({fmtEntero.format(nPlantillas)})
          </span>
        </legend>
        {plantillas.datos ? (
          listaPlantillas.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Todavía no hay plantillas.{" "}
              <Link href="/admin/plantillas" className="font-semibold text-blue-700 hover:underline dark:text-blue-300">
                Crear una
              </Link>
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {listaPlantillas.map((p) => {
                const elegida = plantillaIds.has(p.id);
                return (
                  <label
                    key={p.id}
                    className={cn(
                      "flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 transition-colors duration-150 ease-out has-focus-visible:ring-2 has-focus-visible:ring-ring",
                      elegida
                        ? "border-violet-500/60 bg-violet-500/10"
                        : "border-border hover:border-violet-500/40 hover:bg-violet-500/5"
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={elegida}
                      onChange={() => onPlantillas(alternar(plantillaIds, p.id))}
                      className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-violet-500 disabled:cursor-not-allowed"
                    />
                    <span className="min-w-0 text-sm">
                      <span className="font-semibold text-foreground">{p.nombre}</span>{" "}
                      <span className="text-xs text-muted-foreground">
                        <span className={NUM_CLASS}>{fmtEntero.format(p.permisos.length)}</span>{" "}
                        {p.permisos.length === 1 ? "permiso" : "permisos"}
                      </span>
                      {p.descripcion && (
                        <span className="block text-xs text-muted-foreground">{p.descripcion}</span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          )
        ) : plantillas.error ? (
          <ErrorCarga que="plantillas" error={plantillas.error} onReintentar={plantillas.reintentar} />
        ) : (
          <Cargando que="plantillas" />
        )}
      </fieldset>

      <fieldset disabled={disabled} className="flex min-w-0 flex-col">
        <legend className="mb-2 flex w-full items-center justify-between gap-2 text-sm font-medium text-foreground">
          <span>
            Marcas{" "}
            <span className={cn(NUM_CLASS, "font-semibold text-violet-600 dark:text-violet-400")}>
              ({fmtEntero.format(nMarcas)})
            </span>
          </span>
          <span className="flex gap-3 text-xs">
            <button
              type="button"
              onClick={() =>
                onMarcas(new Set(listaMarcas.filter((m) => m.tipo !== "sin_seller").map((m) => m.id)))
              }
              title="No incluye Sin seller"
              className={cn(BOTON_TEXTO, "text-blue-700 dark:text-blue-300")}
            >
              Todas
            </button>
            <button
              type="button"
              onClick={() => onMarcas(new Set())}
              className={cn(BOTON_TEXTO, "text-muted-foreground")}
            >
              Ninguna
            </button>
          </span>
        </legend>
        {marcas.datos ? (
          <div className="flex flex-wrap gap-2">
            {listaMarcas.length === 0 && <p className="text-sm text-muted-foreground">No hay marcas activas.</p>}
            {listaMarcas.map((m) => {
              const color = colorDeMarca(m);
              const elegida = marcaIds.has(m.id);
              return (
                <label
                  key={m.id}
                  className={cn(
                    "relative inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold text-foreground transition-colors duration-150 ease-out has-focus-visible:ring-2 has-focus-visible:ring-ring",
                    m.tipo !== "seller" && "opacity-75"
                  )}
                  style={{
                    borderColor: elegida ? color : `${color}55`,
                    backgroundColor: elegida ? `${color}26` : "transparent",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={elegida}
                    onChange={() => onMarcas(alternar(marcaIds, m.id))}
                    className="sr-only"
                  />
                  <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
                  {m.nombre}
                </label>
              );
            })}
          </div>
        ) : marcas.error ? (
          <ErrorCarga que="marcas" error={marcas.error} onReintentar={marcas.reintentar} />
        ) : (
          <Cargando que="marcas" />
        )}
      </fieldset>

      {faltanMarcas ? (
        <Aviso tono="amber" role="status">
          Elegí en qué marcas van los permisos.
        </Aviso>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {nPlantillas === 0
            ? "Se crean sin permisos; se los das después."
            : "Cada usuario recibe los permisos de todas las plantillas elegidas, en todas las marcas elegidas."}
        </p>
      )}
    </section>
  );
}
