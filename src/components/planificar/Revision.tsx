"use client";

import { useId, useMemo, useState } from "react";
import { Loader2, CirclePause, Undo2 } from "lucide-react";
import { Aviso, BOTON_SECUNDARIO, CheckboxTri, Dialogo, INPUT_CLASS, type EstadoTri } from "@/components/admin/primitivas";
import { useAhora, type NotificacionNueva } from "@/components/planificar/CabeceraLectura";
import { entero, ETIQUETA, fechaHora, haceTexto, NUM } from "@/components/planificar/comunes";
import { useAgregarRevision, useQuitarRevision } from "@/hooks/queries/useRevision";
import { cn } from "@/lib/utils";
import {
  AgregarRevisionBodySchema,
  MAX_LARGO_MOTIVO_REVISION,
  MAX_PEDIDOS_REVISION_POR_VEZ,
  MOTIVO_REVISION_DEFECTO,
  QuitarRevisionBodySchema,
  type RevisionResponse,
} from "@/schemas/planificacion/revision";

const BOTON_AMBAR =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-amber-500 px-3.5 text-sm font-semibold text-white shadow-sm shadow-amber-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-amber-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-60";

const BOTON_QUITAR =
  "inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/5 px-2.5 py-1.5 text-xs font-semibold text-amber-800 transition-colors duration-150 ease-out hover:bg-amber-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:opacity-60 dark:text-amber-300";

const pedidosTexto = (n: number) => (n === 1 ? "pedido" : "pedidos");

/* ---------------- Mandar a revisión (desde el árbol) ---------------- */

/**
 * Barra para mandar a revisión los pedidos de las líneas tildadas. Se manda el pedido entero: todas sus líneas
 * (de cualquier grupo, tienda o tipo) salen del árbol. Mostrar solo con `puedeEditar` y al menos un pedido.
 */
export function MandarARevision({
  pedidos,
  onMandados,
  notificar,
  deshabilitado,
}: {
  /** Pedidos distintos de las líneas tildadas. */
  pedidos: readonly string[];
  /** Después de guardar (para destildar las líneas de esos pedidos). */
  onMandados: (pedidos: readonly string[]) => void;
  notificar: (n: NotificacionNueva) => void;
  deshabilitado?: boolean;
}) {
  const idMotivo = useId();
  const agregar = useAgregarRevision();
  const [motivo, setMotivo] = useState(MOTIVO_REVISION_DEFECTO);
  const [confirmar, setConfirmar] = useState(false);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);

  const n = pedidos.length;
  const demasiados = n > MAX_PEDIDOS_REVISION_POR_VEZ;

  const abrir = () => {
    agregar.reset();
    const v = AgregarRevisionBodySchema.safeParse({ pedidos, motivo: motivo.trim() === "" ? null : motivo });
    if (!v.success) {
      setErrorLocal(v.error.issues[0]?.message ?? "Revisá los datos.");
      return;
    }
    setErrorLocal(null);
    setConfirmar(true);
  };

  const mandar = () => {
    const enviados = [...pedidos];
    agregar.mutate(
      { pedidos: enviados, motivo: motivo.trim() === "" ? null : motivo.trim() },
      {
        onSuccess: (r) => {
          setConfirmar(false);
          onMandados(enviados);
          notificar({
            tono: "emerald",
            titulo: `${entero(r.cambiados)} ${pedidosTexto(r.cambiados)} en revisión.`,
            detalle: "No aparecen en el árbol ni en Pendientes de planificar hasta que los quites de la lista.",
          });
        },
      }
    );
  };

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex items-center gap-2 self-center">
          <CirclePause aria-hidden className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" strokeWidth={1.75} />
          <span className="text-sm font-semibold text-foreground">Mandar a revisión</span>
        </div>
        <div className="flex min-w-48 flex-1 flex-col gap-1">
          <label htmlFor={idMotivo} className={ETIQUETA}>
            Motivo
          </label>
          <input
            id={idMotivo}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            maxLength={MAX_LARGO_MOTIVO_REVISION}
            disabled={agregar.isPending || deshabilitado}
            className={cn(INPUT_CLASS, "h-9")}
          />
        </div>
        <button
          type="button"
          onClick={abrir}
          disabled={agregar.isPending || deshabilitado || demasiados || n === 0}
          className={BOTON_AMBAR}
        >
          <CirclePause aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          A revisión (<span className={NUM}>{entero(n)}</span> {pedidosTexto(n)})
        </button>
      </div>
      <p className="text-xs text-muted-foreground">
        Va el pedido entero: todas sus líneas salen del árbol y de Pendientes de planificar.
      </p>
      {demasiados && (
        <Aviso tono="amber">
          Hasta <span className={NUM}>{entero(MAX_PEDIDOS_REVISION_POR_VEZ)}</span> pedidos por vez: destildá algunos.
        </Aviso>
      )}
      {errorLocal && (
        <Aviso tono="rose" role="alert">
          {errorLocal}
        </Aviso>
      )}

      <Dialogo
        abierto={confirmar}
        onCerrar={() => {
          if (!agregar.isPending) setConfirmar(false);
        }}
        titulo="Mandar a revisión"
        acento="amber"
        descripcion={
          <>
            <span className={cn(NUM, "font-semibold text-foreground")}>{entero(n)}</span> {pedidosTexto(n)} dejan de
            aparecer en el árbol y en Pendientes de planificar, y no se pueden cerrar en un plan hasta quitarlos de la
            lista “En revisión”.
          </>
        }
      >
        <div className="flex flex-col gap-2 text-sm">
          <p className="text-muted-foreground">
            Motivo: <span className="font-semibold text-foreground">{motivo.trim() === "" ? "—" : motivo.trim()}</span>
          </p>
          <p className={cn(NUM, "max-h-24 overflow-auto rounded-lg border border-border bg-muted/30 px-2 py-1.5 text-xs text-foreground")}>
            {pedidos.join(", ")}
          </p>
        </div>
        {agregar.isError && (
          <Aviso tono="rose" role="alert">
            {agregar.error.message}
          </Aviso>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setConfirmar(false)} disabled={agregar.isPending} className={BOTON_SECUNDARIO} autoFocus>
            Cancelar
          </button>
          <button type="button" onClick={mandar} disabled={agregar.isPending} aria-busy={agregar.isPending} className={BOTON_AMBAR}>
            {agregar.isPending ? (
              <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <CirclePause aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            )}
            Mandar a revisión
          </button>
        </div>
      </Dialogo>
    </div>
  );
}

