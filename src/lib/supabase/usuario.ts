import type { SupabaseClient } from "@supabase/supabase-js";

export type UsuarioVerificado = { id: string; email: string };

/**
 * Usuario de la sesión actual, o `null` si no hay sesión válida.
 *
 * getClaims() comprueba firma y vencimiento del JWT en este servidor, con la clave
 * pública de Supabase en memoria: evita un viaje a Supabase Auth por request. Si el
 * token venció lo renueva, y si no está firmado con clave asimétrica cae en getUser().
 *
 * Una sesión revocada sigue valiendo hasta que vence su token. Los permisos no:
 * getSesion() los lee de la base cada vez. Para acciones sobre la propia cuenta
 * (cambiar la contraseña) usar getUser().
 */
export async function usuarioVerificado(
  supabase: Pick<SupabaseClient, "auth">,
): Promise<UsuarioVerificado | null> {
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data) return null;
  const { sub, email } = data.claims;
  if (!sub) return null;
  return { id: sub, email: typeof email === "string" ? email : "" };
}
