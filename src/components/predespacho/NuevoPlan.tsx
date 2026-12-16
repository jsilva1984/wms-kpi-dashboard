"use client";

import { useId, useMemo, useRef, useState } from "react";
import { ClipboardList, Loader2, Save, Search, ShieldCheck, X } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, INPUT_CLASS } from "@/components/admin/primitivas";
import {
  CHIP_BLUE,
  diaHoraCorta,
  entero,
  localesDistintos,
  NUM,
  PILL,
  pillValidacion,
} from "@/components/predespacho/comunes";
import { SelectorReparto, TextoCreados } from "@/components/predespacho/OpcionesPlan";
import { useBuscarClientes, useCrearPlan, useValidar } from "@/hooks/queries/usePredespacho";
import { parsearContenedores } from "@/lib/predespacho/logica";
import { cn } from "@/lib/utils";
import {
  MAX_DESPACHO,
  MAX_POR_PLAN,
  VALIDACION_INCLUIBLE,
  ValidarBodySchema,
  type ClienteWms,
  type ContenedorValidado,
  type OrigenPredespacho,
} from "@/schemas/predespacho/predespacho";

const ETIQUETA = "text-xs font-semibold tracking-wide text-muted-foreground uppercase";
const MAX_CONTENEDORES = MAX_POR_PLAN;
const contenedorValido = (c: string) => ValidarBodySchema.shape.contenedores.element.safeParse(c).success;

/**
 * Resultado de una validación, atado a los contenedores y el cliente con que se pidió.
 * `conLocales`: despacho (el resumen cuenta locales distintos).
 */
type Validacion = { clave: string; codigoDestino: string; filas: ContenedorValidado[]; conLocales?: boolean };

const claveDe = (contenedores: readonly string[], cliente: ClienteWms | null) =>
  `${cliente?.clienteId ?? "-"}|${contenedores.join(",")}`;

/* ---------------- Buscador de cliente ---------------- */

