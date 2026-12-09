import type { NextRequest } from "next/server";

import { actualizarSesion } from "@/lib/supabase/proxy";

/**
 * Proxy de Next.js (antes "middleware"): refresca la sesión de Supabase y
 * redirige a /login las páginas sin sesión. La autorización fina (permisos por
 * marca) se valida en cada Route Handler / Server Function, no aquí.
 */
export async function proxy(request: NextRequest) {
  return actualizarSesion(request);
}

export const config = {
  matcher: [
    /*
     * Todas las rutas excepto:
     * - _next/static (archivos estáticos)
     * - _next/image (optimización de imágenes)
     * - favicon.ico
     * - imágenes (svg, png, jpg, jpeg, gif, webp, ico)
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
