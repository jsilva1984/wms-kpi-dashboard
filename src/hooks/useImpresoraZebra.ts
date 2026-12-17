"use client";

import { useCallback, useRef, useState } from "react";
import type { DispositivoZebra, ErrorZebra, EstadoZebra } from "@/schemas/exportaciones/zebra";

/**
 * Conexión con Zebra Browser Print desde la pantalla (sin servidor de por medio).
 *
 * NO busca solo al montar: la primera llamada a 127.0.0.1 dispara el cartel de "acceso a la red local" del navegador,
 * así que se activa con `conectar()` (botón "Conectar con la Zebra"). La lógica (`@/lib/exportaciones/zebra`) se carga
 * con `import()` recién al usarla.
 */

export type FaseZebra = "inactivo" | "buscando" | "lista" | "error";

export interface EstadoConexionZebra {
  fase: FaseZebra;
  base: string | null;
  impresoras: DispositivoZebra[];
  elegida: DispositivoZebra | null;
  /** Último estado leído (~HS) de la elegida; `undefined` mientras no se leyó. */
  estado?: EstadoZebra;
  /** En fase "error": por qué no se pudo conectar. En fase "lista": por qué no se pudo leer el estado. */
  error?: string;
}

export type ResultadoImpresionZebra = { ok: true } | { ok: false; mensaje: string; detalle: ErrorZebra | null };

const INICIAL: EstadoConexionZebra = { fase: "inactivo", base: null, impresoras: [], elegida: null };

const cargarZebra = () => import("@/lib/exportaciones/zebra");

/** Mensaje legible de cualquier cosa lanzada por la lógica de Zebra (FallaZebra o no). */
async function describir(err: unknown): Promise<{ mensaje: string; detalle: ErrorZebra | null }> {
  try {
    const { FallaZebra, mensajeDeFalla } = await cargarZebra();
    if (err instanceof FallaZebra) return { mensaje: mensajeDeFalla(err.detalle), detalle: err.detalle };
  } catch {
    // Si ni siquiera se pudo cargar el módulo, cae al genérico.
  }
  const texto = err instanceof Error && err.message ? err.message : String(err);
  return { mensaje: `Error inesperado al hablar con la Zebra: ${texto}`, detalle: null };
}

export function useImpresoraZebra() {
  const [st, setSt] = useState<EstadoConexionZebra>(INICIAL);
  const [leyendoEstado, setLeyendoEstado] = useState(false);
  // Espejo del estado para los callbacks (y para descartar respuestas viejas).
  const ref = useRef<EstadoConexionZebra>(INICIAL);
  const pedidoEstado = useRef(0);

  const actualizar = useCallback((cambio: Partial<EstadoConexionZebra> | ((s: EstadoConexionZebra) => EstadoConexionZebra)) => {
    const sig = typeof cambio === "function" ? cambio(ref.current) : { ...ref.current, ...cambio };
    ref.current = sig;
    setSt(sig);
  }, []);

  /** Lee ~HS de `d` (sin imprimir). Una respuesta de una impresora que ya no es la elegida se descarta. */
  const leerEstadoDe = useCallback(
    async (base: string, d: DispositivoZebra) => {
      const n = ++pedidoEstado.current;
      setLeyendoEstado(true);
      try {
        const { leerEstado } = await cargarZebra();
        const estado = await leerEstado(base, d);
        if (n !== pedidoEstado.current) return;
        actualizar({ estado, error: undefined });
      } catch (err) {
        if (n !== pedidoEstado.current) return;
        const { mensaje } = await describir(err);
        actualizar({ estado: undefined, error: mensaje });
      } finally {
        if (n === pedidoEstado.current) setLeyendoEstado(false);
      }
    },
    [actualizar]
  );

  const conectar = useCallback(async () => {
    pedidoEstado.current++;
    setLeyendoEstado(false);
    // Reemplazo completo (no merge): no arrastra estado/error de una conexión anterior.
    actualizar(() => ({ ...INICIAL, fase: "buscando" }));
    try {
      const zebra = await cargarZebra();
      const base = await zebra.buscarServicio();
      const { impresoras, predeterminada } = await zebra.listarImpresoras(base);
      if (impresoras.length === 0) {
        const error = zebra.mensajeDeFalla({ tipo: "sin_impresoras" });
        actualizar(() => ({ ...INICIAL, fase: "error", base, error }));
        return;
      }
      const recordada = zebra.impresoraRecordada();
      const elegida =
        impresoras.find((i) => i.uid === recordada) ??
        (predeterminada ? impresoras.find((i) => i.uid === predeterminada.uid) : undefined) ??
        impresoras[0];
      actualizar({ fase: "lista", base, impresoras, elegida, estado: undefined, error: undefined });
      void leerEstadoDe(base, elegida);
    } catch (err) {
      const { mensaje } = await describir(err);
      actualizar(() => ({ ...INICIAL, fase: "error", error: mensaje }));
    }
  }, [actualizar, leerEstadoDe]);

  const elegir = useCallback(
    async (uid: string) => {
      const { base, impresoras } = ref.current;
      const d = impresoras.find((i) => i.uid === uid);
      if (!base || !d) return;
      actualizar({ elegida: d, estado: undefined, error: undefined });
      try {
        const { recordarImpresora } = await cargarZebra();
        recordarImpresora(uid);
      } catch {
        // Recordarla es una comodidad: si falla, se elige igual.
      }
      void leerEstadoDe(base, d);
    },
    [actualizar, leerEstadoDe]
  );

  const refrescarEstado = useCallback(async () => {
    const { base, elegida } = ref.current;
    if (!base || !elegida) return;
    await leerEstadoDe(base, elegida);
  }, [leerEstadoDe]);

  /** Manda los ZPL (uno por rótulo) a la elegida. No lanza: devuelve el resultado con el mensaje listo para mostrar. */
  const imprimir = useCallback(
    async (zpls: readonly string[], onProgreso?: (enviados: number, total: number) => void): Promise<ResultadoImpresionZebra> => {
      const { base, elegida } = ref.current;
      if (!base || !elegida) {
        return { ok: false, mensaje: "No hay una impresora Zebra elegida.", detalle: null };
      }
      try {
        const { imprimirRotulos } = await cargarZebra();
        await imprimirRotulos(base, elegida, zpls, onProgreso);
        return { ok: true };
      } catch (err) {
        const r = await describir(err);
        // Si la impresora dejó de estar lista, se refleja en el indicador sin volver a preguntar.
        if (r.detalle?.tipo === "impresora_no_lista") {
          actualizar({ estado: { lista: false, problemas: r.detalle.problemas } });
        }
        return { ok: false, ...r };
      }
    },
    [actualizar]
  );

  return { ...st, leyendoEstado, conectar, elegir, refrescarEstado, imprimir };
}

export type ImpresoraZebra = ReturnType<typeof useImpresoraZebra>;
