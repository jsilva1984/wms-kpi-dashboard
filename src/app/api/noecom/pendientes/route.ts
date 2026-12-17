import { puede } from "@/lib/auth/permisos";
import { leerMercaderia, responderValidado, rutaNoecom } from "@/lib/noecom/http";
import { PendienteNoEcomRowSchema } from "@/lib/noecom/mapear";
import { leerRpcPaginada } from "@/lib/noecom/rpc";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { PendientesNoEcomResponseSchema, type PendientesNoEcomResponse } from "@/schemas/noecom/noecom";

/**
 * GET /api/noecom/pendientes[?marca][&mercaderia=producto|insumos] — líneas (pedido, grupo) pendientes de
 * planificar: OD_PENDIENTE y uni − plan > 0. Fecha más vieja primero. `puedeExportar` = `noecom.exportar`.
 */
export const GET = rutaNoecom(
  "noecom.pendientes",
  "GET pendientes",
  async (req, { sesion, supabase, marcaIds }) => {
    const merc = leerMercaderia(req.nextUrl.searchParams);
    if (!merc.ok) return merc.respuesta;

    const filas = await leerRpcPaginada(
      supabase,
      "noecom_pendientes",
      { p_marcas: marcaIds, p_mercaderia: merc.mercaderia },
      PendienteNoEcomRowSchema,
    );
    const cuerpo: PendientesNoEcomResponse = {
      filas,
      hoy: hoyArgentina(),
      puedeExportar: marcaIds.some((id) => puede(sesion, "noecom.exportar", id)),
    };
    return responderValidado("GET pendientes", PendientesNoEcomResponseSchema, cuerpo);
  },
);
