"use client";

import { useId, useMemo, useState } from "react";
import { Loader2, Lock, MousePointerClick, ShoppingBag, Trash2 } from "lucide-react";
import { Aviso, INPUT_CLASS } from "@/components/admin/primitivas";
import { BOTON_CERRAR, SelectorPicker, type Picker } from "@/components/planificar/ArmarPlan";
import { BolsasLocales } from "@/components/planificar/BolsasLocales";
import type { NotificacionNueva } from "@/components/planificar/CabeceraLectura";
import { entero, ETIQUETA, NUM } from "@/components/planificar/comunes";
import { useCerrarPlan, useOpcionesGrt, type CerrarPlanEntrada } from "@/hooks/queries/usePlanificar";
import type { LocalBolsas } from "@/lib/planificacion/grtBolsas";
import { cn } from "@/lib/utils";
import {
  CerrarPlanBodySchema,
  ETIQUETA_TIPO_GRT,
  MARCA_AWADA,
  PICKER_AWADA,
  PICKER_BOLSAS,
  SECTOR_AWADA,
  SECTOR_BOLSAS,
  type ModoGrt,
  type TipoGrt,
} from "@/schemas/planificacion/grt";

const igual = (a: string, b: string) => a.trim().toUpperCase() === b;

/**
 * Bolsas: locales pendientes (izquierda) y olas en armado (derecha). Cada local elegido se cierra como un plan de una
 * sola ola. Montarlo con una `key` por modo y tipo: los nombres editados y el sector/picker arrancan de cero.
 */
