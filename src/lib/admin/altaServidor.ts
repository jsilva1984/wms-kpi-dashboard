import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { getSupabaseEnv } from "@/lib/supabase/env";
import type { AdminError, CrearUsuarioInput, UsuarioCreado } from "@/schemas/admin/admin";
import type { Permiso } from "@/schemas/auth/permisos";

/**
 * Alta de usuarios. SOLO SERVIDOR: es el único lugar que usa SUPABASE_SECRET_KEY, que saltea la RLS.
 * Se llama desde una ruta `conAdmin`. Con esa clave solo se crea la cuenta; el nombre y los permisos se
 * escriben con la sesión del admin, así quedan en la auditoría a su nombre.
 */

type Resultado =
  | { ok: true; usuario: UsuarioCreado }
  | { ok: false; error: AdminError["error"]; mensaje: string; status: number };

const SIN_CONFIGURAR: Extract<Resultado, { ok: false }> = {
  ok: false,
  error: "SIN_CONFIGURAR",
  mensaje: "Falta la clave para crear usuarios. Cargá SUPABASE_SECRET_KEY en Vercel y volvé a desplegar.",
  status: 503,
};

function clienteSecreto(): SupabaseClient | null {
  const env = getSupabaseEnv();
  const clave = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!env || !clave) return null;
  return createClient(env.url, clave, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** Suma de los permisos de las plantillas, en cada marca. */
export function permisosDePlantillas(
  plantillas: readonly { permisos: readonly string[] }[],
  marcaIds: readonly string[],
): { marcaId: string; permiso: string }[] {
  const permisos = [...new Set(plantillas.flatMap((p) => p.permisos))];
  return [...new Set(marcaIds)].flatMap((marcaId) => permisos.map((permiso) => ({ marcaId, permiso })));
}

/** `supabase` = cliente con la sesión del admin. */
export async function crearUsuario(
  supabase: SupabaseClient,
  adminId: string,
  { email, nombre, password, plantillaIds, marcaIds }: CrearUsuarioInput,
): Promise<Resultado> {
  const secreto = clienteSecreto();
  if (!secreto) return SIN_CONFIGURAR;

  // Antes de crear nada: si una plantilla ya no existe, no se crea la cuenta.
  let otorgar: { marcaId: string; permiso: string }[] = [];
  if (plantillaIds.length > 0) {
    if (marcaIds.length === 0) {
      return { ok: false, error: "DATOS_INVALIDOS", mensaje: "Elegí en qué marcas van los permisos.", status: 400 };
    }
    const ids = [...new Set(plantillaIds)];
    const { data, error } = await supabase
      .from("plantillas_permisos")
      .select("permisos")
      .in("id", ids)
      .overrideTypes<{ permisos: Permiso[] }[], { merge: false }>();
    if (error) throw new Error(`Error leyendo plantillas: ${error.message}`);
    if (data.length !== ids.length) {
      return { ok: false, error: "NO_ENCONTRADO", mensaje: "Una de las plantillas elegidas ya no existe.", status: 404 };
    }
    otorgar = permisosDePlantillas(data, marcaIds);
  }

  const { data, error } = await secreto.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { creado_por: adminId },
  });
  if (error) {
    if (error.code === "email_exists" || error.code === "user_already_exists") {
      return { ok: false, error: "YA_EXISTE", mensaje: "Ya tenía cuenta: no se modificó.", status: 409 };
    }
    if (error.code === "weak_password") {
      return { ok: false, error: "DATOS_INVALIDOS", mensaje: "La contraseña es demasiado débil.", status: 400 };
    }
    if (error.status === 401 || error.status === 403) {
      return { ...SIN_CONFIGURAR, mensaje: "Supabase rechazó la clave. Revisá SUPABASE_SECRET_KEY en Vercel." };
    }
    // Nunca se registra el pedido: lleva la contraseña.
    throw new Error(`createUser falló: ${error.code ?? error.status ?? "sin código"}`);
  }

  const userId = data.user.id;
  const avisos: string[] = [];

  const perfil = await supabase.from("perfiles").update({ nombre }).eq("user_id", userId).select("user_id");
  if (perfil.error || perfil.data.length === 0) avisos.push("no se guardó el nombre");

  let permisos = 0;
  if (otorgar.length > 0) {
    const r = await supabase.rpc("aplicar_permisos", { p_user: userId, p_otorgar: otorgar, p_revocar: [] });
    if (r.error) avisos.push("no se dieron los permisos");
    else permisos = otorgar.length;
  }

  return {
    ok: true,
    usuario: {
      userId,
      email,
      permisos,
      aviso: avisos.length > 0 ? `La cuenta quedó creada, pero ${avisos.join(" y ")}. Completalo desde Editar permisos.` : null,
    },
  };
}
