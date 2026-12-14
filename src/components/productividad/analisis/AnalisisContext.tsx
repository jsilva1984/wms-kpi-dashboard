"use client";

import { createContext, useCallback, useContext, useDeferredValue, useMemo, useState, type ReactNode } from "react";

import {
  useConfigProductividad,
  useDatosProductividad,
  useGuardarConfigProductividad,
} from "@/hooks/queries/useProductividad";
import {
  aFiltrosCore,
  construirDominio,
  decodificar,
  filtrosIniciales,
  separarImposibles,
  type Dominio,
  type JornadaExcluida,
  type EstadoFiltros,
} from "@/lib/productividad/analisis";
import {
  buildBase,
  horasPorDia,
  selectObs,
  type FilaBase,
  type Seleccion,
} from "@/lib/productividad/core";
import {
  AGRUPACIONES_DEFAULT,
  HORARIO_DEFAULT,
  type ConfigProductividad,
} from "@/schemas/productividad/productividad";

/**
 * Estado compartido de las 6 vistas de análisis (Resumen, Evolución, Operarios, Estándares,
 * Polivalencia, Datos y método): datos de la API → base corregida (motor `core.ts`) → filtros →
 * selección de jornadas. El cálculo corre en el navegador con `useDeferredValue` para que los
 * filtros respondan al instante aunque el recálculo tarde unos ms.
 */

export type ValorAnalisis = {
  cargando: boolean;
  error: Error | null;
  base: FilaBase[];
  /** clave del operario → nombre para mostrar. */
  names: Map<string, string>;
  dom: Dominio;
  /** Configuración vigente (la guardada o la del reporte si todavía no hay). */
  config: ConfigProductividad;
  puedeConfigurar: boolean;
  guardarConfig: (c: ConfigProductividad) => Promise<void>;
  guardandoConfig: boolean;
  /** Horas productivas por día de la semana (0 = domingo) según el horario. */
  horas: number[];
  filtros: EstadoFiltros;
  setFiltros: (cambio: (f: EstadoFiltros) => EstadoFiltros) => void;
  resetFiltros: () => void;
  /** Selección calculada con los filtros (puede ir un render detrás: ver `calculando`). */
  sel: Seleccion;
  /** Jornadas excluidas por cantidades imposibles (más de UNIDADES_MAX_JORNADA en un día). */
  excluidas: JornadaExcluida[];
  /** Filtros con los que se calculó `sel`. */
  filtrosCalculados: EstadoFiltros;
  calculando: boolean;
};

const Contexto = createContext<ValorAnalisis | null>(null);

export function useAnalisis(): ValorAnalisis {
  const v = useContext(Contexto);
  if (!v) throw new Error("useAnalisis debe usarse dentro de <AnalisisProvider>.");
  return v;
}

/** Firma del dominio: si cambian marcas / procesos / tipos (otros datos o agrupaciones), se re-sincronizan los filtros. */
function firmaDominio(dom: Dominio): string {
  return [dom.brands.join(","), dom.procs.join(","), dom.tipos.join(","), dom.dmin, dom.dmax].join("|");
}

/** Conserva los ajustes del usuario y re-arma lo que depende del dominio (como `setData(keepFilters)`). */
function sincronizar(prev: EstadoFiltros | null, dom: Dominio): EstadoFiltros {
  const ini = filtrosIniciales(dom, prev?.per ?? "j");
  if (!prev) return ini;
  return {
    ...ini,
    method: prev.method,
    maxProcs: prev.maxProcs,
    measure: prev.measure,
    minUnits: prev.minUnits,
    outliers: prev.outliers,
    exWeeks: new Set(prev.exWeeks),
    exOps: new Set(prev.exOps),
  };
}

export function AnalisisProvider({ children }: { children: ReactNode }) {
  const datosQ = useDatosProductividad();
  const configQ = useConfigProductividad();
  const guardar = useGuardarConfigProductividad();

  const config: ConfigProductividad = useMemo(
    () => ({
      horario: configQ.data?.horario ?? HORARIO_DEFAULT,
      agrupaciones: configQ.data?.agrupaciones ?? AGRUPACIONES_DEFAULT,
    }),
    [configQ.data],
  );

  const filas = useMemo(() => (datosQ.data ? decodificar(datosQ.data) : []), [datosQ.data]);
  // Errores de registro del WMS (cantidades imposibles) quedan fuera de todo el análisis.
  const { validas, excluidas } = useMemo(() => separarImposibles(filas), [filas]);
  const { base, names } = useMemo(() => buildBase(validas, config.agrupaciones), [validas, config.agrupaciones]);
  const dom = useMemo(() => construirDominio(base, names), [base, names]);
  const horas = useMemo(() => horasPorDia(config.horario.days, config.horario.pausa), [config.horario]);

  // Filtros atados a la firma del dominio: si cambia, se re-sincronizan durante el render.
  const firma = firmaDominio(dom);
  const [estado, setEstado] = useState<{ firma: string; filtros: EstadoFiltros } | null>(null);
  let filtros: EstadoFiltros;
  if (!estado || estado.firma !== firma) {
    filtros = sincronizar(estado?.filtros ?? null, dom);
    setEstado({ firma, filtros });
  } else {
    filtros = estado.filtros;
  }

  const setFiltros = useCallback(
    (cambio: (f: EstadoFiltros) => EstadoFiltros) =>
      setEstado((e) => (e ? { firma: e.firma, filtros: cambio(e.filtros) } : e)),
    [],
  );
  const resetFiltros = useCallback(
    () => setEstado((e) => (e ? { firma: e.firma, filtros: filtrosIniciales(dom, e.filtros.per) } : e)),
    [dom],
  );

  const filtrosCalculados = useDeferredValue(filtros);
  const sel = useMemo(
    () => selectObs(base, aFiltrosCore(filtrosCalculados, horas)),
    [base, filtrosCalculados, horas],
  );

  const guardarConfig = useCallback(
    async (c: ConfigProductividad) => {
      await guardar.mutateAsync(c);
    },
    [guardar],
  );

  const valor: ValorAnalisis = {
    cargando: datosQ.isPending || configQ.isPending,
    error: datosQ.error ?? configQ.error ?? null,
    base,
    names,
    dom,
    config,
    puedeConfigurar: configQ.data?.puedeConfigurar ?? false,
    guardarConfig,
    guardandoConfig: guardar.isPending,
    horas,
    filtros,
    setFiltros,
    resetFiltros,
    sel,
    excluidas,
    filtrosCalculados,
    calculando: filtrosCalculados !== filtros,
  };

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}
