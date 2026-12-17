import { puede } from "@/lib/auth/permisos";
import { leerRpcPaginada } from "@/lib/datos/rpc";
import { responderValidado, rutaEcom } from "@/lib/ecom/http";
import { PendienteEcomRowSchema } from "@/lib/ecom/mapear";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { PendientesEcomResponseSchema, type PendientesEcomResponse } from "@/schemas/ecom/ecom";

/**
 * GET /api/ecom/pendientes[?marca] — pedidos Ecom no cancelados frenados en planificar, pickear o separar.
 * Fecha más vieja primero. `puedeExportar` = `ecom.exportar` en alguna marca consultada.
 */
export const GET = rutaEcom(
  "ecom.pendientes",
  "GET pendientes",
  async (_req, { sesion, supabase, marcaIds }) => {
    const filas = await leerRpcPaginada(supabase, "ecom_pendientes", { p_marcas: marcaIds }, PendienteEcomRowSchema);
    const cuerpo: PendientesEcomResponse = {
      filas,
      hoy: hoyArgentina(),
      puedeExportar: marcaIds.some((id) => puede(sesion, "ecom.exportar", id)),
    };
    return responderValidado("GET pendientes", PendientesEcomResponseSchema, cuerpo);
  },
);
