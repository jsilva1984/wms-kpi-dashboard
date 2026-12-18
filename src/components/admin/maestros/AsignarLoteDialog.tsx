"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, GitMerge, Loader2, CircleMinus, XCircle, type LucideIcon } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, Dialogo, INPUT_CLASS, NUM_CLASS } from "@/components/admin/primitivas";
import { ContadorPedidos, TEXTAREA_PEDIDOS } from "@/components/admin/maestros/PegarRemaDialog";
import { useAsignarLote, useSimularAsignacionLote } from "@/hooks/queries/useMaestrosLote";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AsignarLoteBodySchema, pedidosDeTexto, type AsignarLoteResponse } from "@/schemas/maestros/lote";
import type { MaestrosResumenResponse } from "@/schemas/maestros/maestros";

const DEBOUNCE_MS = 500;
/** Pedidos que se listan dentro de cada caja (el resto se resume). */
const MAX_LISTADOS = 60;

function useDebounced<T>(valor: T, ms: number): T {
  const [v, setV] = useState(valor);
  useEffect(() => {
    const t = window.setTimeout(() => setV(valor), ms);
    return () => window.clearTimeout(t);
  }, [valor, ms]);
  return v;
}

type TonoCaja = "emerald" | "neutro" | "amber" | "rose";

const CAJA: Record<TonoCaja, { caja: string; numero: string; icono: string }> = {
  emerald: {
    caja: "border-emerald-500/40 bg-emerald-500/5",
    numero: "text-emerald-700 dark:text-emerald-300",
    icono: "text-emerald-600 dark:text-emerald-400",
  },
  neutro: {
    caja: "border-border bg-muted/30",
    numero: "text-foreground",
    icono: "text-muted-foreground",
  },
  amber: {
    caja: "border-amber-500/40 bg-amber-500/5",
    numero: "text-amber-700 dark:text-amber-300",
    icono: "text-amber-600 dark:text-amber-400",
  },
  rose: {
    caja: "border-rose-500/40 bg-rose-500/5",
    numero: "text-rose-700 dark:text-rose-300",
    icono: "text-rose-600 dark:text-rose-400",
  },
};

function Caja({
  tono,
  icono: Icono,
  titulo,
  n,
  children,
}: {
  tono: TonoCaja;
  icono: LucideIcon;
  titulo: string;
  n: number;
  children?: React.ReactNode;
}) {
  const t = CAJA[tono];
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5 rounded-lg border px-3 py-2.5", t.caja)}>
      <div className="flex items-center gap-1.5">
        <Icono aria-hidden className={cn("h-3.5 w-3.5 shrink-0", t.icono)} strokeWidth={1.75} />
        <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{titulo}</p>
      </div>
      <p className={cn(NUM_CLASS, "text-2xl font-bold", t.numero)}>{fmtEntero.format(n)}</p>
      {children}
    </div>
  );
}

function ListaChica({ items }: { items: readonly string[] }) {
  if (items.length === 0) return null;
  const resto = items.length - MAX_LISTADOS;
  return (
    <p className={cn(NUM_CLASS, "max-h-24 overflow-auto text-xs break-words text-foreground")}>
      {items.slice(0, MAX_LISTADOS).join(", ")}
      {resto > 0 && <span className="text-muted-foreground"> …y {fmtEntero.format(resto)} más</span>}
    </p>
  );
}

/**
 * "Asignar en lote": grupo + lista pegada, con simulación en vivo (POST `simular: true`, debounce 500 ms).
 * Montar con `key` distinta en cada apertura para reiniciar el estado.
 */
