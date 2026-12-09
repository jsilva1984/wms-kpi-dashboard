"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
} from "react";
import type { MarcaSeleccionada } from "@/schemas/auth/permisos";

const STORAGE_KEY = "wms.marca";

interface MarcaContextValue {
  /** "todas" o el `Marca.id` elegido en el selector global. */
  marcaSeleccionada: MarcaSeleccionada;
  setMarcaSeleccionada: (marca: MarcaSeleccionada) => void;
}

const MarcaContext = createContext<MarcaContextValue | null>(null);

/* Store externo sobre localStorage: el server (y la hidratación) ven "todas". */
const listeners = new Set<() => void>();

function leerGuardada(): MarcaSeleccionada {
  try {
    return window.localStorage.getItem(STORAGE_KEY) || "todas";
  } catch {
    return "todas"; // localStorage no disponible
  }
}

function suscribir(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function MarcaProvider({ children }: { children: React.ReactNode }) {
  const marcaSeleccionada = useSyncExternalStore(suscribir, leerGuardada, () => "todas");

  const setMarcaSeleccionada = useCallback((marca: MarcaSeleccionada) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, marca);
    } catch {
      // ignorar
    }
    listeners.forEach((l) => l());
  }, []);

  const value = useMemo<MarcaContextValue>(
    () => ({ marcaSeleccionada, setMarcaSeleccionada }),
    [marcaSeleccionada, setMarcaSeleccionada]
  );

  return <MarcaContext.Provider value={value}>{children}</MarcaContext.Provider>;
}

export function useMarca(): MarcaContextValue {
  const ctx = useContext(MarcaContext);
  if (!ctx) {
    throw new Error("useMarca debe usarse dentro de <MarcaProvider>");
  }
  return ctx;
}
