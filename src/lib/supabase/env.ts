/**
 * Lee la configuración pública de Supabase. Devuelve `null` si falta alguna
 * variable, para que el build y el entorno local no se rompan sin `.env`.
 *
 * Importante: se accede a `process.env.NEXT_PUBLIC_*` de forma literal para que
 * Next.js pueda inlinear los valores en el bundle del navegador.
 */
export function getSupabaseEnv(): { url: string; publishableKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) return null;
  return { url, publishableKey };
}

/** Mensaje estándar cuando falta la configuración de Supabase. */
export const SUPABASE_ENV_FALTANTE =
  "Falta configurar Supabase (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).";