/* ---------------- Lista "En revisión" ---------------- */

/** Pedidos en revisión con su motivo, quién y cuándo. Con `puedeEditar`, se quitan de a uno o varios. */
export function PedidosEnRevision({
  datos,
  notificar,
}: {
  datos: RevisionResponse;
  notificar: (n: NotificacionNueva) => void;
}) {
  const idTitulo = useId();
  const quitar = useQuitarRevision();
  const ahora = useAhora();
  const [elegidos, setElegidos] = useState<ReadonlySet<string>>(() => new Set());
  const [quitando, setQuitando] = useState<ReadonlySet<string>>(() => new Set());

  const { pedidos, puedeEditar } = datos;
  // Los elegidos que ya no están en la lista se caen solos.
  const vigentes = useMemo(() => pedidos.map((p) => p.pedido).filter((p) => elegidos.has(p)), [pedidos, elegidos]);
  const estadoTodos: EstadoTri =
    vigentes.length === 0 ? "ninguno" : vigentes.length === pedidos.length ? "todos" : "algunos";

  const elegir = (pedido: string, valor: boolean) =>
    setElegidos((s) => {
      const n = new Set(s);
      if (valor) n.add(pedido);
      else n.delete(pedido);
      return n;
    });

  const sacar = (lista: readonly string[]) => {
    const v = QuitarRevisionBodySchema.safeParse({ pedidos: lista });
    if (!v.success) {
      notificar({ tono: "rose", titulo: "No se pudieron quitar de revisión", detalle: v.error.issues[0]?.message });
      return;
    }
    setQuitando(new Set(lista));
    quitar.mutate(v.data, {
      onSuccess: (r) => {
        setElegidos((s) => {
          const n = new Set(s);
          for (const p of lista) n.delete(p);
          return n;
        });
        notificar({
          tono: "emerald",
          titulo: `${entero(r.cambiados)} ${pedidosTexto(r.cambiados)} fuera de revisión.`,
          detalle: "Vuelven al árbol y a Pendientes de planificar.",
        });
      },
      onError: (e) => notificar({ tono: "rose", titulo: "No se pudieron quitar de revisión", detalle: e.message }),
      onSettled: () => setQuitando(new Set()),
    });
  };

  return (
    <section
      aria-labelledby={idTitulo}
      className="flex flex-col overflow-hidden rounded-xl border border-border/70 border-t-2 border-t-amber-500 bg-card shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="rounded-lg bg-amber-500/10 p-2 text-amber-600 dark:text-amber-400">
            <CirclePause aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <h2 id={idTitulo} className="text-base font-semibold tracking-tight text-foreground">
              En revisión · <span className={cn(NUM, "text-amber-700 dark:text-amber-300")}>{entero(pedidos.length)}</span>
            </h2>
            <p className="text-sm text-muted-foreground">No aparecen en el árbol ni en Pendientes de planificar.</p>
          </div>
        </div>
        {puedeEditar && pedidos.length > 0 && (
          <button
            type="button"
            onClick={() => sacar(vigentes)}
            disabled={vigentes.length === 0 || quitar.isPending}
            aria-busy={quitar.isPending && quitando.size > 1}
            className={cn(BOTON_QUITAR, "h-9 px-3 text-sm")}
          >
            {quitar.isPending && quitando.size > 1 ? (
              <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <Undo2 aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            )}
            Quitar seleccionados
            {vigentes.length > 0 && <span className={NUM}>({entero(vigentes.length)})</span>}
          </button>
        )}
      </div>

      {pedidos.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-muted-foreground">No hay pedidos en revisión.</p>
      ) : (
        <div className="max-h-[360px] overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                {puedeEditar && (
                  <th scope="col" className="w-10 px-4 py-2.5">
                    <CheckboxTri
                      estado={estadoTodos}
                      onCambiar={(v) => setElegidos(v ? new Set(pedidos.map((p) => p.pedido)) : new Set())}
                      etiqueta="Elegir todos los pedidos en revisión"
                      disabled={quitar.isPending}
                      className="accent-amber-600"
                    />
                  </th>
                )}
                <th scope="col" className="px-4 py-2.5">Pedido</th>
                <th scope="col" className="px-4 py-2.5">Motivo</th>
                <th scope="col" className="px-4 py-2.5">Quién</th>
                <th scope="col" className="px-4 py-2.5">Cuándo</th>
                {puedeEditar && (
                  <th scope="col" className="px-4 py-2.5 text-right">
                    <span className="sr-only">Acciones</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {pedidos.map((p) => {
                const elegido = elegidos.has(p.pedido);
                const enCurso = quitar.isPending && quitando.has(p.pedido);
                return (
                  <tr
                    key={p.pedido}
                    className={cn(
                      "border-b border-border/60 transition-colors duration-150 ease-out last:border-b-0",
                      elegido ? "bg-amber-500/10" : "hover:bg-amber-500/5"
                    )}
                  >
                    {puedeEditar && (
                      <td className="px-4 py-2">
                        <input
                          type="checkbox"
                          checked={elegido}
                          onChange={(e) => elegir(p.pedido, e.target.checked)}
                          disabled={quitar.isPending}
                          aria-label={`Elegir ${p.pedido}`}
                          className="h-4 w-4 cursor-pointer rounded accent-amber-600 disabled:cursor-not-allowed"
                        />
                      </td>
                    )}
                    <td className={cn(NUM, "px-4 py-2 font-semibold text-amber-700 dark:text-amber-300")}>{p.pedido}</td>
                    <td className="max-w-[260px] truncate px-4 py-2 text-foreground" title={p.motivo ?? undefined}>
                      {p.motivo ?? <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="max-w-[200px] truncate px-4 py-2 text-muted-foreground" title={p.creadoPor ?? undefined}>
                      {p.creadoPor ?? "—"}
                    </td>
                    <td className="px-4 py-2 text-xs whitespace-nowrap text-muted-foreground" title={fechaHora(p.creadoEn)}>
                      <span className={NUM}>{fechaHora(p.creadoEn)}</span>
                      <span className="block">{haceTexto(p.creadoEn, ahora)}</span>
                    </td>
                    {puedeEditar && (
                      <td className="px-4 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => sacar([p.pedido])}
                          disabled={quitar.isPending}
                          aria-busy={enCurso}
                          className={BOTON_QUITAR}
                        >
                          {enCurso ? (
                            <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
                          ) : (
                            <Undo2 aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                          )}
                          Quitar
                          <span className="sr-only"> {p.pedido}</span>
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
