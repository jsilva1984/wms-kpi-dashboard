"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { getSupabaseEnv, SUPABASE_ENV_FALTANTE } from "@/lib/supabase/env";
import { crearClienteServidor } from "@/lib/supabase/server";
import type { ContrasenaState } from "@/schemas/admin/admin";

const ContrasenaSchema = z
  .object({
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

/**
 * Server Function de /cuenta/contrasena (para `useActionState`).
 * Define la contraseña del usuario con sesión activa (tras aceptar la
 * invitación o un enlace de recuperación). Éxito → redirect("/").
 */
export async function definirContrasena(
  _prev: ContrasenaState,
  formData: FormData,
): Promise<ContrasenaState> {
  if (!getSupabaseEnv()) return { error: SUPABASE_ENV_FALTANTE, ok: false };

  const parsed = ContrasenaSchema.safeParse({
    password: formData.get("password"),
    confirmacion: formData.get("confirmacion"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos.", ok: false };
  }

  const supabase = await crearClienteServidor();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: "Tu sesión venció. Ingresá de nuevo para cambiar la contraseña.", ok: false };
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") {
      return { error: "La nueva contraseña tiene que ser distinta de la anterior.", ok: false };
    }
    if (error.code === "weak_password") {
      return { error: "La contraseña es demasiado débil. Probá con una más larga.", ok: false };
    }
    if (error.code === "session_not_found" || error.status === 401) {
      return { error: "Tu sesión venció. Ingresá de nuevo para cambiar la contraseña.", ok: false };
    }
    return { error: "No se pudo guardar la contraseña. Intentá de nuevo.", ok: false };
  }

  // redirect() lanza internamente: debe quedar fuera de cualquier try/catch.
  redirect("/");
}
