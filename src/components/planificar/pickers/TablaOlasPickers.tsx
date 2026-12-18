"use client";

import { useMemo, useState } from "react";
import { Info, Lock, UsersRound } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, CheckboxTri, type EstadoTri } from "@/components/admin/primitivas";
import { entero, NUM, PILL } from "@/components/planificar/comunes";
import { columnasPisos, ESTILO_REGLA, type OlaElegidaPickers } from "@/components/planificar/pickers/comunes";
import { cn } from "@/lib/utils";
import {
  ETIQUETA_REGLA,
  MAX_OLAS_POR_ASIGNACION,
  MAX_PICKERS_POR_OLA,
  type OlaPickers,
} from "@/schemas/planificacion/pickers";

const MAX_LARGO_AGRUPACION = 80;

const CLASE_INPUT =
  "h-8 rounded-md border border-border bg-background px-2 text-sm text-foreground transition-colors duration-150 ease-out focus-visible:border-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-60";

/** Entero 1..MAX_PICKERS_POR_OLA o null. */
function pickersDeTexto(t: string): number | null {
  if (!/^\d+$/.test(t.trim())) return null;
  const n = Number(t.trim());
  return n >= 1 && n <= MAX_PICKERS_POR_OLA ? n : null;
}

export interface TablaOlasPickersProps {
  olas: readonly OlaPickers[];
  /** Sin él se ve todo (y se puede editar) pero no aparece el botón. */
  puedeAsignar: boolean;
  /** Escribiendo en el WMS o releyendo: todo deshabilitado. */
  deshabilitado: boolean;
  onAsignar: (olas: OlaElegidaPickers[]) => void;
}

/**
 * Tabla de olas a asignar (tildar, renombrar la agrupación, corregir pickers) + botón "Asignar".
 * Montar con `key` por lectura: la selección y lo editado se reinician con cada lectura del WMS.
 */