export function BolsasPanel({
  modo,
  tipo,
  onTipo,
  locales,
  elegidas,
  onElegir,
  onVaciar,
  selectorVista,
  notificar,
}: {
  modo: ModoGrt;
  tipo: TipoGrt;
  onTipo: (t: TipoGrt) => void;
  /** Locales con bolsas pendientes del modo y tipo vigentes (`localesBolsas`). */
  locales: readonly LocalBolsas[];
  /** Claves elegidas; las que ya no existen se ignoran. */
  elegidas: ReadonlySet<string>;
  onElegir: (claves: string[], valor: boolean) => void;
  onVaciar: () => void;
  selectorVista: React.ReactNode;
  notificar: (n: NotificacionNueva) => void;
}) {
  const opciones = useOpcionesGrt();
  const cerrar = useCerrarPlan();
  const idTitulo = useId();
  const idSector = useId();
  const [nombres, setNombres] = useState<ReadonlyMap<string, string>>(() => new Map());
  /** "defecto" = el sector / picker de Bolsas (o de AWADA) buscado por nombre en las opciones del WMS. */
  const [sectorSel, setSectorSel] = useState<number | "defecto">("defecto");
  const [pickerSel, setPickerSel] = useState<Picker | null | "defecto">("defecto");
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const [progreso, setProgreso] = useState<{ hechos: number; total: number } | null>(null);

  const nombreDe = (l: LocalBolsas) => nombres.get(l.clave) ?? l.nombreSugerido;
  const onNombre = (clave: string, nombre: string) => setNombres((m) => new Map(m).set(clave, nombre));

  const elegidos = useMemo(() => locales.filter((l) => elegidas.has(l.clave)), [locales, elegidas]);
  const resumen = useMemo(
    () => ({
      pedidos: new Set(elegidos.flatMap((l) => l.lineas.map((x) => x.pedido))).size,
      lineas: elegidos.reduce((s, l) => s + l.lineas.length, 0),
      unidades: elegidos.reduce((s, l) => s + l.unidades, 0),
    }),
    [elegidos]
  );
  const sinNombre = elegidos.filter((l) => nombreDe(l).trim() === "").length;

  const nombreSector = modo === "awada" ? SECTOR_AWADA : SECTOR_BOLSAS;
  const nombrePicker = modo === "awada" ? PICKER_AWADA : PICKER_BOLSAS;
  const sectores = opciones.data?.sectores ?? [];
  const pickers = opciones.data?.pickers ?? [];
  const sectorDefecto = sectores.find((s) => igual(s.nombre, nombreSector)) ?? null;
  const pickerDefecto = pickers.find((p) => igual(p.ssoId, nombrePicker)) ?? null;
    const sector = sectorSel === "defecto" ? sectorDefecto : (sectores.find((s) => s.id === sectorSel) ?? null);
  const picker = pickerSel === "defecto" ? pickerDefecto : pickerSel;

  // Sin el sector o picker por defecto en el WMS hay que elegir otro a mano (los dos son obligatorios).
  const faltaSector = opciones.data !== undefined && sector === null;
  const faltaPicker = opciones.data !== undefined && picker === null;

  const cerrando = progreso !== null;
  const puedeCerrar = !cerrando && elegidos.length > 0 && sinNombre === 0 && sector !== null && picker !== null;

  const onCerrar = async () => {
    if (!puedeCerrar || sector === null || picker === null) return;
    const envios = elegidos.map((l) => ({
      clave: l.clave,
      body: {
        nombre: nombreDe(l).trim(),
        nombreCalPerf: null,
        unaSolaOla: false,
        tipo: l.tipo,
        esPes: l.b2b?.esPes ?? null,
        retira: l.b2b?.retira ?? null,
        marcaId: l.marcaId,
        sector: { id: sector.id, nombre: sector.nombre },
        picker: { id: picker.id, ssoId: picker.ssoId },
        lineas: l.lineas.map((x) => ({ pedido: x.pedido, grupo: x.grupo, tienda: x.tienda })),
        awada: null,
        pickeados: false,
        bolsas: true,
      } satisfies CerrarPlanEntrada,
    }));

    // Se validan todas antes de mandar la primera: un dato inválido no deja olas a medio cerrar.
    for (const { body } of envios) {
      const v = CerrarPlanBodySchema.safeParse(body);
      if (!v.success) {
        setErrorLocal(`"${body.nombre}": ${v.error.issues[0]?.message ?? "La ola tiene datos inválidos."}`);
        return;
      }
    }

    setErrorLocal(null);
    const total = envios.length;
    const cerradas: string[] = [];
    let lineas = 0;
    let unidades = 0;
    let fallo: { nombre: string; mensaje: string } | null = null;
    // Secuencial a propósito: nunca en paralelo.
    for (const { clave, body } of envios) {
      setProgreso({ hechos: cerradas.length, total });
      try {
        const plan = await cerrar.mutateAsync(body);
        cerradas.push(clave);
        lineas += plan.cantidadLineas;
        unidades += plan.unidades;
      } catch (e) {
        fallo = { nombre: body.nombre, mensaje: e instanceof Error ? e.message : "No se pudo cerrar la ola." };
        break;
      }
    }
    setProgreso(null);
    cerrar.reset();

    // Solo salen de la selección las que se cerraron: si algo falló, el resto queda elegido para reintentar.
    if (cerradas.length > 0) {
      onElegir(cerradas, false);
      setNombres((m) => {
        const n = new Map(m);
        for (const c of cerradas) n.delete(c);
        return n;
      });
    }

    const k = cerradas.length;
    const cuentas = `${entero(lineas)} líneas, ${entero(unidades)} u.`;
    if (fallo === null) {
      notificar({
        tono: "emerald",
        titulo: `${k === 1 ? "1 ola de Bolsas cerrada" : `${entero(k)} olas de Bolsas cerradas`}: ${cuentas}`,
        detalle: "Todavía no se mandaron al WMS: elegilas en Planes cerrados para planificarlas.",
      });
      return;
    }
    if (k === 0) {
      setErrorLocal(`No se cerró ninguna ola: "${fallo.nombre}" falló. ${fallo.mensaje}`);
      return;
    }
    setErrorLocal(`Se cerraron ${entero(k)} de ${entero(total)} olas; "${fallo.nombre}" falló y se cortó ahí. ${fallo.mensaje}`);
    notificar({
      tono: "amber",
      titulo: `${entero(k)} de ${entero(total)} olas de Bolsas cerradas: ${cuentas}`,
      detalle: `"${fallo.nombre}" falló y no se cerraron las siguientes: ${fallo.mensaje}`,
    });
  };

  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <BolsasLocales
        locales={locales}
        tipo={tipo}
        onTipo={onTipo}
        selectorVista={selectorVista}
        elegidas={elegidas}
        onElegir={onElegir}
        nombreDe={nombreDe}
        onNombre={onNombre}
        deshabilitado={cerrando}
      />

      <section
        aria-labelledby={idTitulo}
        className="flex min-w-0 flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-emerald-500 bg-card p-5 shadow-xs xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto"
      >
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-emerald-500/10 p-2 text-emerald-600 dark:text-emerald-400">
            <ShoppingBag aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id={idTitulo} className="text-base font-semibold tracking-tight text-foreground">
              Plan en armado · Bolsas
            </h2>
            <p className="text-sm text-muted-foreground">
              {modo === "awada" ? MARCA_AWADA : "Otras marcas"} · {ETIQUETA_TIPO_GRT[tipo]}
            </p>
          </div>
          {elegidos.length > 0 && (
            <button
              type="button"
              onClick={onVaciar}
              disabled={cerrando}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-rose-600 transition-colors duration-150 ease-out hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:opacity-50 dark:text-rose-400"
            >
              <Trash2 aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
              Vaciar
            </button>
          )}
        </div>

        {elegidos.length === 0 && !cerrando ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-emerald-500/30 px-4 py-8 text-sm text-muted-foreground">
            <MousePointerClick aria-hidden className="h-4 w-4 shrink-0 text-emerald-500" strokeWidth={1.75} />
            Tildá locales para armar sus olas
          </div>
        ) : (
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(
              [
                ["Olas", elegidos.length, "text-violet-600 dark:text-violet-400"],
                ["Pedidos", resumen.pedidos, "text-teal-600 dark:text-teal-400"],
                ["Líneas", resumen.lineas, "text-emerald-600 dark:text-emerald-400"],
                ["Unidades", resumen.unidades, "text-blue-600 dark:text-blue-400"],
              ] as const
            ).map(([k, v, c]) => (
              <div key={k} className="min-w-0 rounded-lg border border-border/70 bg-muted/30 px-2 py-2">
                <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{k}</dt>
                <dd className={cn(NUM, "text-lg font-bold", c)}>{entero(v)}</dd>
              </div>
            ))}
          </dl>
        )}

        <div className="flex flex-col gap-1">
          <label htmlFor={idSector} className={ETIQUETA}>
            Sector
          </label>
          <select
            id={idSector}
            value={sector === null ? "" : String(sector.id)}
            onChange={(e) => {
              if (e.target.value !== "") setSectorSel(Number(e.target.value));
            }}
            required
            aria-invalid={faltaSector}
            disabled={cerrando || opciones.data === undefined}
            className={INPUT_CLASS}
          >
            {sector === null && (
              <option value="" disabled>
                {opciones.isPending ? "Cargando sectores…" : "Elegí un sector"}
              </option>
            )}
            {sectores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </div>

        <SelectorPicker
          pickers={pickers}
          valor={picker}
          onCambiar={setPickerSel}
          deshabilitado={cerrando || opciones.data === undefined}
          obligatorio
        />

        {opciones.error && !opciones.data ? (
          <Aviso tono="rose" role="alert">
            No se pudieron cargar sectores y pickers del WMS ({opciones.error.message}): no se puede cerrar.
          </Aviso>
        ) : (
          (faltaSector || faltaPicker) && (
            <Aviso tono="amber" role="alert">
              Falta elegir {[faltaSector && `el sector (por defecto ${nombreSector})`, faltaPicker && `el picker (por defecto ${nombrePicker})`].filter(Boolean).join(" y ")}.
            </Aviso>
          )
        )}

        {sinNombre > 0 && (
          <p role="status" className="text-xs font-medium text-rose-600 dark:text-rose-400">
            <span className={NUM}>{entero(sinNombre)}</span> {sinNombre === 1 ? "ola elegida no tiene" : "olas elegidas no tienen"} nombre.
          </p>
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
              <span role="status">
                Cerrando <span className={NUM}>{entero(progreso.hechos + 1)}</span> de <span className={NUM}>{entero(progreso.total)}</span>…
              </span>
            ) : (
              <span>
                Cerrar <span className={NUM}>{entero(elegidos.length)}</span> {elegidos.length === 1 ? "ola" : "olas"}
              </span>
            )}
          </button>
          <p className="text-center text-xs text-muted-foreground">
            Cerrar <span className="font-semibold text-foreground">no toca el WMS</span>.
          </p>
        </div>
      </section>
    </div>
  );
}
