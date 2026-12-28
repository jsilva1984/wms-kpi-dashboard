"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { GuiasApiError, pedirPdfGuias, useResultadoGuias } from "@/hooks/queries/useGuias";
import { partirEnTandas } from "@/lib/expedicion/filtrarGuias";
import { imprimirBlob, leerModoAutomatico, suscribirModoAutomatico } from "@/lib/expedicion/imprimirPdf";
import { guiasKeys, type Guia } from "@/schemas/expedicion/guias";

/** Margen que necesita la impresora entre una guía y la siguiente. */
const ESPERA_ENTRE_GUIAS_MS = 7_000;
/** Con diálogo, el usuario puede tardar: el PDF se conserva más tiempo para no cortarle la impresión. */
const LIMPIEZA_CON_DIALOGO_MS = 10 * 60_000;

/* ---------------- Tipos ---------------- */

export type EstadoFila = "espera" | "imprimiendo" | "enviada" | "fallo";

export interface FallaGuia {
  cabId: number;
  numero: number;
  mensaje: string;
}

export interface Corrida {
  /** `sinRegistrar`: el papel salió, pero el servidor no lo anotó. Frena todo hasta resolverlo. */
  fase: "imprimiendo" | "pregunta" | "sinRegistrar" | "final";
  automatico: boolean;
  /** Filas de la tabla al empezar: el refetch no las saca mientras dura la corrida. */
  filas: readonly Guia[];
  total: number;
  /** Mandadas a la impresora (en modo normal, confirmadas por el usuario). */
  enviadas: number;
  /** El usuario respondió que no salieron. */
  noSalieron: number;
  estados: ReadonlyMap<number, EstadoFila>;
  fallas: readonly FallaGuia[];
  enCurso: readonly Guia[];
  tanda: number;
  tandas: number;
  deteniendo: boolean;
  registrando: boolean;
  errorRegistro: string | null;
  /** Números que salieron y quedaron sin registrar porque el usuario cerró el aviso. */
  sinRegistro: readonly number[];
}

type ResultadoPdf = { ok: true; blob: Blob } | { ok: false; error: unknown };

/* ---------------- Auxiliares ---------------- */

const mensajeDe = (e: unknown): string => (e instanceof Error && e.message ? e.message : "Error desconocido.");
const idsDe = (guias: readonly Guia[]): number[] => guias.map((g) => g.cabId);

function conEstado(
  estados: ReadonlyMap<number, EstadoFila>,
  guias: readonly Guia[],
  estado: EstadoFila | null
): ReadonlyMap<number, EstadoFila> {
  const copia = new Map(estados);
  for (const g of guias) {
    if (estado) copia.set(g.cabId, estado);
    else copia.delete(g.cabId);
  }
  return copia;
}

/** Espera que se corta apenas se pide detener. */
function esperar(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const listo = () => {
      window.clearTimeout(reloj);
      signal.removeEventListener("abort", listo);
      resolve();
    };
    const reloj = window.setTimeout(listo, ms);
    signal.addEventListener("abort", listo);
  });
}

/** ¿Esta PC imprime sin diálogo? (en el servidor y al hidratar: no). */
export function useModoAutomatico(): boolean {
  return useSyncExternalStore(suscribirModoAutomatico, leerModoAutomatico, () => false);
}

/* ---------------- Hook ---------------- */

/**
 * Selección e impresión de guías, compartido por Para imprimir y Guías impresas (`reimpresion`).
 * Automático: de a una y sin preguntar. Normal: tandas en un solo PDF y, después del diálogo, pregunta si salieron.
 */