export function TablaOlasPickers({ olas, puedeAsignar, deshabilitado, onAsignar }: TablaOlasPickersProps) {
  const [excluidas, setExcluidas] = useState<ReadonlySet<number>>(() => new Set());
  const [nombres, setNombres] = useState<Readonly<Record<number, string>>>({});
  const [pickersTexto, setPickersTexto] = useState<Readonly<Record<number, string>>>({});

  const pisos = useMemo(() => columnasPisos(olas.flatMap((o) => o.pisos.map((p) => p.piso))), [olas]);

  const nombreDe = (o: OlaPickers): string => nombres[o.pickingId] ?? o.nombreAgrupacion;
  const textoPickersDe = (o: OlaPickers): string => pickersTexto[o.pickingId] ?? String(o.pickers);

  const elegidas = useMemo(() => {
    const r: (OlaElegidaPickers & { valido: boolean })[] = [];
    for (const o of olas) {
      if (excluidas.has(o.pickingId)) continue;
      const p = pickersDeTexto(pickersTexto[o.pickingId] ?? String(o.pickers));
      const nombre = (nombres[o.pickingId] ?? o.nombreAgrupacion).trim();
      r.push({
        pickingId: o.pickingId,
        nombreAgrupacion: nombre,
        pickers: p ?? 0,
        nombre: o.nombre,
        unidades: o.unidades,
        pickersRegla: o.pickers,
        valido: p !== null && nombre !== "",
      });
    }
    return r;
  }, [olas, excluidas, nombres, pickersTexto]);

  const invalidas = elegidas.filter((o) => !o.valido).length;
  const totalPickers = elegidas.reduce((s, o) => s + o.pickers, 0);
  const demasiadas = elegidas.length > MAX_OLAS_POR_ASIGNACION;
  const estadoTodas: EstadoTri = excluidas.size === 0 ? "todos" : excluidas.size >= olas.length ? "ninguno" : "algunos";
  const puedeMandar = puedeAsignar && !deshabilitado && elegidas.length > 0 && invalidas === 0 && !demasiadas;

  const alternar = (id: number, tildar: boolean) =>
    setExcluidas((s) => {
      const n = new Set(s);
      if (tildar) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="flex flex-col">
      <div className="overflow-x-auto border-t border-border/70">
        <table className="w-full text-sm">
          <caption className="sr-only">Olas para asignar pickers</caption>
          <thead className="bg-muted text-left text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            <tr>
              <th scope="col" className="w-10 px-3 py-2">
                <CheckboxTri
                  estado={estadoTodas}
                  etiqueta={estadoTodas === "todos" ? "Destildar todas las olas" : "Tildar todas las olas"}
                  onCambiar={(v) => setExcluidas(v ? new Set() : new Set(olas.map((o) => o.pickingId)))}
                  disabled={deshabilitado}
                  className="accent-blue-600"
                />
              </th>
              <th scope="col" className="px-3 py-2">
                Ola
              </th>
              <th scope="col" className="px-3 py-2">
                Agrupación
              </th>
              <th scope="col" className="px-3 py-2">
                Regla
              </th>
              {pisos.map((p) => (
                <th key={p} scope="col" className="px-3 py-2 text-right whitespace-nowrap">
                  Piso {p}
                </th>
              ))}
              <th scope="col" className="px-3 py-2 text-right whitespace-nowrap">
                Total u.
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                Pickers
              </th>
            </tr>
          </thead>
          <tbody>
            {olas.map((o) => {
              const tildada = !excluidas.has(o.pickingId);
              const nombre = nombreDe(o);
              const nombreVacio = nombre.trim() === "";
              const texto = textoPickersDe(o);
              const pickers = pickersDeTexto(texto);
              const corregido = pickers !== null && pickers !== o.pickers;
              const conTope = o.pickersSinTope > MAX_PICKERS_POR_OLA;
              const estilo = ESTILO_REGLA[o.regla];
              return (
                <tr
                  key={o.pickingId}
                  className={cn(
                    "border-t border-border/60 transition-opacity duration-150 ease-out",
                    tildada ? "bg-card" : "bg-muted/30 opacity-60"
                  )}
                >
                  <td className="px-3 py-1.5">
                    <input
                      type="checkbox"
                      checked={tildada}
                      onChange={(e) => alternar(o.pickingId, e.target.checked)}
                      disabled={deshabilitado}
                      aria-label={`Incluir la ola ${o.nombre}`}
                      className="h-4 w-4 cursor-pointer rounded accent-blue-600 disabled:cursor-not-allowed"
                    />
                  </td>
                  <td className="px-3 py-1.5">
                    <span className={cn(NUM, "block font-semibold whitespace-nowrap text-foreground")}>{o.nombre}</span>
                    <span className="block text-[11px] whitespace-nowrap text-muted-foreground">
                      <span className={NUM}>{entero(o.pedidos)}</span> {o.pedidos === 1 ? "pedido" : "pedidos"} · {o.tipoOrden}
                    </span>
                  </td>
                  <td className="px-3 py-1.5">
                    <input
                      value={nombre}
                      maxLength={MAX_LARGO_AGRUPACION}
                      onChange={(e) => setNombres((n) => ({ ...n, [o.pickingId]: e.target.value }))}
                      aria-label={`Nombre de la agrupación de ${o.nombre}`}
                      aria-invalid={tildada && nombreVacio}
                      disabled={!tildada || deshabilitado}
                      spellCheck={false}
                      className={cn(CLASE_INPUT, "w-full min-w-40 font-semibold", tildada && nombreVacio && "border-rose-500")}
                    />
                  </td>
                  <td className="px-3 py-1.5">
                    <span className={cn(PILL, estilo.pill)}>{ETIQUETA_REGLA[o.regla]}</span>
                  </td>
                  {pisos.map((p) => {
                    const u = o.pisos.find((x) => x.piso === p)?.unidades ?? 0;
                    const pk = o.pickersPorPiso.find((x) => x.piso === p)?.pickers ?? 0;
                    return (
                      <td key={p} className="px-3 py-1.5 text-right whitespace-nowrap">
                        {u > 0 ? (
                          <>
                            <span className={cn(NUM, "block font-semibold text-emerald-600 dark:text-emerald-400")}>{entero(u)}</span>
                            <span className="block text-[11px] text-violet-600 dark:text-violet-400">
                              <span className={NUM}>{entero(pk)}</span> {pk === 1 ? "picker" : "pickers"}
                            </span>
                          </>
                        ) : (
                          <span className="text-muted-foreground/60">—</span>
                        )}
                      </td>
                    );
                  })}
                  <td className={cn(NUM, "px-3 py-1.5 text-right font-bold text-blue-600 dark:text-blue-400")}>{entero(o.unidades)}</td>
                  <td className="px-3 py-1.5 text-right">
                    <div className="flex flex-col items-end gap-0.5">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={MAX_PICKERS_POR_OLA}
                        step={1}
                        value={texto}
                        onChange={(e) => setPickersTexto((t) => ({ ...t, [o.pickingId]: e.target.value }))}
                        onBlur={() => {
                          if (texto.trim() === "") setPickersTexto((t) => ({ ...t, [o.pickingId]: String(o.pickers) }));
                        }}
                        aria-label={`Pickers de ${o.nombre}`}
                        aria-invalid={tildada && pickers === null}
                        disabled={!tildada || deshabilitado}
                        className={cn(
                          CLASE_INPUT,
                          NUM,
                          "w-16 text-right font-bold",
                          corregido && "border-violet-500 text-violet-700 dark:text-violet-300",
                          tildada && pickers === null && "border-rose-500"
                        )}
                      />
                      {conTope && (
                        <span
                          className="text-[11px] whitespace-nowrap text-amber-700 dark:text-amber-300"
                          title={`La regla da ${o.pickersSinTope} pickers; se aplica el tope de ${MAX_PICKERS_POR_OLA} por ola.`}
                        >
                          <span className={NUM}>{entero(o.pickersSinTope)}</span> → tope <span className={NUM}>{MAX_PICKERS_POR_OLA}</span>
                        </span>
                      )}
                      {corregido && (
                        <span
                          className="text-[11px] font-semibold whitespace-nowrap text-violet-700 dark:text-violet-300"
                          title={`La regla da ${o.pickers}`}
                        >
                          corregido (regla <span className={NUM}>{o.pickers}</span>)
                        </span>
                      )}
                      {tildada && pickers === null && (
                        <span className="text-[11px] whitespace-nowrap text-rose-700 dark:text-rose-300">
                          <span className={NUM}>1</span> a <span className={NUM}>{MAX_PICKERS_POR_OLA}</span>
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Pie */}
      <div className="flex flex-col gap-3 border-t border-border/70 bg-blue-500/[0.03] px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            <span className={cn(NUM, "font-semibold text-foreground")}>{entero(elegidas.length)}</span> de{" "}
            <span className={NUM}>{entero(olas.length)}</span> olas tildadas ·{" "}
            <span className={cn(NUM, "font-semibold text-blue-600 dark:text-blue-400")}>
              {entero(elegidas.reduce((s, o) => s + o.unidades, 0))}
            </span>{" "}
            u.
          </p>
          {puedeAsignar && (
            <button
              type="button"
              onClick={() =>
                puedeMandar &&
                onAsignar(
                  elegidas.map((o) => ({
                    pickingId: o.pickingId,
                    nombreAgrupacion: o.nombreAgrupacion,
                    pickers: o.pickers,
                    nombre: o.nombre,
                    unidades: o.unidades,
                    pickersRegla: o.pickersRegla,
                  }))
                )
              }
              disabled={!puedeMandar}
              className={BOTON_PRIMARIO}
            >
              <UsersRound aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              Asignar <span className={NUM}>{entero(elegidas.length)}</span> {elegidas.length === 1 ? "ola" : "olas"} ·{" "}
              <span className={NUM}>{entero(totalPickers)}</span> {totalPickers === 1 ? "picker" : "pickers"}
            </button>
          )}
        </div>

        {!puedeAsignar && (
          <Aviso tono="blue">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Lock aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
              Solo lectura
            </span>
            <p className="mt-0.5 font-normal">
              Podés ver las olas y el cálculo de pickers, pero tu usuario no tiene permiso para asignarlos en el WMS. Pedíselo a un
              administrador.
            </p>
          </Aviso>
        )}
        {puedeAsignar && invalidas > 0 && (
          <p className="inline-flex items-center gap-1.5 text-xs text-rose-700 dark:text-rose-300">
            <Info aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className={NUM}>{entero(invalidas)}</span>{" "}
            {invalidas === 1 ? "ola tildada tiene" : "olas tildadas tienen"} el nombre vacío o pickers fuera de{" "}
            <span className={NUM}>1</span>–<span className={NUM}>{MAX_PICKERS_POR_OLA}</span>.
          </p>
        )}
        {puedeAsignar && demasiadas && (
          <p className="text-xs text-rose-700 dark:text-rose-300">
            Se pueden asignar hasta <span className={NUM}>{entero(MAX_OLAS_POR_ASIGNACION)}</span> olas por vez: destildá algunas.
          </p>
        )}
      </div>
    </div>
  );
}
