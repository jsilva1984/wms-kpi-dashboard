"use client";

import { useMemo, useState } from "react";
import { Loader2, RotateCw, Save } from "lucide-react";
import { GRUPOS_PERMISOS, MODULO_ESTILO } from "@/components/admin/modulo-permisos";
import {
  Aviso,
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  CheckboxTri,
  Dialogo,
  INPUT_CLASS,
  NUM_CLASS,
} from "@/components/admin/primitivas";
import { colorDeMarca } from "@/components/auth/marca-color";
import { codigoDeError, useGuardarPlantilla, useMarcasAdmin } from "@/hooks/queries/useAdmin";
import { fmtEntero } from "@/lib/format";
import { ETIQUETA_MODULO, ETIQUETA_PERMISO_CORTA } from "@/lib/permisos-etiquetas";
import { cn } from "@/lib/utils";
import {
  GuardarPlantillaInputSchema,
  type MarcaAdmin,
  type PlantillaPermisos,
} from "@/schemas/admin/admin";
import { PERMISOS, type Permiso } from "@/schemas/auth/permisos";

const ORDEN_TIPO: Record<MarcaAdmin["tipo"], number> = { seller: 0, sin_marca: 1, sin_seller: 2 };

function conValores<T>(prev: ReadonlySet<T>, valores: readonly T[], incluir: boolean): Set<T> {
  const sig = new Set(prev);
  for (const v of valores) {
    if (incluir) sig.add(v);
    else sig.delete(v);
  }
  return sig;
}

export interface PlantillaFormDialogProps {
  abierto: boolean;
  onCerrar: () => void;
  /** null = crear una plantilla nueva. */
  plantilla: PlantillaPermisos | null;
  onGuardada: (nombre: string) => void;
}

