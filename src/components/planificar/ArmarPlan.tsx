"use client";

import { useId, useMemo, useState } from "react";
import { Loader2, Lock, MousePointerClick, PackageCheck, Search, Trash2, X } from "lucide-react";
import { Aviso, INPUT_CLASS } from "@/components/admin/primitivas";
import type { NotificacionNueva } from "@/components/planificar/CabeceraLectura";
import { entero, ETIQUETA, NUM, PILL, TONO } from "@/components/planificar/comunes";
import { useCerrarPlan, useOpcionesGrt, type CerrarPlanEntrada } from "@/hooks/queries/usePlanificar";
import { nombresSugeridosDePlan, resumenPlan, type FiltroB2b } from "@/lib/planificacion/grtReglas";
import { cn } from "@/lib/utils";
import {
  CerrarPlanBodySchema,
  ETIQUETA_TIPO_GRT,
  MAX_LARGO_NOMBRE_OLA,
  MAX_LINEAS_POR_PLAN,
  SUBOLA_CAL_PERF,
  type LineaGrt,
  type OpcionesGrtResponse,
  type TipoGrt,
} from "@/schemas/planificacion/grt";

const BOTON_CERRAR =
  "inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3.5 text-sm font-semibold text-white shadow-sm shadow-emerald-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-50";

