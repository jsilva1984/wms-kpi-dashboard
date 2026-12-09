"use client";

import { useEffect, useMemo, useState } from "react";
import { Info, Pencil, Plus, RotateCw, Tags } from "lucide-react";
import { colorDeMarca } from "@/components/auth/marca-color";
import { MarcaFormDialog } from "@/components/admin/MarcaFormDialog";
import {
  Aviso,
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  Confirmacion,
  NUM_CLASS,
  Switch,
} from "@/components/admin/primitivas";
import { TablaSkeleton } from "@/components/admin/AdminSkeletons";
import { useActualizarMarca, useMarcasAdmin } from "@/hooks/queries/useAdmin";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MarcaAdmin } from "@/schemas/admin/admin";

const TIPO_BADGE: Record<MarcaAdmin["tipo"], { texto: string; clase: string; info?: string }> = {
  seller: {
    texto: "Seller",
    clase: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  },
  sin_marca: {
    texto: "Sin marca",
    clase: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    info: "Procesos de Producción sin SKU",
  },
  sin_seller: {
    texto: "Sin seller",
    clase: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    info: "Cuarentena de filas con razón social desconocida; solo admin",
  },
};

const ORDEN_TIPO: Record<MarcaAdmin["tipo"], number> = { seller: 0, sin_marca: 1, sin_seller: 2 };

type EstadoDialogo = { abierto: false } | { abierto: true; marca: MarcaAdmin | null };

