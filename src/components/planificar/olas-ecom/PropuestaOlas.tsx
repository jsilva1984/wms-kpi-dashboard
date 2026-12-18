"use client";

import { useId, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Info, Lock, Send, Waves } from "lucide-react";
import { Aviso, BOTON_SECUNDARIO, CheckboxTri, type EstadoTri } from "@/components/admin/primitivas";
import { entero, NUM, PILL, TONO } from "@/components/planificar/comunes";
import { BOTON_VIOLETA, minutosEstimados, textoMotivo, type OlaElegida } from "@/components/planificar/olas-ecom/comunes";
import { cn } from "@/lib/utils";
import { MAX_LARGO_NOMBRE_OLA, MAX_OLAS_POR_CORRIDA, type PropuestaOlasEcomResponse } from "@/schemas/planificacion/olasEcom";

const POR_PAGINA = 50;

const CLASE_NOMBRE =
  "h-8 w-full min-w-44 rounded-md border border-border bg-background px-2 text-sm font-semibold text-foreground transition-colors duration-150 ease-out focus-visible:border-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/30 disabled:opacity-60";

export interface PropuestaOlasProps {
  datos: PropuestaOlasEcomResponse;
  /** `ecom.planificar_ejecutar`: sin él se ve todo pero no aparece el botón. */
  puedeEjecutar: boolean;
  /** Motivo por el que no se puede planificar ahora (corrida en curso, actualizando…); null = se puede. */
  bloqueo: string | null;
  onPlanificar: (olas: OlaElegida[]) => void;
}

/**
 * Tabla de olas propuestas (tildar, renombrar) + pie con el resumen y "Planificar N olas".
 * Montar con `key` por propuesta: la selección y los nombres editados se reinician con cada lectura.
 */
