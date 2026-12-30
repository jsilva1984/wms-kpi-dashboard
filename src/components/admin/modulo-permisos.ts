import { MODULOS, PERMISOS, moduloDePermiso, type Modulo, type Permiso } from "@/schemas/auth/permisos";

/* ---------------- Estilos por módulo ---------------- */

export const MODULO_ESTILO: Record<
  Modulo,
  { texto: string; fondo: string; barra: string; accent: string }
> = {
  exportaciones: {
    texto: "text-indigo-700 dark:text-indigo-300",
    fondo: "bg-indigo-500/10",
    barra: "bg-indigo-500",
    accent: "accent-indigo-500",
  },
  expedicion: {
    texto: "text-teal-700 dark:text-teal-300",
    fondo: "bg-teal-500/10",
    barra: "bg-teal-500",
    accent: "accent-teal-500",
  },
  precios: {
    texto: "text-amber-700 dark:text-amber-300",
    fondo: "bg-amber-500/10",
    barra: "bg-amber-500",
    accent: "accent-amber-500",
  },
  ciclo: {
    texto: "text-violet-700 dark:text-violet-300",
    fondo: "bg-violet-500/10",
    barra: "bg-violet-500",
    accent: "accent-violet-500",
  },
  pack_hold: {
    texto: "text-fuchsia-700 dark:text-fuchsia-300",
    fondo: "bg-fuchsia-500/10",
    barra: "bg-fuchsia-500",
    accent: "accent-fuchsia-500",
  },
  remanentes: {
    texto: "text-teal-700 dark:text-teal-300",
    fondo: "bg-teal-500/10",
    barra: "bg-teal-500",
    accent: "accent-teal-500",
  },
  carga_inicial: {
    texto: "text-orange-700 dark:text-orange-300",
    fondo: "bg-orange-500/10",
    barra: "bg-orange-500",
    accent: "accent-orange-500",
  },
  despacho: {
    texto: "text-sky-700 dark:text-sky-300",
    fondo: "bg-sky-500/10",
    barra: "bg-sky-500",
    accent: "accent-sky-500",
  },
  productividad: {
    texto: "text-cyan-700 dark:text-cyan-300",
    fondo: "bg-cyan-500/10",
    barra: "bg-cyan-500",
    accent: "accent-cyan-500",
  },
  noecom: {
    texto: "text-emerald-700 dark:text-emerald-300",
    fondo: "bg-emerald-500/10",
    barra: "bg-emerald-500",
    accent: "accent-emerald-500",
  },
  ecom: {
    texto: "text-violet-700 dark:text-violet-300",
    fondo: "bg-violet-500/10",
    barra: "bg-violet-500",
    accent: "accent-violet-500",
  },
  produccion: {
    texto: "text-amber-700 dark:text-amber-300",
    fondo: "bg-amber-500/10",
    barra: "bg-amber-500",
    accent: "accent-amber-500",
  },
};

/** Permisos agrupados por módulo, en el orden del catálogo. */
export const GRUPOS_PERMISOS: ReadonlyArray<{ modulo: Modulo; permisos: readonly Permiso[] }> = MODULOS.map(
  (modulo) => ({ modulo, permisos: PERMISOS.filter((p) => moduloDePermiso(p) === modulo) })
);