export function MarcasAdmin() {
  const marcas = useMarcasAdmin();
  const cambiarEstado = useActualizarMarca();
  const [dialogo, setDialogo] = useState<EstadoDialogo>({ abierto: false });
  const [aDesactivar, setADesactivar] = useState<MarcaAdmin | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    if (!aviso) return;
    const t = window.setTimeout(() => setAviso(null), 6000);
    return () => window.clearTimeout(t);
  }, [aviso]);

  const ordenadas = useMemo(
    () =>
      [...(marcas.data ?? [])].sort(
        (a, b) =>
          Number(b.activa) - Number(a.activa) ||
          ORDEN_TIPO[a.tipo] - ORDEN_TIPO[b.tipo] ||
          a.nombre.localeCompare(b.nombre, "es")
      ),
    [marcas.data]
  );
  const activas = ordenadas.filter((m) => m.activa).length;

  function setActiva(marca: MarcaAdmin, activa: boolean) {
    cambiarEstado.reset();
    if (!activa) {
      setADesactivar(marca);
      return;
    }
    cambiarEstado.mutate(
      { id: marca.id, activa: true },
      { onSuccess: () => setAviso(`${marca.nombre} quedó activa.`) }
    );
  }

  const pendienteId = cambiarEstado.isPending ? cambiarEstado.variables?.id : undefined;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {marcas.data && (
            <>
              <span className={cn(NUM_CLASS, "font-semibold text-emerald-600 dark:text-emerald-400")}>
                {fmtEntero.format(activas)}
              </span>{" "}
              activas de{" "}
              <span className={cn(NUM_CLASS, "font-semibold text-foreground")}>
                {fmtEntero.format(ordenadas.length)}
              </span>
            </>
          )}
        </p>
        <button
          type="button"
          onClick={() => setDialogo({ abierto: true, marca: null })}
          className={BOTON_PRIMARIO}
        >
          <Plus className="h-4 w-4" strokeWidth={1.75} />
          Nueva marca
        </button>
      </div>

      {aviso && (
        <Aviso tono="emerald" role="status" onCerrar={() => setAviso(null)}>
          {aviso}
        </Aviso>
      )}
      {cambiarEstado.isError && (
        <Aviso tono="rose" role="alert" onCerrar={() => cambiarEstado.reset()}>
          {cambiarEstado.error.message}
        </Aviso>
      )}

      {marcas.isPending ? (
        <TablaSkeleton tono="rose" columnas={6} etiqueta="Cargando marcas" />
      ) : marcas.isError ? (
        <Aviso tono="rose" role="alert">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>No se pudieron cargar las marcas: {marcas.error.message}</span>
            <button type="button" onClick={() => void marcas.refetch()} className={cn(BOTON_SECUNDARIO, "h-8")}>
              <RotateCw className="h-4 w-4" strokeWidth={1.75} />
              Reintentar
            </button>
          </div>
        </Aviso>
      ) : (
        <section className="overflow-hidden rounded-xl border border-border/70 border-t-2 border-t-rose-500 bg-card shadow-xs">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <Tags className="h-4 w-4 text-rose-600 dark:text-rose-400" strokeWidth={1.75} />
            <h2 className="text-sm font-semibold text-foreground">Marcas</h2>
          </div>
          {ordenadas.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
              <span className="rounded-xl bg-blue-500/10 p-3 text-blue-600 dark:text-blue-400">
                <Tags className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <p className="text-sm font-medium text-foreground">Todavía no hay marcas.</p>
              <p className="text-xs text-muted-foreground">Creá la primera con “Nueva marca”.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <th scope="col" className="w-14 px-4 py-2.5">Color</th>
                    <th scope="col" className="px-4 py-2.5">Nombre</th>
                    <th scope="col" className="px-4 py-2.5">Nombre WMS</th>
                    <th scope="col" className="px-4 py-2.5 text-right">Seller ID</th>
                    <th scope="col" className="px-4 py-2.5">Tipo</th>
                    <th scope="col" className="px-4 py-2.5">Estado</th>
                    <th scope="col" className="px-4 py-2.5 text-right">
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {ordenadas.map((m) => {
                    const color = colorDeMarca(m);
                    const tipo = TIPO_BADGE[m.tipo];
                    const sistema = m.tipo !== "seller";
                    return (
                      <tr
                        key={m.id}
                        className={cn(
                          "border-b border-border/60 transition-colors duration-150 ease-out last:border-b-0 hover:bg-blue-500/5",
                          !m.activa && "opacity-60"
                        )}
                      >
                        <td className="px-4 py-3">
                          <span
                            className="block h-6 w-6 rounded-md border border-border shadow-xs"
                            style={{ backgroundColor: color }}
                            title={m.color ?? `${color} (automático)`}
                          />
                        </td>
                        <td className="px-4 py-3 font-semibold text-foreground">{m.nombre}</td>
                        <td className="max-w-[260px] px-4 py-3">
                          <code className="block truncate font-mono text-xs text-muted-foreground" title={m.nombreWms}>
                            {m.nombreWms}
                          </code>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {m.wmsSellerId !== null ? (
                            <span className={cn(NUM_CLASS, "text-sm text-foreground")}>{m.wmsSellerId}</span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold",
                              tipo.clase
                            )}
                            title={tipo.info}
                          >
                            {tipo.texto}
                            {tipo.info && (
                              <>
                                <Info className="h-3 w-3" strokeWidth={1.75} aria-hidden />
                                <span className="sr-only">: {tipo.info}</span>
                              </>
                            )}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className="flex items-center gap-2"
                            title={sistema ? "Marca de sistema: no se desactiva" : undefined}
                          >
                            <Switch
                              activo={m.activa}
                              onCambiar={(v) => setActiva(m, v)}
                              etiqueta={`Marca ${m.nombre} activa`}
                              disabled={sistema || pendienteId === m.id}
                            />
                            <span
                              className={cn(
                                "text-xs font-semibold",
                                m.activa
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-muted-foreground"
                              )}
                            >
                              {m.activa ? "Activa" : "Inactiva"}
                            </span>
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setDialogo({ abierto: true, marca: m })}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-500/5 px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition-colors duration-150 ease-out hover:bg-blue-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-blue-300"
                          >
                            <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                            Editar
                            <span className="sr-only"> {m.nombre}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <MarcaFormDialog
        key={dialogo.abierto ? (dialogo.marca?.id ?? "nueva") : "cerrado"}
        abierto={dialogo.abierto}
        marca={dialogo.abierto ? dialogo.marca : null}
        onCerrar={() => setDialogo({ abierto: false })}
        onGuardada={(nombre) => {
          setAviso(dialogo.abierto && dialogo.marca ? `${nombre} se actualizó.` : `${nombre} se creó.`);
          setDialogo({ abierto: false });
        }}
      />

      <Confirmacion
        abierto={aDesactivar !== null}
        titulo={`Desactivar ${aDesactivar?.nombre ?? "marca"}`}
        mensaje="Los usuarios dejan de ver esta marca. Sus permisos se conservan y vuelven a valer si la reactivás."
        textoConfirmar="Desactivar"
        pendiente={cambiarEstado.isPending}
        onCancelar={() => setADesactivar(null)}
        onConfirmar={() => {
          if (!aDesactivar) return;
          const m = aDesactivar;
          cambiarEstado.mutate(
            { id: m.id, activa: false },
            {
              onSuccess: () => setAviso(`${m.nombre} quedó inactiva.`),
              onSettled: () => setADesactivar(null),
            }
          );
        }}
      />
    </div>
  );
}
