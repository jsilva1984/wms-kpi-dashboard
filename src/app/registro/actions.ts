"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getSupabaseEnv, SUPABASE_ENV_FALTANTE } from "@/lib/supabase/env";
import { crearClienteServidor } from "@/lib/supabase/server";
import type { RegistroState } from "@/schemas/auth/permisos";

const RegistroSchema = z
  .object({
    nombre: z
      .string({ error: "Ingresá tu nombre." })
      .trim()
      .min(1, { error: "Ingresá tu nombre." })
      .max(120, { error: "El nombre es demasiado largo." }),
    email: z
      .string({ error: "Ingresá tu email." })
      .trim()
      .toLowerCase()
      .pipe(z.email({ error: "El email no es válido." })),
    password: z
      .string({ error: "Ingresá una contraseña." })
      .min(8, { error: "La contraseña debe tener al menos 8 caracteres." })
      .max(72, { error: "La contraseña no puede superar los 72 caracteres." }),
    confirmacion: z.string({ error: "Repetí la contraseña." }),
  })
  .refine((v) => v.password === v.confirmacion, {
    error: "Las contraseñas no coinciden.",
    path: ["confirmacion"],
  });

/** Origen público del pedido (para el enlace de confirmación del email). */
async function origenDelPedido(): Promise<string | null> {
  const h = await headers();
  const origin = h.get("origin");
  if (origin) return origin;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return null;
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * Server Function de /registro (para `useActionState`).
 * Crea la cuenta en Supabase Auth; el trigger `crear_perfil` arma el perfil
 * (sin permisos). Si Supabase pide confirmar el email, devuelve
 * `confirmarEmail: true`; si no, la sesión ya queda creada → redirect("/").
 */
export async function registrarse(
  _prev: RegistroState,
  formData: FormData,
): Promise<RegistroState> {
  if (!getSupabaseEnv()) return { error: SUPABASE_ENV_FALTANTE, confirmarEmail: false };

  const parsed = RegistroSchema.safeParse({
    nombre: formData.get("nombre"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmacion: formData.get("confirmacion"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos.", confirmarEmail: false };
  }
  const { nombre, email, password } = parsed.data;

  const origen = await origenDelPedido();
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { nombre },
      ...(origen ? { emailRedirectTo: `${origen}/auth/confirmar?next=/` } : {}),
    },
  });

  if (error) {
    switch (error.code) {
      case "user_already_exists":
      case "email_exists":
        return {
          error: "Ya existe una cuenta con ese email. Ingresá desde la pantalla de login.",
          confirmarEmail: false,
        };
      case "weak_password":
        return { error: "La contraseña es demasiado débil. Probá con una más larga.", confirmarEmail: false };
      case "signup_disabled":
        return { error: "El registro de cuentas nuevas está deshabilitado.", confirmarEmail: false };
      case "over_email_send_rate_limit":
        return {
          error: "Se alcanzó el límite de emails por ahora. Probá de nuevo en un rato.",
          confirmarEmail: false,
        };
      default:
        console.error("[registro] signUp falló:", error.code, error.message);
        return { error: "No se pudo crear la cuenta. Probá de nuevo.", confirmarEmail: false };
    }
  }

  // Sin confirmación de email: la sesión ya está creada.
  if (data.session) redirect("/");

  // Con confirmación (o email ya registrado, que Supabase no revela): mismo mensaje.
  return { error: null, confirmarEmail: true };
}