function BuscadorCliente({
  cliente,
  onElegir,
  deshabilitado,
}: {
  cliente: ClienteWms | null;
  onElegir: (c: ClienteWms | null) => void;
  deshabilitado: boolean;
}) {
  const [q, setQ] = useState("");
  const { clientes, buscando, error, habilitado, escribiendo } = useBuscarClientes(cliente ? "" : q);
  const id = useId();
  const idLista = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  if (cliente) {
    return (
      <div className="flex flex-col gap-1">
        <span id={id} className={ETIQUETA}>
          Cliente destino
        </span>
        <div
          aria-labelledby={id}
          className="flex h-10 items-center gap-2 rounded-lg border border-teal-500/50 bg-teal-500/10 px-3 text-sm"
        >
          <span className={cn(NUM, "font-semibold text-teal-700 dark:text-teal-300")}>{cliente.codigo}</span>
          <span className="min-w-0 flex-1 truncate text-foreground">{cliente.nombre}</span>
          <button
            type="button"
            onClick={() => {
              onElegir(null);
              setQ("");
              requestAnimationFrame(() => inputRef.current?.focus());
            }}
            disabled={deshabilitado}
            aria-label={`Cambiar cliente destino (${cliente.codigo})`}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-teal-700 transition-colors duration-150 ease-out hover:bg-teal-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-60 dark:text-teal-300"
          >
            <X aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
            Cambiar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={ETIQUETA}>
        Cliente destino
      </label>
      <div className="relative">
        <Search
          aria-hidden
          strokeWidth={1.75}
          className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-teal-500"
        />
        <input
          ref={inputRef}
          id={id}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Código o nombre (mín. 2 letras)"
          autoComplete="off"
          aria-controls={habilitado ? idLista : undefined}
          className={cn(INPUT_CLASS, "pl-9")}
          disabled={deshabilitado}
        />
      </div>
      {habilitado && (
        <div id={idLista} className="rounded-lg border border-border" aria-live="polite">
          {buscando && clientes.length === 0 ? (
            <p className="flex items-center gap-2 px-3 py-2.5 text-xs text-muted-foreground">
              <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin text-teal-500" strokeWidth={1.75} />
              Buscando…
            </p>
          ) : error ? (
            <p className="px-3 py-2.5 text-xs text-rose-600 dark:text-rose-400">{error.message}</p>
          ) : clientes.length === 0 ? (
            <p className="px-3 py-2.5 text-xs text-muted-foreground">
              {escribiendo ? "Buscando…" : "Sin coincidencias en los clientes del WMS."}
            </p>
          ) : (
            <ul aria-label="Clientes del WMS" className={cn("max-h-56 overflow-y-auto", buscando && "opacity-70")}>
              {clientes.map((c) => (
                <li key={c.clienteId}>
                  <button
                    type="button"
                    onClick={() => {
                      onElegir(c);
                      setQ("");
                    }}
                    disabled={deshabilitado}
                    className="flex w-full items-center gap-2 border-b border-border/60 px-3 py-2 text-left text-sm transition-colors duration-150 ease-out last:border-b-0 hover:bg-teal-500/5 focus-visible:bg-teal-500/10 focus-visible:outline-none"
                  >
                    <span className={cn(NUM, "w-16 shrink-0 font-semibold text-teal-600 dark:text-teal-400")}>
                      {c.codigo}
                    </span>
                    <span aria-hidden className="text-muted-foreground">
                      ·
                    </span>
                    <span className="min-w-0 flex-1 truncate text-foreground">{c.nombre}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- Tabla de validación ---------------- */

function TablaValidacion({
  validacion,
  etiquetaCliente = "Cliente en el WMS",
}: {
  validacion: Validacion;
  etiquetaCliente?: string;
}) {
  const incluibles = validacion.filas.filter((c) => VALIDACION_INCLUIBLE[c.validacion]);
  const incluidos = incluibles.length;
  const afuera = validacion.filas.length - incluidos;
  const locales = validacion.conLocales ? localesDistintos(incluibles).length : null;
  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" role="status">
        <span className="font-medium text-emerald-700 dark:text-emerald-300">
          <span className={cn(NUM, "font-semibold")}>{entero(incluidos)}</span> se incluyen
        </span>
        <span aria-hidden className="text-muted-foreground">
          ·
        </span>
        <span className={cn("font-medium", afuera > 0 ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>
          <span className={cn(NUM, "font-semibold")}>{entero(afuera)}</span> quedan afuera
        </span>
        {locales !== null && (
          <>
            <span aria-hidden className="text-muted-foreground">
              ·
            </span>
            <span className="font-medium text-blue-700 dark:text-blue-300">
              <span className={cn(NUM, "font-semibold")}>{entero(locales)}</span>{" "}
              {locales === 1 ? "local" : "locales"}
            </span>
          </>
        )}
      </p>
      <div className="max-h-80 overflow-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <caption className="sr-only">Validación de contenedores en el WMS</caption>
          <thead className="sticky top-0 bg-muted text-left text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            <tr>
              <th scope="col" className="px-3 py-2">
                Contenedor
              </th>
              <th scope="col" className="px-3 py-2">
                {etiquetaCliente}
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                Uds.
              </th>
              <th scope="col" className="px-3 py-2">
                Validación
              </th>
            </tr>
          </thead>
          <tbody>
            {validacion.filas.map((c) => {
              const pill = pillValidacion(c, validacion.codigoDestino);
              const incluible = VALIDACION_INCLUIBLE[c.validacion];
              return (
                <tr key={c.contenedor} className={cn("border-t border-border/60", !incluible && "bg-muted/30")}>
                  <td className={cn(NUM, "px-3 py-2 font-semibold text-foreground")}>{c.contenedor}</td>
                  <td className="max-w-xs truncate px-3 py-2 text-muted-foreground" title={c.clienteActual ?? undefined}>
                    {c.clienteActual ?? "—"}
                  </td>
                  <td className={cn(NUM, "px-3 py-2 text-right text-foreground")}>
                    {c.unidades === null ? "—" : entero(c.unidades)}
                  </td>
                  <td className="px-3 py-2">
                    <span className={cn(PILL, pill.clase)}>{pill.texto}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------------- Nuevo plan ---------------- */

/**
 * Arma un plan. remanentes: contenedores pegados + cliente destino → validar → guardar.
 * despacho: contenedores pegados (cada uno con su local en el WMS) → validar → guardar plan(es).
 */
export function NuevoPlan({
  origen = "remanentes",
  deshabilitado = false,
}: {
  origen?: OrigenPredespacho;
  deshabilitado?: boolean;
}) {
  return origen === "despacho" ? (
    <NuevoPlanDespacho deshabilitado={deshabilitado} />
  ) : (
    <NuevoPlanRemanentes deshabilitado={deshabilitado} />
  );
}

/** Remanentes: contenedores pegados + cliente destino → validar en el WMS → guardar. */
function NuevoPlanRemanentes({ deshabilitado }: { deshabilitado: boolean }) {
  const [texto, setTexto] = useState("");
  const [cliente, setCliente] = useState<ClienteWms | null>(null);
  const [nombre, setNombre] = useState("");
  const [validacion, setValidacion] = useState<Validacion | null>(null);
  const validar = useValidar("remanentes");
  const crear = useCrearPlan("remanentes");
  const idTexto = useId();
  const idNombre = useId();
  const idAyuda = useId();

  const contenedores = useMemo(() => parsearContenedores(texto), [texto]);
  const invalidos = useMemo(() => contenedores.filter((c) => !contenedorValido(c)), [contenedores]);
  const clave = claveDe(contenedores, cliente);
  // Si cambian contenedores o cliente después de validar, la validación queda vieja.
  const vigente = validacion !== null && validacion.clave === clave ? validacion : null;
  const incluibles = vigente ? vigente.filas.filter((c) => VALIDACION_INCLUIBLE[c.validacion]) : [];

  const ocupado = deshabilitado || validar.isPending || crear.isPending;
  const demasiados = contenedores.length > MAX_CONTENEDORES;
  const puedeValidar =
    !ocupado && cliente !== null && contenedores.length > 0 && invalidos.length === 0 && !demasiados;
  const puedeGuardar = !ocupado && vigente !== null && incluibles.length > 0 && nombre.trim() !== "";

  const elegirCliente = (c: ClienteWms | null) => {
    setCliente(c);
    if (c) setNombre(`${c.codigo} ${c.nombre}`);
  };

  const onValidar = () => {
    if (!puedeValidar || cliente === null) return;
    crear.reset();
    const claveEnviada = clave;
    const codigoDestino = cliente.codigo;
    validar.mutate(
      { contenedores, clienteId: cliente.clienteId },
      { onSuccess: (r) => setValidacion({ clave: claveEnviada, codigoDestino, filas: r.contenedores }) }
    );
  };

  const limpiar = () => {
    setTexto("");
    setCliente(null);
    setNombre("");
    setValidacion(null);
    validar.reset();
  };

  const onGuardar = () => {
    if (!puedeGuardar || cliente === null) return;
    crear.mutate(
      { nombre: nombre.trim(), clienteId: cliente.clienteId, contenedores: incluibles.map((c) => c.contenedor) },
      { onSuccess: limpiar }
    );
  };

  return (
    <section
      aria-labelledby={`${idTexto}-titulo`}
      className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-teal-500 bg-card p-5 shadow-xs"
    >
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-teal-500/10 p-2 text-teal-600 dark:text-teal-400">
          <ClipboardList aria-hidden className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <div className="min-w-0">
          <h2 id={`${idTexto}-titulo`} className="text-base font-semibold tracking-tight text-foreground">
            Nuevo plan
          </h2>
          <p className="text-sm text-muted-foreground">
            Pegá los contenedores preparados, elegí el local destino y validalos contra el Pre despacho del WMS.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={idTexto} className={ETIQUETA}>
            Contenedores preparados (pegá uno por línea)
          </label>
          <textarea
            id={idTexto}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={8}
            spellCheck={false}
            placeholder={"CI1332764\nCI1332765"}
            aria-describedby={idAyuda}
            aria-invalid={invalidos.length > 0 || demasiados}
            disabled={ocupado}
            className={cn(
              INPUT_CLASS,
              NUM,
              "h-auto min-h-40 resize-y py-2 uppercase",
              (invalidos.length > 0 || demasiados) && "border-rose-500 focus-visible:border-rose-500"
            )}
          />
          <p id={idAyuda} className="text-xs text-muted-foreground">
            {contenedores.length === 0 ? (
              "Todavía no pegaste contenedores."
            ) : (
              <>
                Se {contenedores.length === 1 ? "leyó" : "leyeron"}{" "}
                <span className={cn(NUM, "font-semibold text-teal-600 dark:text-teal-400")}>
                  {entero(contenedores.length)}
                </span>{" "}
                {contenedores.length === 1 ? "contenedor" : "contenedores"} (sin repetidos).
              </>
            )}
          </p>
          {invalidos.length > 0 && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">
              {invalidos.length === 1 ? "Contenedor inválido" : "Contenedores inválidos"} (ej. CI1332764):{" "}
              <span className={NUM}>{invalidos.slice(0, 8).join(", ")}</span>
              {invalidos.length > 8 && ` y ${entero(invalidos.length - 8)} más`}.
            </p>
          )}
          {demasiados && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">
              Máximo <span className={NUM}>{MAX_CONTENEDORES}</span> contenedores por plan.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <BuscadorCliente cliente={cliente} onElegir={elegirCliente} deshabilitado={ocupado} />
          <div className="flex flex-col gap-1">
            <label htmlFor={idNombre} className={ETIQUETA}>
              Nombre del plan
            </label>
            <input
              id={idNombre}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              maxLength={120}
              placeholder="Se completa al elegir el cliente"
              disabled={ocupado}
              className={INPUT_CLASS}
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onValidar}
          disabled={!puedeValidar}
          aria-busy={validar.isPending}
          className={BOTON_PRIMARIO}
        >
          {validar.isPending ? (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <ShieldCheck aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          )}
          {validar.isPending ? "Validando en el WMS…" : "Validar"}
        </button>
        <button
          type="button"
          onClick={onGuardar}
          disabled={!puedeGuardar}
          aria-busy={crear.isPending}
          title={vigente === null ? "Validá los contenedores antes de guardar" : undefined}
          className={cn(
            BOTON_SECUNDARIO,
            "border-teal-500/50 text-teal-700 hover:border-teal-500 hover:bg-teal-500/10 dark:text-teal-300"
          )}
        >
          {crear.isPending ? (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <Save aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          )}
          {crear.isPending ? "Guardando…" : "Guardar plan"}
          {!crear.isPending && incluibles.length > 0 && (
            <span className={cn(PILL, CHIP_BLUE, NUM)}>{entero(incluibles.length)}</span>
          )}
        </button>
        {(texto !== "" || cliente !== null || nombre !== "") && (
          <button type="button" onClick={limpiar} disabled={ocupado} className={BOTON_SECUNDARIO}>
            <X aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            Limpiar
          </button>
        )}
        {validacion !== null && vigente === null && !validar.isPending && (
          <p className="text-xs font-medium text-amber-700 dark:text-amber-300" role="status">
            Cambiaron los contenedores o el cliente: validá de nuevo.
          </p>
        )}
      </div>

      {validar.error && (
        <Aviso tono="rose" role="alert" onCerrar={() => validar.reset()}>
          {validar.error.message}
        </Aviso>
      )}
      {crear.error && (
        <Aviso tono="rose" role="alert" onCerrar={() => crear.reset()}>
          {crear.error.message}
        </Aviso>
      )}
      {crear.isSuccess && !vigente && (
        <Aviso tono="emerald" role="status" onCerrar={() => crear.reset()}>
          Plan guardado. Ya figura en los planes pendientes.
        </Aviso>
      )}

      {vigente && <TablaValidacion validacion={vigente} />}
    </section>
  );
}

/* ---------------- Nuevo plan · Despacho ---------------- */

const nombreDespachoPorDefecto = () => `Despacho ${diaHoraCorta()}`;

/**
 * Despacho: sin cliente a elegir. Cada contenedor ya tiene su local en el WMS y nunca se reasigna.
 * Hasta MAX_DESPACHO contenedores: el servidor los divide de a MAX_POR_PLAN (o uno por local).
 */
function NuevoPlanDespacho({ deshabilitado }: { deshabilitado: boolean }) {
  const [texto, setTexto] = useState("");
  const [nombre, setNombre] = useState(nombreDespachoPorDefecto);
  const [porLocal, setPorLocal] = useState(false);
  const [validacion, setValidacion] = useState<Validacion | null>(null);
  const validar = useValidar("despacho");
  const crear = useCrearPlan("despacho");
  const idTexto = useId();
  const idNombre = useId();
  const idAyuda = useId();

  const contenedores = useMemo(() => parsearContenedores(texto), [texto]);
  const invalidos = useMemo(() => contenedores.filter((c) => !contenedorValido(c)), [contenedores]);
  const clave = claveDe(contenedores, null);
  // Si cambian los contenedores después de validar, la validación queda vieja.
  const vigente = validacion !== null && validacion.clave === clave ? validacion : null;
  const incluibles = vigente ? vigente.filas.filter((c) => VALIDACION_INCLUIBLE[c.validacion]) : [];

  const ocupado = deshabilitado || validar.isPending || crear.isPending;
  const demasiados = contenedores.length > MAX_DESPACHO;
  const puedeValidar = !ocupado && contenedores.length > 0 && invalidos.length === 0 && !demasiados;
  const puedeGuardar = !ocupado && vigente !== null && incluibles.length > 0 && nombre.trim() !== "";

  const onValidar = () => {
    if (!puedeValidar) return;
    crear.reset();
    const claveEnviada = clave;
    validar.mutate(
      { contenedores },
      {
        onSuccess: (r) =>
          setValidacion({ clave: claveEnviada, codigoDestino: "", filas: r.contenedores, conLocales: true }),
      }
    );
  };

  const limpiar = () => {
    setTexto("");
    setNombre(nombreDespachoPorDefecto());
    setPorLocal(false);
    setValidacion(null);
    validar.reset();
  };

  const onGuardar = () => {
    if (!puedeGuardar) return;
    crear.mutate(
      { nombre: nombre.trim(), contenedores: incluibles.map((c) => c.contenedor), porLocal },
      { onSuccess: limpiar }
    );
  };

  return (
    <section
      aria-labelledby={`${idTexto}-titulo`}
      className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-5 shadow-xs"
    >
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-violet-500/10 p-2 text-violet-600 dark:text-violet-400">
          <ClipboardList aria-hidden className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <div className="min-w-0">
          <h2 id={`${idTexto}-titulo`} className="text-base font-semibold tracking-tight text-foreground">
            Nuevo plan
          </h2>
          <p className="text-sm text-muted-foreground">
            Pegá los contenedores preparados y validalos contra el Pre despacho del WMS. Cada uno se despacha al local
            que ya tiene asignado en el WMS (no se reasigna).
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={idTexto} className={ETIQUETA}>
            Contenedores preparados (pegá uno por línea)
          </label>
          <textarea
            id={idTexto}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={8}
            spellCheck={false}
            placeholder={"CI1332764\nCI1332765"}
            aria-describedby={idAyuda}
            aria-invalid={invalidos.length > 0 || demasiados}
            disabled={ocupado}
            className={cn(
              INPUT_CLASS,
              NUM,
              "h-auto min-h-40 resize-y py-2 uppercase",
              (invalidos.length > 0 || demasiados) && "border-rose-500 focus-visible:border-rose-500"
            )}
          />
          <p id={idAyuda} className="text-xs text-muted-foreground">
            {contenedores.length === 0 ? (
              <>
                Todavía no pegaste contenedores (hasta <span className={NUM}>{entero(MAX_DESPACHO)}</span>).
              </>
            ) : (
              <>
                Se {contenedores.length === 1 ? "leyó" : "leyeron"}{" "}
                <span className={cn(NUM, "font-semibold text-violet-600 dark:text-violet-400")}>
                  {entero(contenedores.length)}
                </span>{" "}
                {contenedores.length === 1 ? "contenedor" : "contenedores"} (sin repetidos).
              </>
            )}
          </p>
          {invalidos.length > 0 && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">
              {invalidos.length === 1 ? "Contenedor inválido" : "Contenedores inválidos"} (ej. CI1332764):{" "}
              <span className={NUM}>{invalidos.slice(0, 8).join(", ")}</span>
              {invalidos.length > 8 && ` y ${entero(invalidos.length - 8)} más`}.
            </p>
          )}
          {demasiados && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">
              Máximo <span className={NUM}>{entero(MAX_DESPACHO)}</span> contenedores.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor={idNombre} className={ETIQUETA}>
              Nombre del plan
            </label>
            <input
              id={idNombre}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              maxLength={100}
              disabled={ocupado}
              className={INPUT_CLASS}
            />
          </div>
          <SelectorReparto porLocal={porLocal} onCambiar={setPorLocal} deshabilitado={ocupado} />
          {incluibles.length > MAX_POR_PLAN && !porLocal && (
            <p className="text-xs text-muted-foreground">
              Más de <span className={NUM}>{entero(MAX_POR_PLAN)}</span> contenedores: se guardan en varios planes de
              hasta <span className={NUM}>{entero(MAX_POR_PLAN)}</span>.
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onValidar}
          disabled={!puedeValidar}
          aria-busy={validar.isPending}
          className={BOTON_PRIMARIO}
        >
          {validar.isPending ? (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <ShieldCheck aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          )}
          {validar.isPending ? "Validando en el WMS…" : "Validar"}
        </button>
        <button
          type="button"
          onClick={onGuardar}
          disabled={!puedeGuardar}
          aria-busy={crear.isPending}
          title={vigente === null ? "Validá los contenedores antes de guardar" : undefined}
          className={cn(
            BOTON_SECUNDARIO,
            "border-violet-500/50 text-violet-700 hover:border-violet-500 hover:bg-violet-500/10 dark:text-violet-300"
          )}
        >
          {crear.isPending ? (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <Save aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          )}
          {crear.isPending ? "Guardando…" : "Guardar plan(es)"}
          {!crear.isPending && incluibles.length > 0 && (
            <span className={cn(PILL, CHIP_BLUE, NUM)}>{entero(incluibles.length)}</span>
          )}
        </button>
        {texto !== "" && (
          <button type="button" onClick={limpiar} disabled={ocupado} className={BOTON_SECUNDARIO}>
            <X aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            Limpiar
          </button>
        )}
        {validacion !== null && vigente === null && !validar.isPending && (
          <p className="text-xs font-medium text-amber-700 dark:text-amber-300" role="status">
            Cambiaron los contenedores: validá de nuevo.
          </p>
        )}
      </div>

      {validar.error && (
        <Aviso tono="rose" role="alert" onCerrar={() => validar.reset()}>
          {validar.error.message}
        </Aviso>
      )}
      {crear.error && (
        <Aviso tono="rose" role="alert" onCerrar={() => crear.reset()}>
          {crear.error.message}
        </Aviso>
      )}
      {crear.data && !vigente && (
        <Aviso
          tono={crear.data.excluidos.length > 0 ? "amber" : "emerald"}
          role="status"
          onCerrar={() => crear.reset()}
        >
          <TextoCreados respuesta={crear.data} /> Ya figuran en los planes pendientes.
        </Aviso>
      )}

      {vigente && <TablaValidacion validacion={vigente} etiquetaCliente="Local en el WMS" />}
    </section>
  );
}