export function useImprimirGuias({ reimpresion }: { reimpresion: boolean }) {
  const qc = useQueryClient();
  const { mutateAsync: registrar } = useResultadoGuias();
  const automatico = useModoAutomatico();

  const [seleccion, setSeleccion] = useState<ReadonlySet<number>>(() => new Set());
  const [corrida, setCorrida] = useState<Corrida | null>(null);

  // Candado síncrono contra doble click (el estado de React llega un render tarde).
  const ocupado = useRef(false);
  const control = useRef<AbortController | null>(null);
  const responder = useRef<((salieron: boolean) => void) | null>(null);

  const activa = corrida !== null && corrida.fase !== "final";

  // Al salir de la pantalla no se manda ninguna guía más.
  useEffect(() => () => control.current?.abort(), []);

  useEffect(() => {
    if (!activa) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [activa]);

  const cambiar = (f: (c: Corrida) => Partial<Corrida>) => setCorrida((c) => (c ? { ...c, ...f(c) } : c));

  const tipo = reimpresion ? ("reimpresion" as const) : ("impresion" as const);

  /** Nunca rechaza: el PDF adelantado puede fallar antes de que alguien lo espere. */
  const pedirPdf = (guias: readonly Guia[], signal: AbortSignal): Promise<ResultadoPdf> =>
    pedirPdfGuias({ cabIds: idsDe(guias), reimpresion }, signal).then(
      (blob): ResultadoPdf => ({ ok: true, blob }),
      (error: unknown): ResultadoPdf => ({ ok: false, error })
    );

  const empezarGuias = (guias: readonly Guia[], tanda: number) =>
    cambiar((c) => ({ fase: "imprimiendo", enCurso: guias, tanda, estados: conEstado(c.estados, guias, "imprimiendo") }));

  const anotarFalla = (guias: readonly Guia[], mensaje: string) =>
    cambiar((c) => ({
      estados: conEstado(c.estados, guias, "fallo"),
      fallas: [...c.fallas, ...guias.map((g) => ({ cabId: g.cabId, numero: g.numero, mensaje }))],
    }));

  /** Ya salieron: se sacan de la selección para no imprimirlas dos veces por error. */
  const anotarEnviadas = (guias: readonly Guia[]) => {
    cambiar((c) => ({ enviadas: c.enviadas + guias.length, estados: conEstado(c.estados, guias, "enviada") }));
    setSeleccion((s) => {
      const copia = new Set(s);
      for (const g of guias) copia.delete(g.cabId);
      return copia;
    });
  };

  /** false = no quedó registrado: la corrida se frena y NO se vuelve a imprimir. */
  const registrarOk = async (guias: readonly Guia[]): Promise<boolean> => {
    try {
      await registrar({ cabIds: idsDe(guias), tipo, resultado: "ok", mensaje: null });
      return true;
    } catch (e) {
      cambiar(() => ({ fase: "sinRegistrar", enCurso: guias, errorRegistro: mensajeDe(e) }));
      return false;
    }
  };

  const terminar = () => {
    cambiar(() => ({ fase: "final", enCurso: [], registrando: false }));
    ocupado.current = false;
    void qc.invalidateQueries({ queryKey: guiasKeys.todo });
  };

  /* ---- Automático: de a una ---- */

  const correrAutomatico = async (guias: readonly Guia[], signal: AbortSignal): Promise<boolean> => {
    let adelantado: Promise<ResultadoPdf> | null = null;
    for (let i = 0; i < guias.length; i += 1) {
      if (signal.aborted) return true;
      const actual = [guias[i]];
      const haySiguiente = i + 1 < guias.length;
      empezarGuias(actual, i + 1);

      const pdf: ResultadoPdf = await (adelantado ?? pedirPdf(actual, signal));
      if (signal.aborted) return true;
      adelantado = haySiguiente ? pedirPdf([guias[i + 1]], signal) : null;

      let falla: unknown = pdf.ok ? null : pdf.error;
      if (pdf.ok) {
        try {
          await imprimirBlob(pdf.blob);
        } catch (e) {
          falla = e;
        }
      }

      if (falla !== null) {
        const mensaje = mensajeDe(falla);
        anotarFalla(actual, mensaje);
        if (!(falla instanceof GuiasApiError && falla.codigo === "YA_IMPRESA")) {
          try {
            await registrar({ cabIds: idsDe(actual), tipo, resultado: "error", mensaje: mensaje.slice(0, 1000) });
          } catch {
            // El motivo igual queda en el resumen de esta pantalla; la guía sigue pendiente.
          }
        }
        continue;
      }

      anotarEnviadas(actual);
      if (!(await registrarOk(actual))) return false;
      if (haySiguiente) await esperar(ESPERA_ENTRE_GUIAS_MS, signal);
    }
    return true;
  };

  /* ---- Normal: tandas con diálogo del navegador ---- */

  const correrConDialogo = async (tandas: readonly Guia[][], signal: AbortSignal): Promise<boolean> => {
    for (const [i, tanda] of tandas.entries()) {
      if (signal.aborted) return true;
      empezarGuias(tanda, i + 1);

      const pdf = await pedirPdf(tanda, signal);
      if (signal.aborted) return true;
      if (!pdf.ok) {
        anotarFalla(tanda, mensajeDe(pdf.error));
        continue;
      }
      try {
        await imprimirBlob(pdf.blob, LIMPIEZA_CON_DIALOGO_MS);
      } catch (e) {
        anotarFalla(tanda, mensajeDe(e));
        continue;
      }

      const respuesta = new Promise<boolean>((resolve) => {
        responder.current = resolve;
      });
      cambiar(() => ({ fase: "pregunta" }));
      const salieron = await respuesta;
      cambiar(() => ({ fase: "imprimiendo" }));

      if (!salieron) {
        cambiar((c) => ({ noSalieron: c.noSalieron + tanda.length, estados: conEstado(c.estados, tanda, null) }));
        continue;
      }
      anotarEnviadas(tanda);
      if (!(await registrarOk(tanda))) return false;
    }
    return true;
  };

  /* ---- Acciones ---- */

  /** `elegidas` en el orden de la tabla; `filas` = lo que se ve ahora. */
  const imprimir = async (elegidas: readonly Guia[], filas: readonly Guia[]) => {
    if (ocupado.current || elegidas.length === 0) return;
    ocupado.current = true;
    const abort = new AbortController();
    control.current = abort;
    const tandas = partirEnTandas(elegidas);
    setCorrida({
      fase: "imprimiendo",
      automatico,
      filas,
      total: elegidas.length,
      enviadas: 0,
      noSalieron: 0,
      estados: conEstado(new Map(), elegidas, "espera"),
      fallas: [],
      enCurso: [],
      tanda: 1,
      tandas: automatico ? elegidas.length : tandas.length,
      deteniendo: false,
      registrando: false,
      errorRegistro: null,
      sinRegistro: [],
    });
    const completa = automatico
      ? await correrAutomatico(elegidas, abort.signal)
      : await correrConDialogo(tandas, abort.signal);
    if (completa) terminar();
    else abort.abort(); // corta el PDF que se había adelantado
  };

  const detener = () => {
    cambiar(() => ({ deteniendo: true }));
    control.current?.abort();
  };

  const responderSalieron = (salieron: boolean) => {
    const resolver = responder.current;
    responder.current = null;
    resolver?.(salieron);
  };

  /** Solo vuelve a registrar; no imprime. */
  const reintentarRegistro = async () => {
    if (!corrida || corrida.fase !== "sinRegistrar" || corrida.registrando) return;
    cambiar(() => ({ registrando: true }));
    if (await registrarOk(corrida.enCurso)) terminar();
    else cambiar(() => ({ registrando: false }));
  };

  const descartarRegistro = () => {
    cambiar((c) => ({ sinRegistro: c.enCurso.map((g) => g.numero) }));
    terminar();
  };

  const cerrarResumen = () => setCorrida((c) => (c?.fase === "final" ? null : c));

  return {
    automatico,
    corrida,
    /** Hay una impresión en curso o un registro sin resolver. */
    activa,
    seleccion,
    setSeleccion,
    imprimir,
    detener,
    responderSalieron,
    reintentarRegistro,
    descartarRegistro,
    cerrarResumen,
  };
}

export type ImpresionGuias = ReturnType<typeof useImprimirGuias>;
