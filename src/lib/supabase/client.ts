import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getSupabaseEnv, SUPABASE_ENV_FALTANTE } from "@/lib/supabase/env";

/** Singleton por módulo: un único cliente en el navegador. */
let cliente: SupabaseClient | null = null;

/**
 * Cliente Supabase para Client Components. Usa cookies (document.cookie) para
 * que la sesión sea legible también desde el servidor.
 * Lanza un Error claro si falta la configuración de entorno.
 */
export function crearClienteNavegador(): SupabaseClient {
  if (cliente) return cliente;
  const env = getSupabaseEnv();
  if (!env) throw new Error(SUPABASE_ENV_FALTANTE);
  cliente = createBrowserClient(env.url, env.publishableKey);
  return cliente;
}