export function PropuestaOlas({ datos, puedeEjecutar, bloqueo, onPlanificar }: PropuestaOlasProps) {
  const idTitulo = useId();
  const olas = datos.olas;
  const [excluidas, setExcluidas] = useState<ReadonlySet<number>>(() => new Set());
  const [nombres, setNombres] = useState<Readonly<Record<number, string>>>({});
  const [pagina, setPagina] = useState(0);

  const paginas = Math.max(1, Math.ceil(olas.length / POR_PAGINA));
  const pag = Math.min(pagina, paginas - 1);
  const desde = pag * POR_PAGINA;
  const visibles = olas.slice(desde, desde + POR_PAGINA);

  const nombreDe = (i: number): string => nombres[i] ?? olas[i]?.nombre ?? "";

  const elegidas = useMemo(() => {
    const r: OlaElegida[] = [];
    olas.forEach((o, i) => {
      if (excluidas.has(i)) return;
      r.push({
        nombre: (nombres[i] ?? o.nombre).trim(),
        paqueteIds: o.paqueteIds,
        pedidos: o.pedidos,
        unidades: o.unidades,
        pedidosSu: o.pedidosSu,
        desde: o.desde,
        hasta: o.hasta,
      });
    });
    return r;
  }, [olas, excluidas, nombres]);

  const sinNombre = elegidas.filter((o) => o.nombre === "").length;
  const pedidosElegidos = elegidas.reduce((s, o) => s + o.pedidos, 0);
  const unidadesElegidas = elegidas.reduce((s, o) => s + o.unidades, 0);
  const demasiadas = elegidas.length > MAX_OLAS_POR_CORRIDA;
  const estadoTodas: EstadoTri = excluidas.size === 0 ? "todos" : excluidas.size >= olas.length ? "ninguno" : "algunos";
  const minutos = minutosEstimados(elegidas.length, datos.filtro.tipo);

  const alternar = (i: number, tildar: boolean) =>
    setExcluidas((s) => {
      const n = new Set(s);
      if (tildar) n.delete(i);
      else n.add(i);
      return n;
    });

  const puedePlanificar = puedeEjecutar && bloqueo === null && elegidas.length > 0 && sinNombre === 0 && !demasiadas;

  return (
    <section
      aria-labelledby={idTitulo}
      className="flex flex-col rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-violet-500/10 p-2 text-violet-600 dark:text-violet-400">
            <Waves aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div>
            <h2 id={idTitulo} className="text-base font-semibold tracking-tight text-foreground">
              Olas propuestas
            </h2>
            <p className="text-sm text-muted-foreground">
              FIFO por fecha del pedido. Destildá las que no quieras mandar; el nombre se puede editar.
            </p>
          </div>
        </div>
        {olas.length > 0 && (
          <span className={cn(PILL, TONO.violet)}>
            <span className={NUM}>{entero(elegidas.length)}</span> de <span className={NUM}>{entero(olas.length)}</span> tildadas
          </span>
        )}
      </div>

      {olas.length === 0 ? (
        <div className="flex flex-col items-center gap-3 border-t border-border/70 px-6 py-12 text-center">
          <div className="rounded-xl bg-violet-500/10 p-3 text-violet-600 dark:text-violet-400">
            <Waves aria-hidden className="h-6 w-6" strokeWidth={1.75} />
          </div>
          <p className="max-w-md text-sm text-muted-foreground">
            No hay olas para armar con este filtro.
            {datos.sobrantes.pedidos > 0 && !datos.filtro.incompleta && (
              <> Hay pedidos que no completan una ola: probá con &quot;Incluir ola incompleta&quot;.</>
            )}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto border-t border-border/70">
          <table className="w-full text-sm">
            <caption className="sr-only">Olas propuestas</caption>
            <thead className="bg-muted text-left text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              <tr>
                <th scope="col" className="w-10 px-3 py-2">
                  <CheckboxTri
                    estado={estadoTodas}
                    etiqueta={estadoTodas === "todos" ? "Destildar todas las olas" : "Tildar todas las olas"}
                    onCambiar={(v) => setExcluidas(v ? new Set() : new Set(olas.map((_, i) => i)))}
                    className="accent-violet-600"
                  />
                </th>
                <th scope="col" className="w-10 px-2 py-2 text-right">
                  #
                </th>
                <th scope="col" className="px-3 py-2">
                  Nombre
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Pedidos
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Unidades
                </th>
                <th scope="col" className="px-3 py-2">
                  Desde – hasta
                </th>
                <th scope="col" className="px-3 py-2">
                  Motivo
                </th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((o, k) => {
                const i = desde + k;
                const tildada = !excluidas.has(i);
                const nombre = nombreDe(i);
                const vacio = nombre.trim() === "";
                return (
                  <tr
                    key={i}
                    className={cn(
                      "border-t border-border/60 transition-opacity duration-150 ease-out",
                      tildada ? "bg-card" : "bg-muted/30 opacity-60"
                    )}
                  >
                    <td className="px-3 py-1.5">
                      <input
                        type="checkbox"
                        checked={tildada}
                        onChange={(e) => alternar(i, e.target.checked)}
                        aria-label={`Incluir la ola ${i + 1}`}
                        className="h-4 w-4 cursor-pointer rounded accent-violet-600"
                      />
                    </td>
                    <td className={cn(NUM, "px-2 py-1.5 text-right text-xs text-muted-foreground")}>{i + 1}</td>
                    <td className="px-3 py-1.5">
                      <input
                        value={nombre}
                        maxLength={MAX_LARGO_NOMBRE_OLA}
                        onChange={(e) => setNombres((n) => ({ ...n, [i]: e.target.value }))}
                        aria-label={`Nombre de la ola ${i + 1}`}
                        aria-invalid={tildada && vacio}
                        disabled={!tildada}
                        spellCheck={false}
                        className={cn(CLASE_NOMBRE, tildada && vacio && "border-rose-500")}
                      />
                    </td>
                    <td className={cn(NUM, "px-3 py-1.5 text-right font-semibold text-blue-600 dark:text-blue-400")}>{entero(o.pedidos)}</td>
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">
                      <span className={cn(NUM, "font-semibold text-emerald-600 dark:text-emerald-400")}>{entero(o.unidades)}</span>
                      {o.pedidosSu > 0 && (
                        <span className="block text-[11px] text-violet-600 dark:text-violet-400">
                          incl. <span className={NUM}>{entero(o.pedidosSu)}</span> SU
                        </span>
                      )}
                    </td>
                    <td className={cn(NUM, "px-3 py-1.5 text-xs whitespace-nowrap text-muted-foreground")}>
                      {o.desde === o.hasta ? o.desde : `${o.desde} – ${o.hasta}`}
                    </td>
                    <td
                      className={cn(
                        "px-3 py-1.5 text-xs",
                        o.motivo === "incompleta"
                          ? "text-amber-700 dark:text-amber-300"
                          : o.motivo === "pedido-grande"
                            ? "text-violet-700 dark:text-violet-300"
                            : "text-muted-foreground"
                      )}
                    >
                      {textoMotivo(o.motivo)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {paginas > 1 && (
        <nav aria-label="Páginas de olas" className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-5 py-2 text-sm">
          <span className="text-muted-foreground">
            Olas <span className={NUM}>{entero(desde + 1)}</span>–<span className={NUM}>{entero(desde + visibles.length)}</span> de{" "}
            <span className={NUM}>{entero(olas.length)}</span>
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setPagina(pag - 1)} disabled={pag === 0} className={cn(BOTON_SECUNDARIO, "h-8 px-2.5")}>
              <ChevronLeft aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              Anterior
            </button>
            <span className={cn(NUM, "text-xs text-muted-foreground")}>
              {pag + 1} / {paginas}
            </span>
            <button
              type="button"
              onClick={() => setPagina(pag + 1)}
              disabled={pag >= paginas - 1}
              className={cn(BOTON_SECUNDARIO, "h-8 px-2.5")}
            >
              Siguiente
              <ChevronRight aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </nav>
      )}

      {/* Pie */}
      <div className="flex flex-col gap-3 border-t border-border/70 bg-violet-500/[0.03] px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Sector <span className="font-semibold text-foreground">{datos.sector}</span> · picker{" "}
            <span className="font-semibold text-foreground">{datos.picker ?? "sin picker"}</span> · modalidad{" "}
            <span className="font-semibold text-foreground">{datos.modalidad}</span>
            {elegidas.length > 0 && (
              <>
                {" "}
                · <span className={cn(NUM, "font-semibold text-violet-700 dark:text-violet-300")}>~{entero(minutos)} min</span>
                <span className="ml-2 text-xs">
                  (<span className={NUM}>{entero(pedidosElegidos)}</span> pedidos ·{" "}
                  <span className={NUM}>{entero(unidadesElegidas)}</span> u.)
                </span>
              </>
            )}
          </p>
          {puedeEjecutar && (
            <button
              type="button"
              onClick={() => puedePlanificar && onPlanificar(elegidas)}
              disabled={!puedePlanificar}
              title={bloqueo ?? undefined}
              className={BOTON_VIOLETA}
            >
              <Send aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              Planificar <span className={NUM}>{entero(elegidas.length)}</span> {elegidas.length === 1 ? "ola" : "olas"}
            </button>
          )}
        </div>

        {!puedeEjecutar && (
          <Aviso tono="blue">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Lock aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
              Solo lectura
            </span>
            <p className="mt-0.5 font-normal">
              Podés ver y ajustar la propuesta, pero para mandarla al WMS hace falta el permiso &quot;Olas Ecom: planificar en el
              WMS&quot; (<span className="font-mono">ecom.planificar_ejecutar</span>). Pedíselo a un administrador.
            </p>
          </Aviso>
        )}
        {puedeEjecutar && bloqueo && olas.length > 0 && (
          <p className="inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300">
            <Info aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
            {bloqueo}
          </p>
        )}
        {puedeEjecutar && sinNombre > 0 && (
          <p className="text-xs text-rose-700 dark:text-rose-300">
            <span className={NUM}>{entero(sinNombre)}</span> {sinNombre === 1 ? "ola tildada no tiene" : "olas tildadas no tienen"} nombre.
          </p>
        )}
        {puedeEjecutar && demasiadas && (
          <p className="text-xs text-rose-700 dark:text-rose-300">
            Se pueden mandar hasta <span className={NUM}>{entero(MAX_OLAS_POR_CORRIDA)}</span> olas por corrida: destildá algunas.
          </p>
        )}
      </div>
    </section>
  );
}
