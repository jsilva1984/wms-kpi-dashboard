"use client";

import { useEffect, useMemo, useState } from "react";
import { ClipboardList, Pencil, Plus, RotateCw, Trash2 } from "lucide-react";
import { TablaSkeleton } from "@/components/admin/AdminSkeletons";
import { GRUPOS_PERMISOS, MODULO_ESTILO } from "@/components/admin/modulo-permisos";
import { PlantillaFormDialog } from "@/components/admin/PlantillaFormDialog";
import {
  Aviso,
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  Confirmacion,
  NUM_CLASS,
} from "@/components/admin/primitivas";
import { colorDeMarca } from "@/components/auth/marca-color";
import {
  useEliminarPlantilla,
  useMarcasAdmin,
  usePlantillasPermisos,
} from "@/hooks/queries/useAdmin";
import { fmtEntero } from "@/lib/format";
import { ETIQUETA_MODULO } from "@/lib/permisos-etiquetas";
import { cn } from "@/lib/utils";
import type { MarcaAdmin, PlantillaPermisos } from "@/schemas/admin/admin";

type EstadoDialogo = { abierto: false } | { abierto: true; plantilla: PlantillaPermisos | null };

const BOTON_FILA =
  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function MarcasDePlantilla({
  marcaIds,
  marcas,
}: {
  marcaIds: readonly string[];
  /** undefined mientras cargan o si fallaron: se muestra solo la cantidad. */
  marcas: readonly MarcaAdmin[] | undefined;
}) {
  if (marcaIds.length === 0) {
    return <p className="text-xs text-muted-foreground">Las marcas se eligen al aplicarla</p>;
  }
  if (!marcas) {
    return (
      <p className="text-xs text-muted-foreground">
        <span className={NUM_CLASS}>{fmtEntero.format(marcaIds.length)}</span>{" "}
        {marcaIds.length === 1 ? "marca" : "marcas"}
      </p>
    );
  }
  const elegidas = marcas
    .filter((m) => marcaIds.includes(m.id))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  return (
    <ul aria-label="Marcas" className="flex flex-wrap gap-1.5">
      {elegidas.map((m) => {
        const color = colorDeMarca(m);
        return (
          <li
            key={m.id}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold text-foreground",
              !m.activa && "opacity-60"
            )}
            style={{ borderColor: `${color}55`, backgroundColor: `${color}1A` }}
          >
            <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
            {m.nombre}
            {!m.activa && <span className="font-normal text-muted-foreground">(inactiva)</span>}
          </li>
        );
      })}
    </ul>
  );
}

