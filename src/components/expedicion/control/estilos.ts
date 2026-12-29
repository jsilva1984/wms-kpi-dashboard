/** Clases del Control de Bultos: botones de 48 px para usar con el dedo. Literales completos para Tailwind v4. */

const BASE =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-4 text-base font-semibold transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50";

export const TACTIL_TEAL = `${BASE} bg-teal-700 text-white shadow-sm shadow-teal-500/30 hover:bg-teal-800 focus-visible:ring-teal-500`;

export const TACTIL_TEAL_SUAVE = `${BASE} border border-teal-500/40 bg-teal-500/10 text-teal-700 hover:bg-teal-500/20 focus-visible:ring-teal-500 dark:text-teal-300`;

export const TACTIL_ROSE_SUAVE = `${BASE} border border-rose-500/40 bg-rose-500/10 text-rose-700 hover:bg-rose-500/20 focus-visible:ring-rose-500 dark:text-rose-300`;
