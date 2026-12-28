"use client";

import { useId, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, FilterX, GitBranch, Inbox, Store, Users } from "lucide-react";
import { CheckboxTri, type EstadoTri } from "@/components/admin/primitivas";
import { claseDias, entero, ETIQUETA, NUM, PILL, pillDias, TONO } from "@/components/planificar/comunes";
import {
  armarArbol,
  claveLinea,
  gruposDeMercaderia,
  marcasDisponibles,
  pasaFiltroGrupos,
  type FiltroB2b,
  type NodoGrupoCliente,
  type NodoTienda,
} from "@/lib/planificacion/grtReglas";
import { cn } from "@/lib/utils";
import {
  ETIQUETA_TIPO_GRT,
  MARCA_AWADA,
  SUBOLA_CAL_PERF,
  TIPOS_GRT,
  type LineaGrt,
  type ModoGrt,
  type TipoGrt,
} from "@/schemas/planificacion/grt";

/** Modalidad B2B en la pantalla: los dos toggles arrancan sin elegir (son obligatorios). */
export type ModalidadB2b = { esPes: boolean | null; retira: boolean | null };

export const filtroDeModalidad = (tipo: TipoGrt, m: ModalidadB2b): FiltroB2b | null =>
  tipo === "B2B" && m.esPes !== null && m.retira !== null ? { esPes: m.esPes, retira: m.retira } : null;

const VACIO: ReadonlySet<string> = new Set();

function estadoDe(claves: readonly string[], elegidas: ReadonlySet<string>): EstadoTri {
  let n = 0;
  for (const c of claves) if (elegidas.has(c)) n++;
  return n === 0 ? "ninguno" : n === claves.length ? "todos" : "algunos";
}

const maxDias = (lineas: readonly LineaGrt[]): number | null =>
  lineas.reduce<number | null>((m, l) => (l.dias === null ? m : m === null ? l.dias : Math.max(m, l.dias)), null);

/* ---------------- Controles segmentados ---------------- */

