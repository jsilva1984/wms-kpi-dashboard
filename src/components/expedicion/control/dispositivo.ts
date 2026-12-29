"use client";

import { useEffect, useSyncExternalStore } from "react";

import type { ResultadoLectura } from "@/lib/expedicion/control";

const VIBRACION: Record<ResultadoLectura, number | number[]> = {
  nuevo: 80,
  repetido: [80, 60, 80],
  ajeno: [200, 100, 200],
};

export function vibrar(resultado: ResultadoLectura): void {
  if ("vibrate" in navigator) navigator.vibrate(VIBRACION[resultado]);
}

function suscribirVisible(oyente: () => void) {
  document.addEventListener("visibilitychange", oyente);
  return () => document.removeEventListener("visibilitychange", oyente);
}

/** ¿La pestaña está a la vista? */
export function useVisible(): boolean {
  return useSyncExternalStore(
    suscribirVisible,
    () => document.visibilityState === "visible",
    () => false
  );
}

/** Evita que la pantalla se apague, si el navegador lo permite. */
export function usePantallaEncendida(): void {
  const visible = useVisible();
  // El navegador suelta el bloqueo al ocultar la pestaña: se pide de nuevo al volver.
  useEffect(() => {
    if (!visible || !("wakeLock" in navigator)) return;
    let vigente = true;
    let bloqueo: WakeLockSentinel | null = null;
    const soltar = (b: WakeLockSentinel) => void b.release().catch(() => undefined);
    navigator.wakeLock.request("screen").then(
      (b) => {
        if (vigente) bloqueo = b;
        else soltar(b);
      },
      () => undefined
    );
    return () => {
      vigente = false;
      if (bloqueo) soltar(bloqueo);
    };
  }, [visible]);
}