/** Montar con `key` distinta por plantilla para reiniciar el formulario. */
export function PlantillaFormDialog({
  abierto,
  onCerrar,
  plantilla,
  onGuardada,
}: PlantillaFormDialogProps) {
  const marcas = useMarcasAdmin();
  const guardar = useGuardarPlantilla();
  const [nombre, setNombre] = useState(plantilla?.nombre ?? "");
  const [descripcion, setDescripcion] = useState(plantilla?.descripcion ?? "");
  const [permisos, setPermisos] = useState<Set<Permiso>>(() => new Set(plantilla?.permisos));
  const [marcaIds, setMarcaIds] = useState<Set<string>>(() => new Set(plantilla?.marcaIds));
  const [errorLocal, setErrorLocal] = useState<string | null>(null);

  const activas = useMemo(
    () =>
      (marcas.data ?? [])
        .filter((m) => m.activa)
        .sort(
          (a, b) => ORDEN_TIPO[a.tipo] - ORDEN_TIPO[b.tipo] || a.nombre.localeCompare(b.nombre, "es")
        ),
    [marcas.data]
  );
  const activasElegidas = activas.filter((m) => marcaIds.has(m.id)).length;
  const inactivasElegidas = marcas.data ? marcaIds.size - activasElegidas : 0;
  const ocupado = guardar.isPending;

  /** Reemplaza la elección entre las activas; las inactivas guardadas no se tocan. */
  function elegirActivas(elegidas: readonly MarcaAdmin[]) {
    setMarcaIds((prev) => {
      const sinActivas = conValores(prev, activas.map((m) => m.id), false);
      return conValores(sinActivas, elegidas.map((m) => m.id), true);
    });
  }

  function cerrar() {
    if (ocupado) return;
    onCerrar();
  }

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (ocupado) return;
    setErrorLocal(null);
    guardar.reset();

    const parsed = GuardarPlantillaInputSchema.safeParse({
      nombre,
      descripcion,
      permisos: PERMISOS.filter((p) => permisos.has(p)),
      marcaIds: [...marcaIds],
    });
    if (!parsed.success) {
      setErrorLocal(parsed.error.issues[0]?.message ?? "Revisá los datos.");
      return;
    }
    guardar.mutate(
      { id: plantilla?.id ?? null, ...parsed.data },
      { onSuccess: (p) => onGuardada(p.nombre) }
    );
  }

  const mensajeError = errorLocal ?? guardar.error?.message ?? null;
  const yaExiste = errorLocal === null && codigoDeError(guardar.error) === "YA_EXISTE";

  return (
    <Dialogo
      abierto={abierto}
      onCerrar={cerrar}
      titulo={plantilla ? `Editar ${plantilla.nombre}` : "Nueva plantilla"}
      descripcion={plantilla ? "Los usuarios que ya la recibieron no cambian." : undefined}
      acento="rose"
      ancho="3xl"
      bloqueado={ocupado}
    >
      <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="plantilla-nombre" className="text-sm font-medium text-foreground">
            Nombre
          </label>
          <input
            id="plantilla-nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            maxLength={60}
            required
            autoFocus
            disabled={ocupado}
            className={INPUT_CLASS}
          />
        </div>

        <div className="relative -mx-2 flex max-h-[calc(100dvh-25rem)] min-h-48 flex-col gap-5 overflow-y-auto overscroll-contain border-y border-border px-2 py-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="plantilla-descripcion" className="text-sm font-medium text-foreground">
              Descripción <span className="font-normal text-muted-foreground">(opcional)</span>
            </label>
            <input
              id="plantilla-descripcion"
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              maxLength={200}
              disabled={ocupado}
              className={INPUT_CLASS}
            />
          </div>

          <fieldset
            disabled={ocupado}
            aria-describedby="plantilla-marcas-ayuda"
            className="flex min-w-0 flex-col gap-2"
          >
            <legend className="mb-2 flex w-full items-center justify-between gap-2 text-sm font-medium text-foreground">
              <span>
                Marcas{" "}
                <span className={cn(NUM_CLASS, "font-semibold text-rose-600 dark:text-rose-400")}>
                  ({fmtEntero.format(activasElegidas)})
                </span>
              </span>
              <span className="flex gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => elegirActivas(activas.filter((m) => m.tipo !== "sin_seller"))}
                  className="rounded-sm font-semibold text-blue-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-blue-300"
                >
                  Todas
                </button>
                <button
                  type="button"
                  onClick={() => elegirActivas([])}
                  className="rounded-sm font-semibold text-muted-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Ninguna
                </button>
              </span>
            </legend>
            {marcas.isPending ? (
              <div role="status" className="flex flex-wrap gap-2">
                <span className="sr-only">Cargando marcas</span>
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} aria-hidden className="h-6.5 w-24 animate-pulse rounded-full bg-rose-500/15" />
                ))}
              </div>
            ) : marcas.isError ? (
              <Aviso tono="rose" role="alert">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span>No se pudieron cargar las marcas: {marcas.error.message}</span>
                  <button
                    type="button"
                    onClick={() => void marcas.refetch()}
                    className={cn(BOTON_SECUNDARIO, "h-8")}
                  >
                    <RotateCw className="h-4 w-4" strokeWidth={1.75} />
                    Reintentar
                  </button>
                </div>
              </Aviso>
            ) : (
              <div className="flex flex-wrap gap-2">
                {activas.map((m) => {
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
                        onChange={(e) => {
                          const incluir = e.target.checked;
                          setMarcaIds((prev) => conValores(prev, [m.id], incluir));
                        }}
                        className="sr-only"
                      />
                      <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
                      {m.nombre}
                    </label>
                  );
                })}
              </div>
            )}
            <p id="plantilla-marcas-ayuda" className="text-xs text-muted-foreground">
              Si no elegís ninguna, las marcas se eligen al aplicarla.
            </p>
            {inactivasElegidas > 0 && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                {inactivasElegidas === 1 ? "Se conserva " : "Se conservan "}
                <span className={NUM_CLASS}>{fmtEntero.format(inactivasElegidas)}</span>{" "}
                {inactivasElegidas === 1 ? "marca inactiva." : "marcas inactivas."}
              </p>
            )}
          </fieldset>

          <fieldset disabled={ocupado} className="flex min-w-0 flex-col gap-3">
            <legend className="mb-2 text-sm font-medium text-foreground">Permisos</legend>
            {GRUPOS_PERMISOS.map(({ modulo, permisos: delModulo }) => {
              const estilo = MODULO_ESTILO[modulo];
              const n = delModulo.filter((p) => permisos.has(p)).length;
              return (
                <div
                  key={modulo}
                  role="group"
                  aria-label={ETIQUETA_MODULO[modulo]}
                  className="overflow-hidden rounded-lg border border-border/70"
                >
                  <div className={cn("flex items-center gap-2.5 px-3 py-2", estilo.fondo)}>
                    <CheckboxTri
                      estado={n === 0 ? "ninguno" : n === delModulo.length ? "todos" : "algunos"}
                      onCambiar={(v) => setPermisos((prev) => conValores(prev, delModulo, v))}
                      etiqueta={`Todo ${ETIQUETA_MODULO[modulo]}`}
                      disabled={ocupado}
                      className={estilo.accent}
                    />
                    <span aria-hidden className={cn("h-4 w-1 rounded-full", estilo.barra)} />
                    <span className={cn("flex-1 text-xs font-bold uppercase tracking-wider", estilo.texto)}>
                      {ETIQUETA_MODULO[modulo]}
                    </span>
                    <span className={cn(NUM_CLASS, "text-xs font-semibold", estilo.texto)}>
                      {n}/{delModulo.length}
                    </span>
                  </div>
                  <div className="grid gap-x-3 p-1.5 sm:grid-cols-2">
                    {delModulo.map((p) => (
                      <label
                        key={p}
                        className="flex cursor-pointer items-start gap-2.5 rounded-md px-1.5 py-2 text-sm text-foreground transition-colors duration-150 ease-out hover:bg-rose-500/5 sm:py-1.5"
                      >
                        <input
                          type="checkbox"
                          checked={permisos.has(p)}
                          onChange={(e) => {
                            const incluir = e.target.checked;
                            setPermisos((prev) => conValores(prev, [p], incluir));
                          }}
                          className={cn(
                            "mt-0.5 h-4 w-4 shrink-0 cursor-pointer disabled:cursor-not-allowed",
                            estilo.accent
                          )}
                        />
                        <span className="min-w-0">{ETIQUETA_PERMISO_CORTA[p]}</span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </fieldset>
        </div>

        {mensajeError && (
          <Aviso tono={yaExiste ? "amber" : "rose"} role="alert">
            {mensajeError}
          </Aviso>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite" className="text-sm text-muted-foreground">
            <span className={cn(NUM_CLASS, "font-semibold text-rose-600 dark:text-rose-400")}>
              {fmtEntero.format(permisos.size)}
            </span>{" "}
            de <span className={NUM_CLASS}>{fmtEntero.format(PERMISOS.length)}</span> permisos
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={cerrar} disabled={ocupado} className={BOTON_SECUNDARIO}>
              Cancelar
            </button>
            <button type="submit" disabled={ocupado} aria-busy={ocupado} className={BOTON_PRIMARIO}>
              {ocupado ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
              ) : (
                <Save className="h-4 w-4" strokeWidth={1.75} />
              )}
              {plantilla ? "Guardar" : "Crear plantilla"}
            </button>
          </div>
        </div>
      </form>
    </Dialogo>
  );
}
