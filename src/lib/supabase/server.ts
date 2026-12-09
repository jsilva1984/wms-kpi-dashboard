import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

import { getSupabaseEnv, SUPABASE_ENV_FALTANTE } from "@/lib/supabase/env";

/**
 * Cliente Supabase para Server Components, Route Handlers y Server Functions.
 * Crear uno NUEVO por request (nunca compartirlo entre requests).
 * Lanza un Error claro si falta la configuración de entorno.
 */
export async function crearClienteServidor(): Promise<SupabaseClient> {
  const env = getSupabaseEnv();
  if (!env) throw new Error(SUPABASE_ENV_FALTANTE);

  const cookieStore = await cookies();

  return createServerClient(env.url, env.publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // En Server Components no se pueden escribir cookies. Es seguro
          // ignorarlo: `src/proxy.ts` refresca la sesión en cada request.
        }
      },
    },
  });
}
