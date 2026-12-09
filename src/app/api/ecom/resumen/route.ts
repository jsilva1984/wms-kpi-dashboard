import { ordenarFechasDisponibles } from "@/lib/datos/fechas";
import { leerRpcPaginada } from "@/lib/datos/rpc";
import { argsFiltrosEcom, leerFiltrosResumenEcom, responderValidado, rutaEcom } from "@/lib/ecom/http";
import { FechasEcomRpcSchema, ResumenEcomRowSchema } from "@/lib/ecom/mapear";
import { llamarRpc } from "@/lib/maestros/supabase";
import {
  ResumenEcomResponseSchema,
  type ResumenEcomResponse,
  type TotalesResumenEcom,
} from "@/schemas/ecom/ecom";

/**
 * GET /api/ecom/resumen?desde&hasta&incluirTodos=1[&marca]
 * Totales y detalle por marca (uni desc) + fechas con datos (sin filtros).
 * Pendientes y % cancelaciones los calcula el cliente (`metricasResumenEcom`).
 */
export const GET = rutaEcom("ecom.resumen", "GET resumen", async (req, { supabase, marcaIds }) => {
  const leidos = leerFiltrosResumenEcom(req.nextUrl.searchParams);
  if (!leidos.ok) return leidos.respuesta;

  const [marcas, fechasCrudas] = await Promise.all([
    leerRpcPaginada(
      supabase,
      "ecom_resumen",
      { p_marcas: marcaIds, ...argsFiltrosEcom(leidos.filtros) },
      ResumenEcomRowSchema,
    ),
    llamarRpc(supabase, "ecom_fechas", { p_marcas: marcaIds }),
  ]);
  const fechas = FechasEcomRpcSchema.parse(fechasCrudas);

  // Un pedido pertenece a una sola marca: los totales son la suma de las marcas.
  const totales = marcas.reduce<TotalesResumenEcom>(
    (t, m) => ({
      uni: t.uni + m.uni,
      pick: t.pick + m.pick,
      sep: t.sep + m.sep,
      canceladasCliente: t.canceladasCliente + m.canceladasCliente,
      canceladasSinStock: t.canceladasSinStock + m.canceladasSinStock,
      pedidos: t.pedidos + m.pedidos,
    }),
    { uni: 0, pick: 0, sep: 0, canceladasCliente: 0, canceladasSinStock: 0, pedidos: 0 },
  );

  const cuerpo: ResumenEcomResponse = {
    totales,
    marcas: [...marcas].sort((a, b) => b.uni - a.uni || a.marcaId.localeCompare(b.marcaId)),
    fechasDisponibles: ordenarFechasDisponibles(fechas),
  };
  return responderValidado("GET resumen", ResumenEcomResponseSchema, cuerpo);
});
