import type { EmailOtpType } from "@supabase/supabase-js";
import { connection, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { getSupabaseEnv } from "@/lib/supabase/env";
import { crearClienteServidor } from "@/lib/supabase/server";

/** Tipos de OTP por email aceptados en el enlace (subconjunto de `EmailOtpType`). */
const TIPOS_OTP = ["invite", "recovery", "magiclink", "signup", "email"] as const satisfies
  ReadonlyArray<EmailOtpType>;
const TipoOtpSchema = z.enum(TIPOS_OTP);

/** Solo rutas internas: empieza con "/" y no con "//" ni "/\" (evita open redirect). */
function destinoSeguro(valor: string | null): string {
  if (valor === null) return "/";
  if (!valor.startsWith("/") || valor.startsWith("//") || valor.startsWith("/\\")) {
    return "/";
  }
  return valor;
}

/**
 * GET /auth/confirmar?token_hash=…&type=invite&next=/cuenta/contrasena
 * GET /auth/confirmar?code=…&next=…
 *
 * Verifica el enlace del email (invitación, recuperación, etc.), crea la sesión
 * (las cookies se escriben desde este Route Handler) y redirige a `next`.
 * Cualquier error → /login?error=enlace.
 */
export async function GET(req: NextRequest): Promise<Response> {
  await connection();

  const { searchParams, origin } = req.nextUrl;
  const errorUrl = new URL("/login?error=enlace", origin);

  if (!getSupabaseEnv()) return NextResponse.redirect(errorUrl);

  const tokenHash = searchParams.get("token_hash");
  const code = searchParams.get("code");
  const destino = new URL(destinoSeguro(searchParams.get("next")), origin);

  const supabase = await crearClienteServidor();

  if (tokenHash) {
    const tipo = TipoOtpSchema.safeParse(searchParams.get("type"));
    if (!tipo.success) return NextResponse.redirect(errorUrl);

    const { error } = await supabase.auth.verifyOtp({
      type: tipo.data,
      token_hash: tokenHash,
    });
    if (error) return NextResponse.redirect(errorUrl);
    return NextResponse.redirect(destino);
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(errorUrl);
    return NextResponse.redirect(destino);
  }

  return NextResponse.redirect(errorUrl);
}