export function AsignarLoteDialog({
  abierto,
  onCerrar,
  grupos,
  onListo,
}: {
  abierto: boolean;
  onCerrar: () => void;
  grupos: MaestrosResumenResponse["grupos"];
  onListo: (r: AsignarLoteResponse) => void;
}) {
  const asignar = useAsignarLote();
  const [grupoId, setGrupoId] = useState("");
  const [texto, setTexto] = useState("");
  const [reasignar, setReasignar] = useState(false);

  const opciones = useMemo(() => [...grupos].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")), [grupos]);
  const pedidos = useMemo(() => pedidosDeTexto(texto), [texto]);

  // Lo que se simula: grupo + lista válidos (con debounce sobre la firma).
  const validacion = useMemo(
    () => (grupoId === "" || pedidos.length === 0 ? null : AsignarLoteBodySchema.safeParse({ grupoId, pedidos, simular: true })),
    [grupoId, pedidos]
  );
  const firma = validacion?.success ? `${grupoId}\n${pedidos.join("\n")}` : "";
  const firmaDebounced = useDebounced(firma, DEBOUNCE_MS);
  const esperando = firma !== firmaDebounced;
  const entradaSimulacion = useMemo(() => {
    if (firmaDebounced === "") return null;
    const [g = "", ...ps] = firmaDebounced.split("\n");
    return { grupoId: g, pedidos: ps };
  }, [firmaDebounced]);

  const sim = useSimularAsignacionLote(entradaSimulacion);
  const resultado = firma !== "" && sim.data ? sim.data : null;
  const simVigente = firma !== "" && !esperando && !sim.isFetching && !sim.isPlaceholderData && sim.isSuccess;

  const nuevos = resultado?.nuevos.length ?? 0;
  const enOtro = resultado?.enOtroGrupo.length ?? 0;
  const aGuardar = nuevos + (reasignar ? enOtro : 0);
  const pendiente = asignar.isPending;
  const grupoNombre = opciones.find((g) => g.id === grupoId)?.nombre;

  function cerrar() {
    if (!pendiente) onCerrar();
  }

  function enviar() {
    if (!simVigente || aGuardar === 0) return;
    asignar.mutate({ grupoId, pedidos, simular: false, reasignar }, { onSuccess: onListo });
  }

  const errorValidacion =
    validacion && !validacion.success ? (validacion.error.issues[0]?.message ?? "Revisá la lista.") : null;

  return (
    <Dialogo
      abierto={abierto}
      onCerrar={cerrar}
      titulo="Asignar pedidos a un grupo en lote"
      descripcion="Pegá los números de pedido: antes de guardar se muestra qué pasaría con cada uno."
      acento="violet"
      ancho="3xl"
    >
      <div className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="asig-lote-grupo" className="text-xs font-medium text-foreground">
              Grupo
            </label>
            <select
              id="asig-lote-grupo"
              value={grupoId}
              onChange={(e) => setGrupoId(e.target.value)}
              disabled={pendiente || opciones.length === 0}
              className={INPUT_CLASS}
            >
              <option value="">{opciones.length === 0 ? "Primero importá grupos" : "Elegí un grupo…"}</option>
              {opciones.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nombre}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="asig-lote-pedidos" className="text-xs font-medium text-foreground">
              Números de pedido
            </label>
            <textarea
              id="asig-lote-pedidos"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              rows={6}
              spellCheck={false}
              placeholder={"123456\n123457\n123458"}
              disabled={pendiente}
              className={TEXTAREA_PEDIDOS}
            />
            <ContadorPedidos n={pedidos.length} />
          </div>
        </div>

        {errorValidacion && (
          <Aviso tono="rose" role="alert">
            {errorValidacion}
          </Aviso>
        )}

        {firma === "" ? (
          !errorValidacion && (
            <p className="rounded-lg border border-dashed border-violet-500/30 px-3 py-4 text-center text-sm text-muted-foreground">
              Elegí un grupo y pegá pedidos para ver la simulación.
            </p>
          )
        ) : sim.isError && !esperando ? (
          <Aviso tono="rose" role="alert">
            No se pudo simular: {sim.error.message}
          </Aviso>
        ) : (
          <div className="flex flex-col gap-2" aria-busy={!simVigente}>
            <div className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
              {!simVigente ? (
                <>
                  <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin text-violet-600 dark:text-violet-400" strokeWidth={1.75} />
                  Simulando…
                </>
              ) : (
                <>Simulación para {grupoNombre ? <strong className="text-foreground">{grupoNombre}</strong> : "el grupo"} (no se guardó nada).</>
              )}
            </div>
            <div className={cn("grid gap-3 sm:grid-cols-2 transition-opacity duration-150 ease-out", !simVigente && "opacity-60")}>
              <Caja tono="emerald" icono={CheckCircle2} titulo="Nuevos" n={nuevos}>
                <p className="text-xs text-muted-foreground">Se asignan a este grupo.</p>
              </Caja>
              <Caja tono="neutro" icono={CircleMinus} titulo="Ya en el grupo" n={resultado?.yaEnGrupo.length ?? 0}>
                <p className="text-xs text-muted-foreground">No se tocan.</p>
              </Caja>
              <Caja tono="amber" icono={AlertTriangle} titulo="En otro grupo" n={enOtro}>
                {resultado && enOtro > 0 && (
                  <>
                    <ul className={cn(NUM_CLASS, "max-h-24 overflow-auto text-xs text-foreground")}>
                      {resultado.enOtroGrupo.slice(0, MAX_LISTADOS).map((x) => (
                        <li key={x.pedido} className="truncate">
                          {x.pedido} <span className="font-sans text-muted-foreground">→ hoy en</span>{" "}
                          <span className="font-sans font-semibold text-amber-800 dark:text-amber-300">{x.grupo}</span>
                        </li>
                      ))}
                      {enOtro > MAX_LISTADOS && (
                        <li className="font-sans text-muted-foreground">…y {fmtEntero.format(enOtro - MAX_LISTADOS)} más</li>
                      )}
                    </ul>
                    <label className="mt-1 inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                      <input
                        type="checkbox"
                        checked={reasignar}
                        onChange={(e) => setReasignar(e.target.checked)}
                        disabled={pendiente}
                        className="h-4 w-4 cursor-pointer rounded accent-amber-600"
                      />
                      Reasignar a este grupo
                    </label>
                  </>
                )}
                {enOtro === 0 && <p className="text-xs text-muted-foreground">Ninguno.</p>}
              </Caja>
              <Caja tono="rose" icono={XCircle} titulo="No existen" n={resultado?.noExisten.length ?? 0}>
                {resultado && resultado.noExisten.length > 0 ? (
                  <>
                    <p className="text-xs text-muted-foreground">No están en los pedidos cargados: se ignoran.</p>
                    <ListaChica items={resultado.noExisten} />
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">Ninguno.</p>
                )}
              </Caja>
            </div>
          </div>
        )}

        {asignar.isError && (
          <Aviso tono="rose" role="alert">
            {asignar.error.message}
          </Aviso>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={cerrar} disabled={pendiente} className={BOTON_SECUNDARIO}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={enviar}
            disabled={pendiente || !simVigente || aGuardar === 0}
            aria-busy={pendiente}
            className={BOTON_PRIMARIO}
          >
            {pendiente ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <GitMerge className="h-4 w-4" strokeWidth={1.75} />
            )}
            Asignar <span className={NUM_CLASS}>{fmtEntero.format(simVigente ? aGuardar : 0)}</span>{" "}
            {aGuardar === 1 && simVigente ? "pedido" : "pedidos"}
          </button>
        </div>
      </div>
    </Dialogo>
  );
}
