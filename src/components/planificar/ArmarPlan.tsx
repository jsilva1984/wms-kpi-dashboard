"use client";

import { useId, useMemo, useState } from "react";
import { Layers, Loader2, Lock, MousePointerClick, Package, PackageCheck, Search, Trash2, X } from "lucide-react";
import { Aviso, INPUT_CLASS } from "@/components/admin/primitivas";
import type { NotificacionNueva } from "@/components/planificar/CabeceraLectura";
import { entero, ETIQUETA, NUM, PILL, TONO } from "@/components/planificar/comunes";
import { useCerrarPlan, useOpcionesGrt, type CerrarPlanEntrada } from "@/hooks/queries/usePlanificar";
import {
  dividirEnTandas,
  nombreDeOla,
  nombreDeTanda,
  nombresSugeridosDePlan,
  olasDelPlan,
  resumenPlan,
  type FiltroB2b,
  type Tanda,
} from "@/lib/planificacion/grtReglas";
import { cn } from "@/lib/utils";
import {
  CerrarPlanBodySchema,
  ETIQUETA_TIPO_GRT,
  MAX_LARGO_NOMBRE_OLA,
  MAX_LINEAS_POR_PLAN,
  MAX_UNIDADES_POR_OLA,
  MIN_UNIDADES_RESTO_POR_DEFECTO,
  SUBOLA_CAL_PERF,
  type LineaGrt,
  type OpcionesGrtResponse,
  type TipoGrt,
} from "@/schemas/planificacion/grt";

const BOTON_CERRAR =
  "inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3.5 text-sm font-semibold text-white shadow-sm shadow-emerald-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-50";

type Picker = OpcionesGrtResponse["pickers"][number];

type Modo = "tandas" | "unico";

type ResultadoOlas = ReturnType<typeof olasDelPlan<LineaGrt>>;
type OlaPlan = Extract<ResultadoOlas, { ok: true }>["olas"][number];

/** Colores por tanda (clases literales para Tailwind v4), ciclando. */
const COLOR_TANDA = [
  { barra: "bg-blue-500", borde: "border-l-blue-500", texto: "text-blue-600 dark:text-blue-400" },
  { barra: "bg-violet-500", borde: "border-l-violet-500", texto: "text-violet-600 dark:text-violet-400" },
  { barra: "bg-teal-500", borde: "border-l-teal-500", texto: "text-teal-600 dark:text-teal-400" },
  { barra: "bg-amber-500", borde: "border-l-amber-500", texto: "text-amber-600 dark:text-amber-400" },
  { barra: "bg-rose-500", borde: "border-l-rose-500", texto: "text-rose-600 dark:text-rose-400" },
] as const;

const colorTanda = (numero: number) => COLOR_TANDA[(numero - 1) % COLOR_TANDA.length];

const esOlaCalPerf = (ola: string) => ola.startsWith(SUBOLA_CAL_PERF);

/** Entero de un input, acotado a 1..MAX_UNIDADES_POR_OLA; vacío o inválido → `porDefecto`. */
function unidadesDeInput(texto: string, porDefecto: number): number {
  const n = Number.parseInt(texto, 10);
  if (!Number.isFinite(n)) return porDefecto;
  return Math.min(MAX_UNIDADES_POR_OLA, Math.max(1, n));
}

/** Lista de olas del WMS de un plan (o de una tanda) con el nombre con que se mandan. */
function ListaOlas({ olas, nombres }: { olas: readonly OlaPlan[]; nombres: { nombre: string; nombreCalPerf: string | null } }) {
  return (
    <ul className="flex flex-col divide-y divide-border/60 rounded-lg border border-border/70">
      {olas.map((o) => (
        <li key={o.ola} className="flex items-center gap-2 px-3 py-2 text-sm">
          <span className={cn(PILL, esOlaCalPerf(o.ola) ? TONO.violet : TONO.blue)}>{o.ola}</span>
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{nombreDeOla(nombres, o.ola) || "—"}</span>
          <span className="text-xs text-muted-foreground">
            <span className={cn(NUM, "font-semibold text-foreground")}>{entero(o.lineas.length)}</span> lín.
          </span>
          <span className={cn(NUM, "w-16 text-right text-sm font-semibold text-foreground")}>{entero(o.unidades)} u.</span>
        </li>
      ))}
    </ul>
  );
}

