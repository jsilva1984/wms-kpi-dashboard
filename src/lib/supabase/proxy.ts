import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { getSupabaseEnv } from "@/lib/supabase/env";
import { usuarioVerificado } from "@/lib/supabase/usuario";

const RUTA_LOGIN = "/login";

/**
 * Rutas que no exigen sesión en el proxy. Las API responden 401 ellas mismas.
 * `/registro` crea cuentas nuevas (sin permisos hasta que un admin los otorgue).
 * `/auth/*` (p. ej. /auth/confirmar) verifica enlaces de email y crea la sesión.
 */
function esRutaPublica(pathname: string): boolean {
  return (
    pathname === RUTA_LOGIN ||
    pathname === "/registro" ||
    pathname.startsWith("/api/") || pathname.startsWith("/auth/")
  );
}

/** Cabeceras anti-caché que @supabase/ssr pide al escribir cookies de auth. */
const CABECERAS_NO_CACHE = ["Cache-Control", "Expires", "Pragma"] as const;

/**
 * Crea un redirect conservando las cookies (y cabeceras anti-caché) que
 * Supabase haya escrito en `origen` al refrescar el token.
 */
function redirigirConCookies(destino: URL, origen: NextResponse): NextResponse {
  const redirect = NextResponse.redirect(destino);
  origen.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  for (const cabecera of CABECERAS_NO_CACHE) {
    const valor = origen.headers.get(cabecera);
    if (valor) redirect.headers.set(cabecera, valor);
  }
  return redirect;
}

/**
 * Refresca la sesión de Supabase en cada request (patrón oficial de @supabase/ssr)
 * y aplica las redirecciones de autenticación de páginas.
 */
export async function actualizarSesion(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const env = getSupabaseEnv();

  // Sin configuración: solo se puede ver /login (y las API responden solas).
  if (!env) {
    if (esRutaPublica(pathname)) return NextResponse.next({ request });
    const destino = request.nextUrl.clone();
    destino.pathname = RUTA_LOGIN;
    destino.search = "";
    destino.searchParams.set("config", "1");
    return NextResponse.redirect(destino);
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(env.url, env.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        // 1) Reflejar las cookies nuevas en el request (para los Server Components).
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        // 2) Recrear la respuesta con el request actualizado y escribir Set-Cookie.
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options),
        );
        // 3) Cabeceras anti-caché para que ningún CDN sirva la sesión a otro usuario.
        Object.entries(headers).forEach(([clave, valor]) =>
          supabaseResponse.headers.set(clave, valor),
        );
      },
    },
  });

  // IMPORTANTE: no ejecutar lógica entre createServerClient y esta validación,
  // que además refresca el token si expiró.
  const user = await usuarioVerificado(supabase);

  // Sin usuario en ruta protegida → /login?next=<ruta original>.
  if (!user && !esRutaPublica(pathname)) {
    const destino = request.nextUrl.clone();
    destino.pathname = RUTA_LOGIN;
    destino.search = "";
    destino.searchParams.set("next", pathname + search);
    return redirigirConCookies(destino, supabaseResponse);
  }

  // Con usuario en /login → al dashboard.
  if (user && pathname === RUTA_LOGIN) {
    const destino = request.nextUrl.clone();
    destino.pathname = "/";
    destino.search = "";
    return redirigirConCookies(destino, supabaseResponse);
  }

  // Devolver SIEMPRE supabaseResponse tal cual para no perder las cookies.
  return supabaseResponse;
}
