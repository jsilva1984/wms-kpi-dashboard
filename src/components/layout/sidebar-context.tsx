"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

const STORAGE_KEY = "wms.sidebar.collapsed";

interface SidebarContextValue {
  /** Sidebar de escritorio colapsado (solo iconos). */
  collapsed: boolean;
  toggleCollapsed: () => void;
  /** Drawer móvil (< md) abierto. */
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
}

const SidebarContext = createContext<SidebarContextValue | null>(null);

export function SidebarProvider({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Leer preferencia tras montar para evitar hydration mismatch.
  useEffect(() => {
    try {
      if (window.localStorage.getItem(STORAGE_KEY) === "1") setCollapsed(true);
    } catch {
      // localStorage no disponible (modo privado, etc.)
    }
  }, []);

  // Cerrar el drawer con Escape.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignorar
      }
      return next;
    });
  }, []);

  const value = useMemo<SidebarContextValue>(
    () => ({ collapsed, toggleCollapsed, mobileOpen, setMobileOpen }),
    [collapsed, toggleCollapsed, mobileOpen]
  );

  return <SidebarContext.Provider value={value}>{children}</SidebarContext.Provider>;
}

/**
 * Cierra el drawer móvil al navegar. Lee la URL (usePathname), así que con
 * cacheComponents va dentro de `<Suspense fallback={null}>` en el layout: de lo
 * contrario las rutas con params dinámicos no pueden prerenderizar el shell.
 */
export function CerrarDrawerAlNavegar() {
  const pathname = usePathname();
  const { setMobileOpen } = useSidebar();
  const [ultimo, setUltimo] = useState(pathname);
  if (ultimo !== pathname) {
    // Ajuste de estado durante el render al cambiar la ruta (sin efecto).
    setUltimo(pathname);
    setMobileOpen(false);
  }
  return null;
}

export function useSidebar(): SidebarContextValue {
  const ctx = useContext(SidebarContext);
  if (!ctx) {
    throw new Error("useSidebar debe usarse dentro de <SidebarProvider>");
  }
  return ctx;
}