/* ---------------- Picker (combobox con búsqueda) ---------------- */

function SelectorPicker({
  pickers,
  valor,
  onCambiar,
  deshabilitado,
}: {
  pickers: readonly Picker[];
  valor: Picker | null;
  onCambiar: (p: Picker | null) => void;
  deshabilitado: boolean;
}) {
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState(false);
  const id = useId();
  const idLista = useId();
  const filtrados = useMemo(() => {
    const t = q.trim().toLowerCase();
    const base = t === "" ? pickers : pickers.filter((p) => p.ssoId.toLowerCase().includes(t) || (p.nombre ?? "").toLowerCase().includes(t));
    return base.slice(0, 40);
  }, [pickers, q]);

  if (valor) {
    return (
      <div className="flex flex-col gap-1">
        <span id={id} className={ETIQUETA}>
          Picker
        </span>
        <div aria-labelledby={id} className="flex h-10 items-center gap-2 rounded-lg border border-teal-500/50 bg-teal-500/10 px-3 text-sm">
          <span className={cn(NUM, "font-semibold text-teal-700 dark:text-teal-300")}>{valor.ssoId}</span>
          <span className="min-w-0 flex-1 truncate text-foreground">{valor.nombre ?? ""}</span>
          <button
            type="button"
            onClick={() => onCambiar(null)}
            disabled={deshabilitado}
            aria-label={`Quitar el picker ${valor.ssoId}`}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-teal-700 transition-colors duration-150 ease-out hover:bg-teal-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:text-teal-300"
          >
            <X aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
            Quitar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={ETIQUETA}>
        Picker <span className="font-normal normal-case">(opcional)</span>
      </label>
      <div className="relative">
        <Search aria-hidden strokeWidth={1.75} className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-teal-500" />
        <input
          id={id}
          type="search"
          role="combobox"
          aria-expanded={abierto}
          aria-controls={idLista}
          aria-autocomplete="list"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setAbierto(true);
          }}
          onFocus={() => setAbierto(true)}
          onBlur={() => setTimeout(() => setAbierto(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setAbierto(false);
          }}
          placeholder="Sin picker · buscá por usuario o nombre"
          autoComplete="off"
          disabled={deshabilitado}
          className={cn(INPUT_CLASS, "pl-9")}
        />
      </div>
      {abierto && (
        <ul id={idLista} role="listbox" aria-label="Pickers del WMS" className="max-h-56 overflow-y-auto rounded-lg border border-border bg-card">
          {filtrados.length === 0 ? (
            <li className="px-3 py-2.5 text-xs text-muted-foreground">Sin coincidencias.</li>
          ) : (
            filtrados.map((p) => (
              <li key={p.id} role="option" aria-selected={false}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onCambiar(p);
                    setQ("");
                    setAbierto(false);
                  }}
                  className="flex w-full items-center gap-2 border-b border-border/60 px-3 py-2 text-left text-sm transition-colors duration-150 ease-out last:border-b-0 hover:bg-teal-500/5 focus-visible:bg-teal-500/10 focus-visible:outline-none"
                >
                  <span className={cn(NUM, "shrink-0 font-semibold text-teal-600 dark:text-teal-400")}>{p.ssoId}</span>
                  {p.nombre && (
                    <>
                      <span aria-hidden className="text-muted-foreground">
                        ·
                      </span>
                      <span className="min-w-0 flex-1 truncate text-foreground">{p.nombre}</span>
                    </>
                  )}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/* ---------------- Plan en armado ---------------- */

/** Columna derecha: resumen del plan en armado, nombres, sector, picker y "Cerrar plan" (no toca el WMS). */
export function ArmarPlan({
  lineas,
  tipo,
  filtro,
  marca,
  onVaciar,
  onCerrado,
  notificar,
  deshabilitado,
}: {
  /** Líneas elegidas (vigentes en la última lectura). */
  lineas: readonly LineaGrt[];
  tipo: TipoGrt;
  /** Modalidad B2B elegida (null en Reposición). */
  filtro: FiltroB2b | null;
  marca: { marcaId: string; seller: string } | null;
  onVaciar: () => void;
  onCerrado: () => void;
  notificar: (n: NotificacionNueva) => void;
  deshabilitado: boolean;
}) {
  const opciones = useOpcionesGrt();
  const cerrar = useCerrarPlan();
  const idTitulo = useId();
  const idNombre = useId();
  const idCalPerf = useId();
  const idSector = useId();
  const idUna = useId();
  const idModo = useId();
  const idMin = useId();
  const idMax = useId();

  const [modo, setModo] = useState<Modo>("tandas");
  const [minTexto, setMinTexto] = useState(String(MIN_UNIDADES_RESTO_POR_DEFECTO));
  const [maxTexto, setMaxTexto] = useState(String(MAX_UNIDADES_POR_OLA));
  const [nombre, setNombre] = useState<string | null>(null);
  const [nombreCalPerf, setNombreCalPerf] = useState<string | null>(null);
  const [unaSolaOla, setUnaSolaOla] = useState(false);
  const [sectorId, setSectorId] = useState<number | null>(null);
  const [picker, setPicker] = useState<Picker | null>(null);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  /** Cierre en curso: cuántos planes van cerrados de cuántos. */
  const [progreso, setProgreso] = useState<{ hechos: number; total: number } | null>(null);

  const enTandas = modo === "tandas";
  const maxResto = unidadesDeInput(maxTexto, MAX_UNIDADES_POR_OLA);
  const minResto = Math.min(unidadesDeInput(minTexto, MIN_UNIDADES_RESTO_POR_DEFECTO), maxResto);

  const resumen = useMemo(() => resumenPlan([...lineas]), [lineas]);
  const gruposCliente = useMemo(() => [...new Set(lineas.map((l) => l.grupoCliente))], [lineas]);
  const nombresTienda = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of lineas) if (!m.has(l.tienda)) m.set(l.tienda, l.tiendaNombre);
    return m;
  }, [lineas]);
  const sugerido = marca ? nombresSugeridosDePlan(gruposCliente, marca.seller, filtro) : { nombre: "", nombreCalPerf: "" };
  const valorNombre = nombre ?? sugerido.nombre;
  const valorCalPerf = nombreCalPerf ?? sugerido.nombreCalPerf;
  const tieneCalPerf = !unaSolaOla && lineas.some((l) => l.subola === SUBOLA_CAL_PERF);

  const olasUnico = useMemo(() => olasDelPlan([...lineas], unaSolaOla), [lineas, unaSolaOla]);
  const tandas = useMemo<{ tanda: Tanda<LineaGrt>; olas: ResultadoOlas }[]>(
    () => dividirEnTandas([...lineas], { min: minResto, max: maxResto }).map((tanda) => ({ tanda, olas: olasDelPlan(tanda.lineas, unaSolaOla) })),
    [lineas, minResto, maxResto, unaSolaOla]
  );
  const cantidadTandas = tandas.length;
  const totalRestoTandas = tandas.reduce((s, t) => s + t.tanda.unidadesResto, 0);

  /** Nombres (plan y ola CAL/PERF) de una tanda, a partir de los nombres base. */
  const nombresDeTanda = (numero: number) => ({
    nombre: nombreDeTanda(valorNombre, numero, cantidadTandas),
    nombreCalPerf: valorCalPerf.trim() !== "" ? nombreDeTanda(valorCalPerf, numero, cantidadTandas) : null,
  });

  const olas = enTandas
    ? tandas.reduce((s, t) => s + (t.olas.ok ? t.olas.olas.length : 0), 0)
    : olasUnico.ok
      ? olasUnico.olas.length
      : 0;

  const sectores = opciones.data?.sectores ?? [];
  const idsSugeridos = opciones.data?.sugeridos ?? [];
  const sugeridos = sectores.filter((s) => idsSugeridos.includes(s.id));
  const sector = sectores.find((s) => s.id === sectorId) ?? null;

  const excedido = !enTandas && resumen.lineas > MAX_LINEAS_POR_PLAN;
  const olasValidas = enTandas ? cantidadTandas > 0 && tandas.every((t) => t.olas.ok) : olasUnico.ok;
  const cerrando = progreso !== null;
  const ocupado = deshabilitado || cerrando || cerrar.isPending;
  const puedeCerrar =
    !ocupado &&
    marca !== null &&
    resumen.lineas > 0 &&
    !excedido &&
    olasValidas &&
    valorNombre.trim() !== "" &&
    (tipo !== "B2B" || filtro !== null);
  const cantidadPlanes = enTandas ? cantidadTandas : 1;

  const limpiarCampos = () => {
    setNombre(null);
    setNombreCalPerf(null);
    setUnaSolaOla(false);
    setErrorLocal(null);
  };

  const onCerrar = async () => {
    if (!puedeCerrar || marca === null) return;
    const comun = {
      unaSolaOla,
      tipo,
      esPes: tipo === "B2B" && filtro ? filtro.esPes : null,
      retira: tipo === "B2B" && filtro ? filtro.retira : null,
      marcaId: marca.marcaId,
      sector: sector ? { id: sector.id, nombre: sector.nombre } : null,
      picker: picker ? { id: picker.id, ssoId: picker.ssoId } : null,
    } satisfies Omit<CerrarPlanEntrada, "nombre" | "nombreCalPerf" | "lineas">;
    const aClave = (ls: readonly LineaGrt[]) => ls.map((l) => ({ pedido: l.pedido, grupo: l.grupo, tienda: l.tienda }));

    const bodies: CerrarPlanEntrada[] = enTandas
      ? tandas.map(({ tanda, olas: o }) => {
          const n = nombresDeTanda(tanda.numero);
          const conCalPerf = o.ok && o.olas.some((ola) => esOlaCalPerf(ola.ola));
          return { ...comun, nombre: n.nombre, nombreCalPerf: conCalPerf ? n.nombreCalPerf : null, lineas: aClave(tanda.lineas) };
        })
      : [
          {
            ...comun,
            nombre: valorNombre.trim(),
            nombreCalPerf: olasUnico.ok && olasUnico.olas.some((ola) => esOlaCalPerf(ola.ola)) && valorCalPerf.trim() !== "" ? valorCalPerf.trim() : null,
            lineas: aClave(lineas),
          },
        ];

    // Se validan todos antes de mandar el primero: un nombre inválido no deja planes a medio cerrar.
    for (const [i, body] of bodies.entries()) {
      const v = CerrarPlanBodySchema.safeParse(body);
      if (!v.success) {
        const msj = v.error.issues[0]?.message ?? "El plan tiene datos inválidos.";
        setErrorLocal(bodies.length > 1 ? `Tanda ${i + 1} ("${body.nombre}"): ${msj}` : msj);
        return;
      }
    }

    setErrorLocal(null);
    const total = bodies.length;
    const cerrados: { nombre: string; cantidadLineas: number; unidades: number }[] = [];
    let fallo: { nombre: string; mensaje: string } | null = null;
    // Secuencial a propósito: nunca en paralelo.
    for (const body of bodies) {
      setProgreso({ hechos: cerrados.length, total });
      try {
        const plan = await cerrar.mutateAsync(body);
        cerrados.push(plan);
      } catch (e) {
        fallo = { nombre: body.nombre, mensaje: e instanceof Error ? e.message : "No se pudo cerrar el plan." };
        break;
      }
    }
    setProgreso(null);
    cerrar.reset();

    const k = cerrados.length;
    const lineasCerradas = cerrados.reduce((s, p) => s + p.cantidadLineas, 0);
    const unidadesCerradas = cerrados.reduce((s, p) => s + p.unidades, 0);

    if (fallo === null) {
      limpiarCampos();
      onCerrado();
      const unico = cerrados[0];
      notificar(
        k === 1 && unico
          ? {
              tono: "emerald",
              titulo: `Plan "${unico.nombre}" cerrado: ${entero(unico.cantidadLineas)} líneas, ${entero(unico.unidades)} u.`,
              detalle: "Todavía no se mandó al WMS: elegilo en Planes cerrados para planificarlo.",
            }
          : {
              tono: "emerald",
              titulo: `${entero(k)} planes cerrados: ${entero(lineasCerradas)} líneas, ${entero(unidadesCerradas)} u.`,
              detalle: "Todavía no se mandaron al WMS: elegilos en Planes cerrados para planificarlos.",
            }
      );
      return;
    }

    if (k === 0) {
      setErrorLocal(total > 1 ? `No se cerró ningún plan: "${fallo.nombre}" falló. ${fallo.mensaje}` : fallo.mensaje);
      return;
    }

    setErrorLocal(`Se cerraron ${k} de ${total} planes; "${fallo.nombre}" falló y se cortó ahí. ${fallo.mensaje}`);
    onCerrado();
    notificar({
      tono: "amber",
      titulo: `${entero(k)} de ${entero(total)} planes cerrados: ${entero(lineasCerradas)} líneas, ${entero(unidadesCerradas)} u.`,
      detalle: `El plan "${fallo.nombre}" falló y no se cerraron los siguientes: ${fallo.mensaje} Los cerrados todavía no se mandaron al WMS.`,
    });
  };

  return (
    <section
      aria-labelledby={idTitulo}
      className="flex min-w-0 flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-emerald-500 bg-card p-5 shadow-xs xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto"
    >
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-emerald-500/10 p-2 text-emerald-600 dark:text-emerald-400">
          <PackageCheck aria-hidden className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 id={idTitulo} className="text-base font-semibold tracking-tight text-foreground">
            Plan en armado
          </h2>
          <p className="text-sm text-muted-foreground">
            {marca ? (
              <>
                <span className="font-semibold text-foreground">{marca.seller}</span> · {ETIQUETA_TIPO_GRT[tipo]}
                {filtro && (
                  <>
                    {" "}
                    · {filtro.esPes ? "PES" : "No PES"} · {filtro.retira ? "Retira" : "Transporte"}
                  </>
                )}
              </>
            ) : (
              "Elegí tipo y marca a la izquierda."
            )}
          </p>
        </div>
        {resumen.lineas > 0 && (
          <button
            type="button"
            onClick={onVaciar}
            disabled={ocupado}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-rose-600 transition-colors duration-150 ease-out hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:opacity-50 dark:text-rose-400"
          >
            <Trash2 aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
            Vaciar
          </button>
        )}
      </div>

      {resumen.lineas === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-emerald-500/30 px-4 py-8 text-sm text-muted-foreground">
          <MousePointerClick aria-hidden className="h-4 w-4 text-emerald-500" strokeWidth={1.75} />
          Tildá líneas en el árbol para armar el plan
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <span id={idModo} className={ETIQUETA}>
              Cómo cerrar
            </span>
            <div role="group" aria-labelledby={idModo} className="grid grid-cols-2 gap-1 rounded-lg border border-border/70 bg-muted/30 p-1">
              {(
                [
                  ["tandas", "Dividir en tandas", Layers],
                  ["unico", "Un solo plan", Package],
                ] as const
              ).map(([valor, texto, Icono]) => {
                const activo = modo === valor;
                return (
                  <button
                    key={valor}
                    type="button"
                    aria-pressed={activo}
                    onClick={() => setModo(valor)}
                    disabled={ocupado}
                    className={cn(
                      "inline-flex h-8 items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50",
                      activo
                        ? "bg-blue-500 text-white shadow-sm shadow-blue-500/30"
                        : "text-muted-foreground hover:bg-blue-500/10 hover:text-blue-700 dark:hover:text-blue-300"
                    )}
                  >
                    <Icono aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {texto}
                  </button>
                );
              })}
            </div>
          </div>

          <dl className="grid grid-cols-4 gap-2">
            {(
              [
                ["Líneas", resumen.lineas, excedido ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"],
                ["Tiendas", resumen.tiendas, "text-teal-600 dark:text-teal-400"],
                ["Unidades", resumen.unidades, "text-blue-600 dark:text-blue-400"],
                ["Olas", olas, "text-violet-600 dark:text-violet-400"],
              ] as const
            ).map(([k, v, c]) => (
              <div key={k} className="rounded-lg border border-border/70 bg-muted/30 px-2 py-2">
                <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{k}</dt>
                <dd className={cn(NUM, "text-lg font-bold", c)}>{entero(v)}</dd>
              </div>
            ))}
          </dl>
          {enTandas && (
            <p className="-mt-2 text-right text-xs text-muted-foreground">
              → <span className={cn(NUM, "font-semibold text-emerald-600 dark:text-emerald-400")}>{entero(cantidadTandas)}</span>{" "}
              {cantidadTandas === 1 ? "plan" : "planes"}
            </p>
          )}
          {excedido && (
            <Aviso tono="rose" role="alert">
              Un plan lleva hasta <span className={NUM}>{entero(MAX_LINEAS_POR_PLAN)}</span> líneas: quitá{" "}
              <span className={NUM}>{entero(resumen.lineas - MAX_LINEAS_POR_PLAN)}</span> o dividí en tandas.
            </Aviso>
          )}

          <label htmlFor={idUna} className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
            <input
              id={idUna}
              type="checkbox"
              checked={unaSolaOla}
              onChange={(e) => setUnaSolaOla(e.target.checked)}
              disabled={ocupado}
              className="h-4 w-4 cursor-pointer rounded accent-violet-600"
            />
            <span>
              Una sola ola (CAL/PERF y resto juntos, partida cada <span className={NUM}>{entero(MAX_UNIDADES_POR_OLA)}</span> u.)
            </span>
          </label>

          {enTandas ? (
            <>
              <fieldset className="flex flex-col gap-1">
                <legend className={ETIQUETA}>Unidades de Resto por ola</legend>
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <label htmlFor={idMin} className="text-xs text-muted-foreground">
                      Mínimo
                    </label>
                    <input
                      id={idMin}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={MAX_UNIDADES_POR_OLA}
                      step={1}
                      value={minTexto}
                      onChange={(e) => setMinTexto(e.target.value)}
                      onBlur={() => setMinTexto(String(minResto))}
                      disabled={ocupado}
                      className={cn(INPUT_CLASS, NUM)}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor={idMax} className="text-xs text-muted-foreground">
                      Máximo <span className={NUM}>(hasta {entero(MAX_UNIDADES_POR_OLA)})</span>
                    </label>
                    <input
                      id={idMax}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={MAX_UNIDADES_POR_OLA}
                      step={1}
                      value={maxTexto}
                      onChange={(e) => setMaxTexto(e.target.value)}
                      onBlur={() => {
                        setMaxTexto(String(maxResto));
                        setMinTexto(String(minResto));
                      }}
                      disabled={ocupado}
                      className={cn(INPUT_CLASS, NUM)}
                    />
                  </div>
                </div>
              </fieldset>

              <div className="flex flex-col gap-1.5">
                <span className={ETIQUETA}>Resto por tanda</span>
                <div aria-hidden className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-muted/40">
                  {tandas.map(({ tanda }) => (
                    <div
                      key={tanda.numero}
                      title={`Tanda ${tanda.numero}: ${entero(tanda.unidadesResto)} u. de Resto`}
                      className={cn("h-full min-w-1 transition-opacity duration-150 ease-out", colorTanda(tanda.numero).barra)}
                      style={{ flexGrow: totalRestoTandas > 0 ? tanda.unidadesResto : 1, flexBasis: 0 }}
                    />
                  ))}
                </div>
                <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                  {tandas.map(({ tanda }) => (
                    <li key={tanda.numero} className="inline-flex items-center gap-1.5">
                      <span aria-hidden className={cn("h-2 w-2 rounded-full", colorTanda(tanda.numero).barra)} />
                      <span className={cn("font-semibold", colorTanda(tanda.numero).texto)}>T{tanda.numero}</span>
                      <span className="text-muted-foreground">·</span>
                      <span className={cn(NUM, "font-semibold text-foreground")}>{entero(tanda.unidadesResto)}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <ol className="flex flex-col gap-2">
                {tandas.map(({ tanda, olas: o }) => {
                  const color = colorTanda(tanda.numero);
                  const olasResto = o.ok ? o.olas.filter((ola) => !esOlaCalPerf(ola.ola)).length : 0;
                  return (
                    <li key={tanda.numero} className={cn("flex flex-col gap-2 rounded-lg border border-border/70 border-l-4 bg-card p-3", color.borde)}>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                        <span className={cn("font-semibold", color.texto)}>Tanda {tanda.numero}</span>
                        <span className="text-muted-foreground">·</span>
                        <span className="text-muted-foreground">
                          <span className={cn(NUM, "font-semibold text-foreground")}>{entero(tanda.tiendas.length)}</span>{" "}
                          {tanda.tiendas.length === 1 ? "tienda" : "tiendas"}
                        </span>
                        <span className="text-muted-foreground">·</span>
                        <span className={cn(NUM, "font-semibold text-foreground")}>{entero(tanda.unidadesResto + tanda.unidadesCalPerf)} u.</span>
                        {tanda.tiendaGrande && (
                          <span className={cn(PILL, TONO.amber)}>
                            Tienda sola · Resto en <span className={NUM}>{entero(olasResto)}</span> olas
                          </span>
                        )}
                        {tanda.bajoMinimo && <span className={cn(PILL, TONO.amber)}>Bajo el mínimo</span>}
                      </div>
                      <p className="line-clamp-2 text-xs text-muted-foreground">
                        {tanda.tiendas.map((t, i) => (
                          <span key={t}>
                            {i > 0 && " · "}
                            <span className={cn(NUM, "font-semibold text-foreground")}>{t}</span> {nombresTienda.get(t) ?? ""}
                          </span>
                        ))}
                      </p>
                      {o.ok ? (
                        <ListaOlas olas={o.olas} nombres={nombresDeTanda(tanda.numero)} />
                      ) : (
                        <Aviso tono="rose" role="alert">
                          {o.error}
                        </Aviso>
                      )}
                    </li>
                  );
                })}
              </ol>
            </>
          ) : (
            <div className="flex flex-col gap-1">
              <span className={ETIQUETA}>Olas en el WMS</span>
              {olasUnico.ok ? (
                <ListaOlas olas={olasUnico.olas} nombres={{ nombre: valorNombre, nombreCalPerf: valorCalPerf.trim() !== "" ? valorCalPerf : null }} />
              ) : (
                <Aviso tono="rose" role="alert">
                  {olasUnico.error}
                </Aviso>
              )}
            </div>
          )}
        </>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor={idNombre} className={ETIQUETA}>
          Nombre del plan
        </label>
        {enTandas && resumen.lineas > 0 && <p className="text-xs text-muted-foreground">Nombre base: a cada tanda se le agrega su número.</p>}
        <input
          id={idNombre}
          value={valorNombre}
          onChange={(e) => setNombre(e.target.value)}
          maxLength={MAX_LARGO_NOMBRE_OLA}
          disabled={ocupado || marca === null}
          className={INPUT_CLASS}
        />
        <p className="flex justify-between text-xs text-muted-foreground">
          <span>
            {nombre !== null && nombre !== sugerido.nombre && sugerido.nombre !== "" && (
              <button type="button" onClick={() => setNombre(null)} className="font-semibold text-blue-700 hover:underline dark:text-blue-300">
                Usar sugerido ({sugerido.nombre})
              </button>
            )}
          </span>
          <span className={NUM}>
            {valorNombre.length}/{MAX_LARGO_NOMBRE_OLA}
          </span>
        </p>
      </div>

      {tieneCalPerf && (
        <div className="flex flex-col gap-1">
          <label htmlFor={idCalPerf} className={ETIQUETA}>
            Nombre ola {SUBOLA_CAL_PERF} <span className="font-normal normal-case">(opcional)</span>
          </label>
          <input
            id={idCalPerf}
            value={valorCalPerf}
            onChange={(e) => setNombreCalPerf(e.target.value)}
            maxLength={MAX_LARGO_NOMBRE_OLA}
            placeholder="Vacío = el nombre del plan"
            disabled={ocupado}
            className={cn(INPUT_CLASS, "border-violet-500/40")}
          />
        </div>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor={idSector} className={ETIQUETA}>
          Sector
        </label>
        <select
          id={idSector}
          value={sectorId === null ? "" : String(sectorId)}
          onChange={(e) => setSectorId(e.target.value === "" ? null : Number(e.target.value))}
          disabled={ocupado || opciones.isPending}
          className={INPUT_CLASS}
        >
          <option value="">
            {opciones.isPending
              ? "Cargando sectores…"
              : sugeridos.length > 0
                ? `Sugerido por el WMS (${sugeridos.map((s) => s.nombre).join(", ")})`
                : "Sugerido por el WMS"}
          </option>
          {sectores.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nombre}
              {idsSugeridos.includes(s.id) ? " · sugerido" : ""}
            </option>
          ))}
        </select>
      </div>

      <SelectorPicker pickers={opciones.data?.pickers ?? []} valor={picker} onCambiar={setPicker} deshabilitado={ocupado || opciones.isPending} />

      {opciones.error && (
        <Aviso tono="amber" role="status">
          No se pudieron cargar sectores y pickers del WMS ({opciones.error.message}). Podés cerrar el plan con el sector
          sugerido y sin picker.
        </Aviso>
      )}

      {errorLocal && (
        <Aviso tono="rose" role="alert" onCerrar={() => setErrorLocal(null)}>
          {errorLocal}
        </Aviso>
      )}

      <div className="flex flex-col gap-2">
        <button type="button" onClick={() => void onCerrar()} disabled={!puedeCerrar} aria-busy={cerrando} className={BOTON_CERRAR}>
          {cerrando ? (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <Lock aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          )}
          {progreso !== null ? (
            progreso.total > 1 ? (
              <span>
                Cerrando{" "}
                <span className={NUM}>
                  {progreso.hechos + 1}/{progreso.total}
                </span>
                …
              </span>
            ) : (
              "Cerrando…"
            )
          ) : cantidadPlanes > 1 ? (
            <span>
              Cerrar <span className={NUM}>{entero(cantidadPlanes)}</span> planes
            </span>
          ) : (
            "Cerrar plan"
          )}
        </button>
        {progreso !== null && progreso.total > 1 && (
          <p role="status" className="sr-only">
            Cerrando plan {progreso.hechos + 1} de {progreso.total}
          </p>
        )}
        <p className="text-center text-xs text-muted-foreground">
          Cerrar <span className="font-semibold text-foreground">no toca el WMS</span>: reserva las líneas. Se planifica
          después, desde Planes cerrados.
        </p>
      </div>
    </section>
  );
}
