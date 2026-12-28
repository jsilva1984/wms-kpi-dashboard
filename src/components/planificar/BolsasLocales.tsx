"use client";

import { useId, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Inbox, Search, ShoppingBag, Store, Users } from "lucide-react";
import { CheckboxTri, INPUT_CLASS, type EstadoTri } from "@/components/admin/primitivas";
import { Segmentado } from "@/components/planificar/ArbolLineas";
import { entero, ETIQUETA, NUM, PILL, TONO } from "@/components/planificar/comunes";
import { agruparPorGrupoCliente, type LocalBolsas } from "@/lib/planificacion/grtBolsas";
import { claveLinea } from "@/lib/planificacion/grtReglas";
import { cn } from "@/lib/utils";
import { ETIQUETA_TIPO_GRT, MAX_LARGO_NOMBRE_OLA, TIPOS_GRT, type TipoGrt } from "@/schemas/planificacion/grt";

const normalizar = (v: string) =>
  v
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();

/** "2026-12-28" → "28/12/2026". */
const fechaCorta = (f: string | null) => (f === null ? "s/f" : f.split("-").reverse().join("/"));

function FilaLocal({
  local,
  elegido,
  onElegir,
  nombre,
  onNombre,
  deshabilitado,
}: {
  local: LocalBolsas;
  elegido: boolean;
  onElegir: (v: boolean) => void;
  nombre: string;
  onNombre: (v: string) => void;
  deshabilitado: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const idDetalle = useId();
  const vacio = nombre.trim() === "";
  const otrosGrupos = local.gruposCliente.slice(1);
  const Flecha = abierto ? ChevronDown : ChevronRight;
  return (
    <li
      className={cn(
        "@container rounded-lg border border-l-4 border-border/70 p-2 transition-colors duration-150 ease-out",
        elegido ? "border-l-emerald-500 bg-emerald-500/5" : "border-l-amber-500 bg-card"
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
        <input
          type="checkbox"
          checked={elegido}
          disabled={deshabilitado}
          onChange={(e) => onElegir(e.target.checked)}
          aria-label={`Elegir ${local.tiendaNombre} (${local.tienda})`}
          className="h-4 w-4 shrink-0 cursor-pointer rounded accent-emerald-600 disabled:cursor-not-allowed"
        />
        <button
          type="button"
          onClick={() => setAbierto((v) => !v)}
          aria-expanded={abierto}
          aria-controls={abierto ? idDetalle : undefined}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <Flecha aria-hidden className="h-4 w-4 shrink-0 text-blue-500" strokeWidth={1.75} />
          <Store aria-hidden className="h-3.5 w-3.5 shrink-0 text-teal-500" strokeWidth={1.75} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium text-foreground" title={local.tiendaNombre}>
              {local.tiendaNombre}
            </span>
            <span className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-muted-foreground">
              <span className={cn(NUM, "font-semibold text-teal-700 dark:text-teal-300")}>{local.tienda}</span>
              <span>· {local.seller} ·</span>
              <span>
                <span className={cn(NUM, "font-semibold text-foreground")}>{entero(local.pedidos)}</span>{" "}
                {local.pedidos === 1 ? "pedido" : "pedidos"}
              </span>
              {local.b2b && (
                <span className={cn(PILL, TONO.teal)}>
                  {local.b2b.esPes ? "PES" : "No PES"} · {local.b2b.retira ? "Retira" : "Transporte"}
                </span>
              )}
              {otrosGrupos.length > 0 && (
                <span className={cn(PILL, TONO.violet)} title="Tiene pedidos de más de un grupo de clientes">
                  También {otrosGrupos.join(", ")}
                </span>
              )}
            </span>
          </span>
        </button>
        <input
          value={nombre}
          onChange={(e) => onNombre(e.target.value)}
          maxLength={MAX_LARGO_NOMBRE_OLA}
          disabled={deshabilitado}
          aria-label={`Nombre de la ola de ${local.tiendaNombre} (${local.tienda})`}
          aria-invalid={vacio}
          placeholder="Nombre de la ola"
          autoComplete="off"
          className={cn(INPUT_CLASS, "order-last min-w-0 basis-full @xl:order-none @xl:basis-64", vacio && "border-rose-500 focus-visible:ring-rose-500")}
        />
        <span className={cn(NUM, "min-w-16 shrink-0 text-right font-semibold text-foreground")}>
          {entero(local.unidades)} <span className="text-xs font-normal text-muted-foreground">u.</span>
        </span>
      </div>
      {abierto && (
        <ul id={idDetalle} aria-label={`Líneas de ${local.tiendaNombre}`} className="mt-2 ml-6 flex flex-col border-l border-amber-500/30 pl-2">
          {local.lineas.map((l) => (
            <li key={claveLinea(l)} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1.5 text-sm">
              <span className={cn(NUM, "font-semibold break-all text-foreground")} title={l.nombrePedido}>
                {l.pedido}
              </span>
              <span className={cn(PILL, TONO.amber)}>{l.grupo}</span>
              {otrosGrupos.length > 0 && <span className="text-xs text-muted-foreground">{l.grupoCliente}</span>}
              <span className="ml-auto flex items-center gap-3">
                <span className={cn(NUM, "text-xs text-muted-foreground")}>{fechaCorta(l.fecha)}</span>
                <span className={cn(NUM, "min-w-14 text-right font-semibold text-foreground")}>
                  {entero(l.uniPend)} <span className="text-xs font-normal text-muted-foreground">u.</span>
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** Columna izquierda de Bolsas: filtros y una fila por local (= un plan = una ola). */
export function BolsasLocales({
  locales,
  tipo,
  onTipo,
  selectorVista,
  elegidas,
  onElegir,
  nombreDe,
  onNombre,
  deshabilitado,
}: {
  locales: readonly LocalBolsas[];
  tipo: TipoGrt;
  onTipo: (t: TipoGrt) => void;
  selectorVista: React.ReactNode;
  /** Claves de los locales elegidos. */
  elegidas: ReadonlySet<string>;
  onElegir: (claves: string[], valor: boolean) => void;
  nombreDe: (l: LocalBolsas) => string;
  onNombre: (clave: string, nombre: string) => void;
  deshabilitado: boolean;
}) {
  const idTitulo = useId();
  const idBuscar = useId();
  const [marcaSel, setMarcaSel] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const marcas = useMemo(() => {
    const m = new Map<string, { marcaId: string; seller: string; locales: number }>();
    for (const l of locales) {
      const actual = m.get(l.marcaId);
      if (actual) actual.locales++;
      else m.set(l.marcaId, { marcaId: l.marcaId, seller: l.seller, locales: 1 });
    }
    return [...m.values()].sort((a, b) => b.locales - a.locales || a.seller.localeCompare(b.seller));
  }, [locales]);
  const marca = marcas.length > 1 && marcas.some((m) => m.marcaId === marcaSel) ? marcaSel : null;

  const visibles = useMemo(() => {
    const t = normalizar(q);
    return locales.filter(
      (l) =>
        (marca === null || l.marcaId === marca) &&
        (t === "" ||
          normalizar(l.tiendaNombre).includes(t) ||
          normalizar(l.tienda).includes(t) ||
          l.lineas.some((x) => normalizar(x.pedido).includes(t)))
    );
  }, [locales, marca, q]);

  const grupos = useMemo(() => agruparPorGrupoCliente(visibles), [visibles]);

  const elegidosVisibles = visibles.filter((l) => elegidas.has(l.clave)).length;
  const elegidosOcultos = locales.filter((l) => elegidas.has(l.clave)).length - elegidosVisibles;
  const estadoTodos: EstadoTri = elegidosVisibles === 0 ? "ninguno" : elegidosVisibles === visibles.length ? "todos" : "algunos";
  const chips = [
    { marcaId: null, seller: "Todas", locales: locales.length },
    ...marcas,
  ];

  return (
    <section
      aria-labelledby={idTitulo}
      className="flex min-w-0 flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-amber-500 bg-card p-5 shadow-xs"
    >
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-amber-500/10 p-2 text-amber-600 dark:text-amber-400">
          <ShoppingBag aria-hidden className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <div className="min-w-0">
          <h2 id={idTitulo} className="text-base font-semibold tracking-tight text-foreground">
            Líneas pendientes
          </h2>
          <p className="text-sm text-muted-foreground">Una fila es un local y una oleada.</p>
        </div>
      </div>

      {/* El fieldset bloquea también el selector de vista mientras se cierran las olas. */}
      <fieldset disabled={deshabilitado} className="flex min-w-0 flex-col gap-4">
        {selectorVista}
        <Segmentado<TipoGrt>
          etiqueta="Tipo"
          opciones={TIPOS_GRT.map((t) => ({ valor: t, texto: ETIQUETA_TIPO_GRT[t] }))}
          valor={tipo}
          onCambiar={onTipo}
          deshabilitado={deshabilitado}
        />
      </fieldset>

      {locales.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-10 text-center">
          <div className="rounded-xl bg-amber-500/10 p-3 text-amber-600 dark:text-amber-400">
            <Inbox aria-hidden className="h-6 w-6" strokeWidth={1.75} />
          </div>
          <p className="text-sm text-muted-foreground">No hay bolsas pendientes de {ETIQUETA_TIPO_GRT[tipo]}.</p>
        </div>
      ) : (
        <>
          {marcas.length > 1 && (
            <div className="flex flex-col gap-1">
              <span className={ETIQUETA}>Marca</span>
              <div role="radiogroup" aria-label="Marca" className="flex flex-wrap gap-2">
                {chips.map((m) => {
                  const activa = m.marcaId === marca;
                  return (
                    <button
                      key={m.marcaId ?? "todas"}
                      type="button"
                      role="radio"
                      aria-checked={activa}
                      onClick={() => setMarcaSel(m.marcaId)}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-semibold transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500",
                        activa
                          ? "border-blue-500 bg-blue-500 text-white shadow-sm shadow-blue-500/30"
                          : "border-border bg-card text-foreground hover:border-blue-500/40 hover:bg-blue-500/5"
                      )}
                    >
                      {m.seller}
                      <span className={cn(NUM, "rounded px-1 text-xs", activa ? "bg-white/20" : "bg-blue-500/10 text-blue-700 dark:text-blue-300")}>
                        {entero(m.locales)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor={idBuscar} className={ETIQUETA}>
              Buscar
            </label>
            <div className="relative">
              <Search aria-hidden strokeWidth={1.75} className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-blue-500" />
              <input
                id={idBuscar}
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Local, código o pedido"
                autoComplete="off"
                className={cn(INPUT_CLASS, "pl-9")}
              />
            </div>
          </div>

          {visibles.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-10 text-center">
              <div className="rounded-xl bg-violet-500/10 p-3 text-violet-600 dark:text-violet-400">
                <Inbox aria-hidden className="h-6 w-6" strokeWidth={1.75} />
              </div>
              <p className="text-sm text-muted-foreground">No hay locales con estos filtros.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <label className="inline-flex w-fit cursor-pointer items-center gap-2 px-2 text-sm font-medium text-foreground">
                <CheckboxTri
                  estado={estadoTodos}
                  onCambiar={(v) =>
                    onElegir(
                      visibles.map((l) => l.clave),
                      v
                    )
                  }
                  etiqueta="Elegir todos los locales"
                  disabled={deshabilitado}
                  className="accent-emerald-600"
                />
                <span>
                  Elegir todos los locales (<span className={NUM}>{entero(visibles.length)}</span>)
                </span>
              </label>
              {grupos.map((g) => (
                <div key={g.grupoCliente} className="flex flex-col gap-2 pt-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-blue-500/30 px-2 pb-1.5 text-sm">
                    <h3 className="flex min-w-0 flex-1 items-center gap-1.5 font-semibold text-foreground">
                      <Users aria-hidden className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" strokeWidth={1.75} />
                      <span className="truncate" title={g.grupoCliente}>
                        {g.grupoCliente}
                      </span>
                    </h3>
                    <span className="text-xs text-muted-foreground">
                      <span className={cn(NUM, "font-semibold text-foreground")}>{entero(g.locales.length)}</span>{" "}
                      {g.locales.length === 1 ? "local" : "locales"} ·{" "}
                      <span className={cn(NUM, "font-semibold text-foreground")}>{entero(g.unidades)}</span> u.
                    </span>
                  </div>
                  <ul aria-label={`Locales con bolsas de ${g.grupoCliente}`} className="flex flex-col gap-2">
                    {g.locales.map((l) => (
                      <FilaLocal
                        key={l.clave}
                        local={l}
                        elegido={elegidas.has(l.clave)}
                        onElegir={(v) => onElegir([l.clave], v)}
                        nombre={nombreDe(l)}
                        onNombre={(n) => onNombre(l.clave, n)}
                        deshabilitado={deshabilitado}
                      />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
          {elegidosOcultos > 0 && (
            <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
              Hay <span className={NUM}>{entero(elegidosOcultos)}</span> {elegidosOcultos === 1 ? "local elegido" : "locales elegidos"} fuera de
              este filtro.
            </p>
          )}
        </>
      )}
    </section>
  );
}