export function PlantillasAdmin() {
  const plantillas = usePlantillasPermisos();
  const marcas = useMarcasAdmin();
  const eliminar = useEliminarPlantilla();
  const [dialogo, setDialogo] = useState<EstadoDialogo>({ abierto: false });
  const [aEliminar, setAEliminar] = useState<PlantillaPermisos | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    if (!aviso) return;
    const t = window.setTimeout(() => setAviso(null), 6000);
    return () => window.clearTimeout(t);
  }, [aviso]);

  const ordenadas = useMemo(
    () => [...(plantillas.data ?? [])].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    [plantillas.data]
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {plantillas.data && (
            <>
              <span className={cn(NUM_CLASS, "font-semibold text-rose-600 dark:text-rose-400")}>
                {fmtEntero.format(ordenadas.length)}
              </span>{" "}
              {ordenadas.length === 1 ? "plantilla" : "plantillas"}
            </>
          )}
        </p>
        <button
          type="button"
          onClick={() => setDialogo({ abierto: true, plantilla: null })}
          className={BOTON_PRIMARIO}
        >
          <Plus className="h-4 w-4" strokeWidth={1.75} />
          Nueva plantilla
        </button>
      </div>

      {aviso && (
        <Aviso tono="emerald" role="status" onCerrar={() => setAviso(null)}>
          {aviso}
        </Aviso>
      )}
      {eliminar.isError && (
        <Aviso tono="rose" role="alert" onCerrar={() => eliminar.reset()}>
          {eliminar.error.message}
        </Aviso>
      )}

      {plantillas.isPending ? (
        <TablaSkeleton tono="rose" etiqueta="Cargando plantillas" />
      ) : plantillas.isError ? (
        <Aviso tono="rose" role="alert">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>No se pudieron cargar las plantillas: {plantillas.error.message}</span>
            <button
              type="button"
              onClick={() => void plantillas.refetch()}
              className={cn(BOTON_SECUNDARIO, "h-8")}
            >
              <RotateCw className="h-4 w-4" strokeWidth={1.75} />
              Reintentar
            </button>
          </div>
        </Aviso>
      ) : (
        <section
          aria-labelledby="plantillas-lista-titulo"
          className="overflow-hidden rounded-xl border border-border/70 border-t-2 border-t-rose-500 bg-card shadow-xs"
        >
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <ClipboardList className="h-4 w-4 text-rose-600 dark:text-rose-400" strokeWidth={1.75} />
            <h2 id="plantillas-lista-titulo" className="text-sm font-semibold text-foreground">
              Plantillas
            </h2>
          </div>
          {ordenadas.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
              <span className="rounded-xl bg-rose-500/10 p-3 text-rose-600 dark:text-rose-400">
                <ClipboardList className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <p className="text-sm font-medium text-foreground">Todavía no hay plantillas.</p>
              <p className="text-xs text-muted-foreground">Creá la primera con “Nueva plantilla”.</p>
            </div>
          ) : (
            <ul>
              {ordenadas.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-col gap-3 border-b border-border/60 px-4 py-4 transition-colors duration-150 ease-out last:border-b-0 hover:bg-rose-500/5 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                    <div>
                      <h3 className="break-words text-sm font-semibold text-foreground">{p.nombre}</h3>
                      {p.descripcion && (
                        <p className="break-words text-sm text-muted-foreground">{p.descripcion}</p>
                      )}
                    </div>
                    <ul aria-label="Permisos por módulo" className="flex flex-wrap gap-1.5">
                      {GRUPOS_PERMISOS.map(({ modulo, permisos }) => {
                        const n = permisos.filter((permiso) => p.permisos.includes(permiso)).length;
                        if (n === 0) return null;
                        const estilo = MODULO_ESTILO[modulo];
                        return (
                          <li
                            key={modulo}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold",
                              estilo.fondo,
                              estilo.texto
                            )}
                          >
                            {ETIQUETA_MODULO[modulo]}
                            <span className={cn(NUM_CLASS, "font-bold")}>{fmtEntero.format(n)}</span>
                          </li>
                        );
                      })}
                    </ul>
                    <MarcasDePlantilla marcaIds={p.marcaIds} marcas={marcas.data} />
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => setDialogo({ abierto: true, plantilla: p })}
                      className={cn(
                        BOTON_FILA,
                        "border-blue-500/30 bg-blue-500/5 text-blue-700 hover:bg-blue-500/15 dark:text-blue-300"
                      )}
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Editar
                      <span className="sr-only"> {p.nombre}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        eliminar.reset();
                        setAEliminar(p);
                      }}
                      className={cn(
                        BOTON_FILA,
                        "border-rose-500/30 bg-rose-500/5 text-rose-700 hover:bg-rose-500/15 dark:text-rose-300"
                      )}
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Eliminar
                      <span className="sr-only"> {p.nombre}</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <PlantillaFormDialog
        key={dialogo.abierto ? (dialogo.plantilla?.id ?? "nueva") : "cerrado"}
        abierto={dialogo.abierto}
        plantilla={dialogo.abierto ? dialogo.plantilla : null}
        onCerrar={() => setDialogo({ abierto: false })}
        onGuardada={(nombre) => {
          setAviso(
            dialogo.abierto && dialogo.plantilla ? `${nombre} se actualizó.` : `${nombre} se creó.`
          );
          setDialogo({ abierto: false });
        }}
      />

      <Confirmacion
        abierto={aEliminar !== null}
        titulo={`Eliminar ${aEliminar?.nombre ?? "plantilla"}`}
        mensaje="La plantilla se borra. Los usuarios conservan los permisos que ya tienen."
        textoConfirmar="Eliminar"
        pendiente={eliminar.isPending}
        onCancelar={() => setAEliminar(null)}
        onConfirmar={() => {
          if (!aEliminar) return;
          const { id, nombre } = aEliminar;
          eliminar.mutate(id, {
            onSuccess: () => setAviso(`${nombre} se eliminó.`),
            onSettled: () => setAEliminar(null),
          });
        }}
      />
    </div>
  );
}
