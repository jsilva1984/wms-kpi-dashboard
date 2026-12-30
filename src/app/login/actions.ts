"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { getSupabaseEnv, SUPABASE_ENV_FALTANTE } from "@/lib/supabase/env";
import { crearClienteServidor } from "@/lib/supabase/server";
import { EmailUsuarioSchema, type LoginState } from "@/schemas/auth/permisos";

const CredencialesSchema = z.object({
  email: z
    .string({ error: "Ingresá tu email o usuario." })
    .trim()
    .min(1, { error: "Ingresá tu email o usuario." })
    .pipe(EmailUsuarioSchema),
  password: z
    .string({ error: "Ingresá tu contraseña." })
    .min(1, { error: "Ingresá tu contraseña." }),
});

/** Solo rutas internas: empieza con "/" y no con "//" (evita open redirect). */
function destinoSeguro(valor: FormDataEntryValue | null): string {
  if (typeof valor !== "string") return "/";
  if (!valor.startsWith("/") || valor.startsWith("//") || valor.startsWith("/\\")) {
    return "/";
  }
  return valor;
}

/** Server Function del formulario de login (para `useActionState`). */
export async function iniciarSesion(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  if (!getSupabaseEnv()) return { error: SUPABASE_ENV_FALTANTE };

  const parsed = CredencialesSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const supabase = await crearClienteServidor();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "Usuario o contraseña incorrectos." };

  // redirect() lanza internamente: debe quedar fuera de cualquier try/catch.
  redirect(destinoSeguro(formData.get("next")));
}

/** Cierra la sesión y vuelve a /login. */
export async function cerrarSesion(): Promise<void> {
  if (getSupabaseEnv()) {
    const supabase = await crearClienteServidor();
    await supabase.auth.signOut();
  }
  redirect("/login");
}