type Picker = OpcionesGrtResponse["pickers"][number];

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

  const [nombre, setNombre] = useState<string | null>(null);
  const [nombreCalPerf, setNombreCalPerf] = useState<string | null>(null);
  const [unaSolaOla, setUnaSolaOla] = useState(false);
  const [sectorId, setSectorId] = useState<number | null>(null);
  const [picker, setPicker] = useState<Picker | null>(null);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);

  const resumen = useMemo(() => resumenPlan([...lineas]), [lineas]);
  const gruposCliente = useMemo(() => [...new Set(lineas.map((l) => l.grupoCliente))], [lineas]);
  const sugerido = marca ? nombresSugeridosDePlan(gruposCliente, marca.seller, filtro) : { nombre: "", nombreCalPerf: "" };
  const valorNombre = nombre ?? sugerido.nombre;
  const valorCalPerf = nombreCalPerf ?? sugerido.nombreCalPerf;
  const tieneCalPerf = resumen.subolas.some((s) => s.subola === SUBOLA_CAL_PERF);
  const olas = unaSolaOla ? 1 : resumen.subolas.length;

  const sectores = opciones.data?.sectores ?? [];
  const idsSugeridos = opciones.data?.sugeridos ?? [];
  const sugeridos = sectores.filter((s) => idsSugeridos.includes(s.id));
  const sector = sectores.find((s) => s.id === sectorId) ?? null;

  const excedido = resumen.lineas > MAX_LINEAS_POR_PLAN;
  const ocupado = deshabilitado || cerrar.isPending;
  const puedeCerrar =
    !ocupado && marca !== null && resumen.lineas > 0 && !excedido && valorNombre.trim() !== "" && (tipo !== "B2B" || filtro !== null);

  const limpiarCampos = () => {
    setNombre(null);
    setNombreCalPerf(null);
    setUnaSolaOla(false);
    setErrorLocal(null);
  };

  const onCerrar = () => {
    if (!puedeCerrar || marca === null) return;
    const body: CerrarPlanEntrada = {
      nombre: valorNombre.trim(),
      nombreCalPerf: tieneCalPerf && !unaSolaOla && valorCalPerf.trim() !== "" ? valorCalPerf.trim() : null,
      unaSolaOla,
      tipo,
      esPes: tipo === "B2B" && filtro ? filtro.esPes : null,
      retira: tipo === "B2B" && filtro ? filtro.retira : null,
      marcaId: marca.marcaId,
      sector: sector ? { id: sector.id, nombre: sector.nombre } : null,
      picker: picker ? { id: picker.id, ssoId: picker.ssoId } : null,
      lineas: lineas.map((l) => ({ pedido: l.pedido, grupo: l.grupo, tienda: l.tienda })),
    };
    const v = CerrarPlanBodySchema.safeParse(body);
    if (!v.success) {
      setErrorLocal(v.error.issues[0]?.message ?? "El plan tiene datos inválidos.");
      return;
    }
    setErrorLocal(null);
    cerrar.mutate(body, {
      onSuccess: (plan) => {
        limpiarCampos();
        onCerrado();
        notificar({
          tono: "emerald",
          titulo: `Plan "${plan.nombre}" cerrado: ${entero(plan.cantidadLineas)} líneas, ${entero(plan.unidades)} u.`,
          detalle: "Todavía no se mandó al WMS: elegilo en Planes cerrados para planificarlo.",
        });
      },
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
          {excedido && (
            <Aviso tono="rose" role="alert">
              Un plan lleva hasta <span className={NUM}>{entero(MAX_LINEAS_POR_PLAN)}</span> líneas: quitá{" "}
              <span className={NUM}>{entero(resumen.lineas - MAX_LINEAS_POR_PLAN)}</span>.
            </Aviso>
          )}

          <div className="flex flex-col gap-1">
            <span className={ETIQUETA}>{unaSolaOla ? "Una sola ola en el WMS" : "Olas en el WMS (una por subola)"}</span>
            {unaSolaOla ? (
              <div className="flex items-center justify-between rounded-lg border border-violet-500/30 bg-violet-500/5 px-3 py-2 text-sm">
                <span className="font-medium text-foreground">{valorNombre || "—"}</span>
                <span className="text-muted-foreground">
                  <span className={cn(NUM, "font-semibold text-foreground")}>{entero(resumen.lineas)}</span> lín. ·{" "}
                  <span className={cn(NUM, "font-semibold text-foreground")}>{entero(resumen.unidades)}</span> u.
                </span>
              </div>
            ) : (
              <ul className="flex flex-col divide-y divide-border/60 rounded-lg border border-border/70">
                {resumen.subolas.map((s) => (
                  <li key={s.subola} className="flex items-center gap-2 px-3 py-2 text-sm">
                    <span className={cn(PILL, s.subola === SUBOLA_CAL_PERF ? TONO.violet : TONO.blue)}>{s.subola}</span>
                    <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                      {s.subola === SUBOLA_CAL_PERF && valorCalPerf.trim() !== "" ? valorCalPerf : valorNombre}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      <span className={cn(NUM, "font-semibold text-foreground")}>{entero(s.lineas)}</span> lín.
                    </span>
                    <span className={cn(NUM, "w-16 text-right text-sm font-semibold text-foreground")}>{entero(s.unidades)} u.</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <label htmlFor={idUna} className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
            <input
              id={idUna}
              type="checkbox"
              checked={unaSolaOla}
              onChange={(e) => setUnaSolaOla(e.target.checked)}
              disabled={ocupado}
              className="h-4 w-4 cursor-pointer rounded accent-violet-600"
            />
            Una sola ola (todas las subolas juntas)
          </label>
        </>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor={idNombre} className={ETIQUETA}>
          Nombre del plan
        </label>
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

      {tieneCalPerf && !unaSolaOla && (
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
      {cerrar.error && (
        <Aviso tono="rose" role="alert" onCerrar={() => cerrar.reset()}>
          {cerrar.error.message}
        </Aviso>
      )}

      <div className="flex flex-col gap-2">
        <button type="button" onClick={onCerrar} disabled={!puedeCerrar} aria-busy={cerrar.isPending} className={BOTON_CERRAR}>
          {cerrar.isPending ? (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <Lock aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          )}
          {cerrar.isPending ? "Cerrando…" : "Cerrar plan"}
        </button>
        <p className="text-center text-xs text-muted-foreground">
          Cerrar <span className="font-semibold text-foreground">no toca el WMS</span>: reserva las líneas. Se planifica
          después, desde Planes cerrados.
        </p>
      </div>
    </section>
  );
}
