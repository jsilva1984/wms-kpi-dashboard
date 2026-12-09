import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente Supabase con la SECRET KEY (bypassa RLS).
 *
 * SOLO SERVER. Úsalo exclusivamente para la Admin API de Auth
 * (p. ej. `auth.admin.inviteUserByEmail`). Para leer/escribir tablas usa
 * `crearClienteServidor()` (JWT del usuario + RLS).
 *
 * NUNCA lo importes desde componentes cliente: `SUPABASE_SECRET_KEY` no tiene
 * prefijo NEXT_PUBLIC_ y no debe llegar al navegador.
 *
 * Devuelve `null` si falta NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SECRET_KEY.
 */
export function crearClienteAdmin(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) return null;

  return createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
