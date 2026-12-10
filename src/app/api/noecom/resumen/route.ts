import { llamarRpc } from "@/lib/maestros/supabase";
import {
  argsFiltros,
  leerFiltrosResumen,
  leerMercaderia,
  responderValidado,
  rutaNoecom,
} from "@/lib/noecom/http";
import { OpcionesRpcSchema, ResumenRowSchema } from "@/lib/noecom/mapear";
import { leerRpcPaginada } from "@/lib/noecom/rpc";
import { ResumenResponseSchema, type ResumenResponse } from "@/schemas/noecom/noecom";

/**
 * GET /api/noecom/resumen?desde&hasta&tipoPedido&canal*&incluirTerminados=1[&marca][&mercaderia=producto|insumos]
 * Totales y detalle por marca (uni desc) + opciones de filtro (sin filtros).
 * `mercaderia` solo afecta a `noecom_resumen`; las opciones son las mismas para ambas.
 */
export const GET = rutaNoecom("noecom.resumen", "GET resumen", async (req, { supabase, marcaIds }) => {
  const leidos = leerFiltrosResumen(req.nextUrl.searchParams);
  if (!leidos.ok) return leidos.respuesta;
  const merc = leerMercaderia(req.nextUrl.searchParams);
  if (!merc.ok) return merc.respuesta;

  const [marcas, opcionesCrudas] = await Promise.all([
    leerRpcPaginada(
      supabase,
      "noecom_resumen",
      { p_marcas: marcaIds, ...argsFiltros(leidos.filtros), p_mercaderia: merc.mercaderia },
      ResumenRowSchema,
    ),
    llamarRpc(supabase, "noecom_opciones", { p_marcas: marcaIds }),
  ]);
  const opciones = OpcionesRpcSchema.parse(opcionesCrudas);

  // Un pedido pertenece a una sola marca: los totales son la suma de las marcas.
  const totales = marcas.reduce(
    (t, m) => ({
      uni: t.uni + m.uni,
      pick: t.pick + m.pick,
      sep: t.sep + m.sep,
      pedidos: t.pedidos + m.pedidos,
    }),
    { uni: 0, pick: 0, sep: 0, pedidos: 0 },
  );

  // Fechas asc con null al final; canales distintos y alfabéticos.
  const conFecha = [...new Set(opciones.fechas.filter((f): f is string => f !== null))].sort();
  const fechasDisponibles: (string | null)[] = opciones.fechas.includes(null)
    ? [...conFecha, null]
    : conFecha;
  const canalesDisponibles = [
    ...new Set(opciones.canales.map((c) => (c ?? "").trim() || "SIN CANAL")),
  ].sort((a, b) => a.localeCompare(b, "es"));

  const cuerpo: ResumenResponse = {
    totales,
    marcas: [...marcas].sort((a, b) => b.uni - a.uni || a.marcaId.localeCompare(b.marcaId)),
    fechasDisponibles,
    canalesDisponibles,
  };
  return responderValidado("GET resumen", ResumenResponseSchema, cuerpo);
});