export function Segmentado<T extends string | boolean>({
  etiqueta,
  opciones,
  valor,
  onCambiar,
  deshabilitado,
}: {
  etiqueta: string;
  opciones: readonly { valor: T; texto: string }[];
  valor: T | null;
  onCambiar: (v: T) => void;
  deshabilitado: boolean;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <span id={id} className={ETIQUETA}>
        {etiqueta}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={id}
        className={cn(
          "inline-flex w-fit rounded-lg border bg-muted/40 p-0.5",
          valor === null ? "border-amber-500/60" : "border-border"
        )}
      >
        {opciones.map((o) => {
          const activo = valor === o.valor;
          return (
            <button
              key={String(o.valor)}
              type="button"
              role="radio"
              aria-checked={activo}
              disabled={deshabilitado}
              onClick={() => onCambiar(o.valor)}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-semibold transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60",
                activo ? "bg-blue-500 text-white shadow-sm shadow-blue-500/30" : "text-muted-foreground hover:bg-blue-500/10 hover:text-foreground"
              )}
            >
              {o.texto}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- Nodos ---------------- */

function FilaLinea({
  linea,
  elegida,
  onElegir,
  deshabilitado,
}: {
  linea: LineaGrt;
  elegida: boolean;
  onElegir: (v: boolean) => void;
  deshabilitado: boolean;
}) {
  const id = useId();
  return (
    <li
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-1.5 text-sm transition-colors duration-150 ease-out",
        elegida ? "bg-emerald-500/10" : "hover:bg-blue-500/5"
      )}
    >
      <input
        id={id}
        type="checkbox"
        checked={elegida}
        disabled={deshabilitado}
        onChange={(e) => onElegir(e.target.checked)}
        className="h-4 w-4 cursor-pointer rounded accent-emerald-600 disabled:cursor-not-allowed"
      />
      <label htmlFor={id} className={cn(NUM, "cursor-pointer font-semibold text-foreground")} title={linea.nombrePedido}>
        {linea.pedido}
      </label>
      <span className="text-muted-foreground">{linea.grupo}</span>
      {linea.subola === SUBOLA_CAL_PERF ? (
        <span className={cn(PILL, TONO.violet)}>{SUBOLA_CAL_PERF}</span>
      ) : linea.subola !== linea.grupo ? (
        <span className={cn(PILL, TONO.blue)}>{linea.subola}</span>
      ) : null}
      <span className="ml-auto flex items-center gap-3">
        <span className={cn(PILL, NUM, pillDias(linea.dias))} title={linea.fecha ?? "Sin fecha"}>
          {linea.dias === null ? "s/f" : `${entero(linea.dias)} d`}
        </span>
        <span className={cn(NUM, "w-16 text-right font-semibold text-foreground")}>
          {entero(linea.uniPend)} <span className="text-xs font-normal text-muted-foreground">u.</span>
        </span>
      </span>
    </li>
  );
}

function NodoTiendaVista({
  nodo,
  elegidas,
  onElegir,
  abierta,
  onAbrir,
  deshabilitado,
}: {
  nodo: NodoTienda;
  elegidas: ReadonlySet<string>;
  onElegir: (claves: string[], valor: boolean) => void;
  abierta: boolean;
  onAbrir: () => void;
  deshabilitado: boolean;
}) {
  const claves = useMemo(() => nodo.lineas.map(claveLinea), [nodo.lineas]);
  const estado = estadoDe(claves, elegidas);
  const dias = maxDias(nodo.lineas);
  return (
    <li className="flex flex-col">
      <div
        className={cn(
          "flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md px-2 py-1.5 text-sm transition-colors duration-150 ease-out",
          estado === "ninguno" ? "hover:bg-blue-500/5" : "bg-emerald-500/5"
        )}
      >
        <CheckboxTri
          estado={estado}
          onCambiar={(v) => onElegir(claves, v)}
          etiqueta={`Elegir todas las líneas de ${nodo.nombre}`}
          disabled={deshabilitado}
          className="accent-emerald-600"
        />
        <button
          type="button"
          onClick={onAbrir}
          aria-expanded={abierta}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          {abierta ? (
            <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-blue-500" strokeWidth={1.75} />
          ) : (
            <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-blue-500" strokeWidth={1.75} />
          )}
          <Store aria-hidden className="h-3.5 w-3.5 shrink-0 text-teal-500" strokeWidth={1.75} />
          <span className="truncate font-medium text-foreground">{nodo.nombre}</span>
          <span className={cn(NUM, "shrink-0 text-xs text-teal-700 dark:text-teal-300")}>{nodo.tienda}</span>
        </button>
        <span className="flex items-center gap-3 text-xs text-muted-foreground">
          <span>
            <span className={cn(NUM, "font-semibold text-foreground")}>{entero(nodo.lineas.length)}</span> lín.
          </span>
          <span className={cn(NUM, "font-semibold", claseDias(dias))} title="Antigüedad del pedido más viejo">
            {dias === null ? "s/f" : `${entero(dias)} d`}
          </span>
          <span className={cn(NUM, "w-16 text-right font-semibold text-foreground")}>{entero(nodo.uniPend)} u.</span>
        </span>
      </div>
      {abierta && (
        <ul className="ml-6 flex flex-col border-l border-blue-500/20 pl-2">
          {nodo.lineas.map((l, i) => (
            <FilaLinea
              key={claves[i]}
              linea={l}
              elegida={elegidas.has(claves[i])}
              onElegir={(v) => onElegir([claves[i]], v)}
              deshabilitado={deshabilitado}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function NodoGrupoVista({
  nodo,
  elegidas,
  onElegir,
  tiendasAbiertas,
  onAbrirTienda,
  abierto,
  onAbrir,
  deshabilitado,
}: {
  nodo: NodoGrupoCliente;
  elegidas: ReadonlySet<string>;
  onElegir: (claves: string[], valor: boolean) => void;
  tiendasAbiertas: ReadonlySet<string>;
  onAbrirTienda: (clave: string) => void;
  abierto: boolean;
  onAbrir: () => void;
  deshabilitado: boolean;
}) {
  const claves = useMemo(() => nodo.tiendas.flatMap((t) => t.lineas.map(claveLinea)), [nodo.tiendas]);
  const estado = estadoDe(claves, elegidas);
  const dias = maxDias(nodo.tiendas.flatMap((t) => t.lineas));
  return (
    <li
      className={cn(
        "flex flex-col gap-1 rounded-lg border border-border/70 border-l-4 bg-card p-2 transition-colors duration-150 ease-out",
        estado === "todos" ? "border-l-emerald-500" : estado === "algunos" ? "border-l-amber-500" : "border-l-blue-500"
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 py-1 text-sm">
        <CheckboxTri
          estado={estado}
          onCambiar={(v) => onElegir(claves, v)}
          etiqueta={`Elegir todo ${nodo.grupoCliente}`}
          disabled={deshabilitado}
          className="accent-emerald-600"
        />
        <button
          type="button"
          onClick={onAbrir}
          aria-expanded={abierto}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          {abierto ? (
            <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-blue-500" strokeWidth={1.75} />
          ) : (
            <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-blue-500" strokeWidth={1.75} />
          )}
          <Users aria-hidden className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" strokeWidth={1.75} />
          <span className="truncate font-semibold text-foreground">{nodo.grupoCliente}</span>
        </button>
        <span className="flex items-center gap-3 text-xs text-muted-foreground">
          <span>
            <span className={cn(NUM, "font-semibold text-foreground")}>{entero(nodo.tiendas.length)}</span> tiendas
          </span>
          <span>
            <span className={cn(NUM, "font-semibold text-foreground")}>{entero(nodo.lineas)}</span> lín.
          </span>
          <span className={cn(NUM, "font-semibold", claseDias(dias))} title="Antigüedad del pedido más viejo">
            {dias === null ? "s/f" : `${entero(dias)} d`}
          </span>
          <span className={cn(NUM, "w-16 text-right font-semibold text-foreground")}>{entero(nodo.uniPend)} u.</span>
        </span>
      </div>
      {abierto && (
        <ul className="ml-4 flex flex-col">
          {nodo.tiendas.map((t) => {
            const clave = `${nodo.grupoCliente}\u0001${t.tienda}`;
            return (
              <NodoTiendaVista
                key={clave}
                nodo={t}
                elegidas={elegidas}
                onElegir={onElegir}
                abierta={tiendasAbiertas.has(clave)}
                onAbrir={() => onAbrirTienda(clave)}
                deshabilitado={deshabilitado}
              />
            );
          })}
        </ul>
      )}
    </li>
  );
}

/* ---------------- Árbol ---------------- */

/**
 * Selectores (tipo, modalidad B2B, marca, grupos de mercadería) y árbol grupo de clientes → tienda → líneas.
 * Las líneas elegidas siguen visibles en el árbol (tildadas) para poder quitarlas desde acá.
 */
export function ArbolLineas({
  modo,
  lineas,
  tipo,
  onTipo,
  modalidad,
  onModalidad,
  marcaId,
  onMarca,
  grupos,
  onGrupos,
  elegidas,
  onElegir,
  deshabilitado,
  accionSeleccion,
  selectorVista,
}: {
  /** "otras" = todas las marcas menos AWADA; "awada" = solo AWADA (marca fija). */
  modo: ModoGrt;
  lineas: readonly LineaGrt[];
  tipo: TipoGrt;
  onTipo: (t: TipoGrt) => void;
  modalidad: ModalidadB2b;
  onModalidad: (m: ModalidadB2b) => void;
  marcaId: string | null;
  onMarca: (id: string) => void;
  grupos: ReadonlySet<string>;
  onGrupos: (g: ReadonlySet<string>) => void;
  elegidas: ReadonlySet<string>;
  onElegir: (claves: string[], valor: boolean) => void;
  deshabilitado: boolean;
  /** Acción sobre los pedidos tildados (p. ej. "Mandar a revisión"); se muestra arriba del árbol. */
  accionSeleccion?: React.ReactNode;
  /** Selector Mercadería | Bolsas (solo en Pendientes); va arriba de "Tipo". */
  selectorVista?: React.ReactNode;
}) {
  const idTitulo = useId();
  const [gruposCerrados, setGruposCerrados] = useState<ReadonlySet<string>>(() => new Set());
  const [tiendasAbiertas, setTiendasAbiertas] = useState<ReadonlySet<string>>(() => new Set());

  const lista = useMemo(() => [...lineas], [lineas]);
  const { esPes, retira } = modalidad;
  const filtro = useMemo(() => filtroDeModalidad(tipo, { esPes, retira }), [tipo, esPes, retira]);
  const faltaModalidad = tipo === "B2B" && filtro === null;

  const esAwada = modo === "awada";
  const marcas = useMemo(
    () => (faltaModalidad ? [] : marcasDisponibles(lista, tipo, filtro, modo)),
    [lista, tipo, filtro, faltaModalidad, modo]
  );
  const marcaVigente = marcas.some((m) => m.marcaId === marcaId) ? marcaId : null;
  const gruposMerc = useMemo(
    () => (faltaModalidad ? [] : gruposDeMercaderia(lista, tipo, filtro, VACIO, modo)),
    [lista, tipo, filtro, faltaModalidad, modo]
  );
  const arbol = useMemo(() => {
    if (marcaVigente === null || faltaModalidad) return [];
    const visibles = lista.filter((l) => pasaFiltroGrupos(l, grupos));
    return armarArbol(visibles, tipo, marcaVigente, VACIO, filtro, modo);
  }, [lista, grupos, tipo, marcaVigente, filtro, faltaModalidad, modo]);

  const alternar = (set: ReadonlySet<string>, clave: string): ReadonlySet<string> => {
    const n = new Set(set);
    if (n.has(clave)) n.delete(clave);
    else n.add(clave);
    return n;
  };

  const todasLasTiendas = () => new Set(arbol.flatMap((g) => g.tiendas.map((t) => `${g.grupoCliente}\u0001${t.tienda}`)));

  return (
    <section
      aria-labelledby={idTitulo}
      className="flex min-w-0 flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card p-5 shadow-xs"
    >
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-blue-500/10 p-2 text-blue-600 dark:text-blue-400">
          <GitBranch aria-hidden className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <div className="min-w-0">
          <h2 id={idTitulo} className="text-base font-semibold tracking-tight text-foreground">
            Líneas pendientes
          </h2>
          <p className="text-sm text-muted-foreground">
            {esAwada
              ? "Plan de AWADA, de un solo tipo. Tildá grupos, tiendas o líneas para sumarlas al plan."
              : "Un plan es de una sola marca y un solo tipo. Tildá grupos, tiendas o líneas para sumarlas al plan."}
          </p>
        </div>
      </div>

      {selectorVista}

      <div className="flex flex-wrap items-end gap-4">
        <Segmentado<TipoGrt>
          etiqueta="Tipo"
          opciones={TIPOS_GRT.map((t) => ({ valor: t, texto: ETIQUETA_TIPO_GRT[t] }))}
          valor={tipo}
          onCambiar={onTipo}
          deshabilitado={deshabilitado}
        />
        {tipo === "B2B" && (
          <>
            <Segmentado<boolean>
              etiqueta="Pedidos PES"
              opciones={[
                { valor: true, texto: "PES" },
                { valor: false, texto: "No PES" },
              ]}
              valor={modalidad.esPes}
              onCambiar={(v) => onModalidad({ ...modalidad, esPes: v })}
              deshabilitado={deshabilitado}
            />
            <Segmentado<boolean>
              etiqueta="Entrega"
              opciones={[
                { valor: true, texto: "Retira" },
                { valor: false, texto: "Transporte" },
              ]}
              valor={modalidad.retira}
              onCambiar={(v) => onModalidad({ ...modalidad, retira: v })}
              deshabilitado={deshabilitado}
            />
          </>
        )}
      </div>

      {faltaModalidad ? (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-sm font-medium text-amber-800 dark:text-amber-300">
          Elegí PES / No PES y Retira / Transporte: un plan B2B es todo de una misma modalidad.
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <span className={ETIQUETA}>Marca</span>
            {marcas.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {esAwada ? `No hay líneas pendientes de ${MARCA_AWADA} de este tipo.` : "No hay líneas pendientes de este tipo."}
              </p>
            ) : esAwada ? (
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span className="inline-flex items-center gap-2 rounded-lg border border-amber-500/60 bg-amber-500/10 px-3 py-1.5 font-semibold text-amber-800 dark:text-amber-300">
                  {MARCA_AWADA}
                  <span className={cn(NUM, "rounded bg-amber-500/15 px-1 text-xs")}>{entero(marcas.reduce((s, m) => s + m.lineas, 0))}</span>
                </span>
                <span className="text-xs text-muted-foreground">Marca fija en este modo.</span>
              </p>
            ) : (
              <div role="radiogroup" aria-label="Marca" className="flex flex-wrap gap-2">
                {marcas.map((m) => {
                  const activa = m.marcaId === marcaVigente;
                  return (
                    <button
                      key={m.marcaId}
                      type="button"
                      role="radio"
                      aria-checked={activa}
                      disabled={deshabilitado}
                      onClick={() => onMarca(m.marcaId)}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-semibold transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60",
                        activa
                          ? "border-blue-500 bg-blue-500 text-white shadow-sm shadow-blue-500/30"
                          : "border-border bg-card text-foreground hover:border-blue-500/40 hover:bg-blue-500/5"
                      )}
                    >
                      {m.seller}
                      <span className={cn(NUM, "rounded px-1 text-xs", activa ? "bg-white/20" : "bg-blue-500/10 text-blue-700 dark:text-blue-300")}>
                        {entero(m.lineas)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {gruposMerc.length > 0 && (
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className={ETIQUETA}>Grupos de mercadería</span>
                <span className="text-xs text-muted-foreground">{grupos.size === 0 ? "(todos)" : `(${entero(grupos.size)} elegidos)`}</span>
                {grupos.size > 0 && (
                  <button
                    type="button"
                    onClick={() => onGrupos(new Set())}
                    disabled={deshabilitado}
                    className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-violet-700 hover:bg-violet-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:text-violet-300"
                  >
                    <FilterX aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Ver todos
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {gruposMerc.map((g) => {
                  const activo = grupos.has(g.grupo);
                  return (
                    <button
                      key={g.grupo}
                      type="button"
                      aria-pressed={activo}
                      disabled={deshabilitado}
                      onClick={() => onGrupos(alternar(grupos, g.grupo))}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 disabled:opacity-60",
                        activo
                          ? "border-violet-500 bg-violet-500 text-white"
                          : "border-violet-500/30 bg-violet-500/5 text-violet-700 hover:bg-violet-500/15 dark:text-violet-300"
                      )}
                    >
                      {g.grupo}
                      <span className={NUM}>{entero(g.lineas)}</span>
                    </button>
                  );
                })}
              </div>
              {!esAwada && <p className="text-xs text-muted-foreground">Las líneas de {SUBOLA_CAL_PERF} se muestran siempre.</p>}
            </div>
          )}

          {accionSeleccion}

          {marcaVigente === null ? (
            marcas.length > 0 && (
              <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-blue-500/30 px-6 py-10 text-center">
                <div className="rounded-xl bg-blue-500/10 p-3 text-blue-600 dark:text-blue-400">
                  <Users aria-hidden className="h-6 w-6" strokeWidth={1.75} />
                </div>
                <p className="text-sm text-muted-foreground">Elegí una marca para ver sus pedidos.</p>
              </div>
            )
          ) : arbol.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-10 text-center">
              <div className="rounded-xl bg-violet-500/10 p-3 text-violet-600 dark:text-violet-400">
                <Inbox aria-hidden className="h-6 w-6" strokeWidth={1.75} />
              </div>
              <p className="text-sm text-muted-foreground">No hay líneas con estos filtros.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setGruposCerrados(new Set());
                    setTiendasAbiertas(todasLasTiendas());
                  }}
                  className="rounded-md px-2 py-1 font-semibold text-blue-700 hover:bg-blue-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-blue-300"
                >
                  Expandir todo
                </button>
                <button
                  type="button"
                  onClick={() => setTiendasAbiertas(new Set())}
                  className="rounded-md px-2 py-1 font-semibold text-blue-700 hover:bg-blue-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-blue-300"
                >
                  Contraer tiendas
                </button>
              </div>
              <ul aria-label="Grupos de clientes" className="flex flex-col gap-2">
                {arbol.map((g) => (
                  <NodoGrupoVista
                    key={g.grupoCliente}
                    nodo={g}
                    elegidas={elegidas}
                    onElegir={onElegir}
                    tiendasAbiertas={tiendasAbiertas}
                    onAbrirTienda={(c) => setTiendasAbiertas((s) => alternar(s, c))}
                    abierto={!gruposCerrados.has(g.grupoCliente)}
                    onAbrir={() => setGruposCerrados((s) => alternar(s, g.grupoCliente))}
                    deshabilitado={deshabilitado}
                  />
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
