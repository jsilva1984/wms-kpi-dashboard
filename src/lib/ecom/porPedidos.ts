import { armarCsv, celdaDecimal, celdaTexto } from "@/lib/datos/csv";
import { metricas } from "@/lib/reglas/noecom";
import type { FilaPorPedidoEcom } from "@/schemas/ecom/ecom";

/**
 * Por Pedidos Ecom (spec §7.4). La API ya devuelve una fila por pedido contable, así que no
 * hay consolidación: el navegador filtra (`filtrarPorRango`, marca, canal, búsqueda) y deriva
 * pendientes/eficiencias con `metricas()` (pendientes = uni − pick/sep, crudos).
 */

const COLUMNAS_CSV_ECOM = [
  "N° Pedido",
  "Marca",
  "Canal",
  "Sector",
  "Fecha",
  "Unidades",
  "Pickeadas",
  "Separadas",
  "Pend. Pick",
  "Pend. Sep",
  "Efic Pick %",
  "Efic Sep %",
] as const;

/**
 * CSV de Por Pedidos Ecom para Excel: mismo formato que `aCsvPedidos` de No Ecom
 * (BOM UTF-8, `;`, CRLF, decimales con coma y eficiencias con 1 decimal, fórmulas neutralizadas),
 * fecha ISO o "SIN FECHA". `marcas`: id → nombre (si falta, el id).
 */
export function aCsvPedidosEcom(
  filas: readonly FilaPorPedidoEcom[],
  marcas: ReadonlyMap<string, string>,
): string {
  return armarCsv(
    COLUMNAS_CSV_ECOM,
    filas.map((f) => {
      const m = metricas(f);
      return [
        celdaTexto(f.pedido),
        celdaTexto(marcas.get(f.marcaId) ?? f.marcaId),
        celdaTexto(f.canal),
        celdaTexto(f.sector),
        celdaTexto(f.fecha ?? "SIN FECHA"),
        String(f.uni),
        String(f.pick),
        String(f.sep),
        String(m.pendPick),
        String(m.pendSep),
        celdaDecimal(m.eficPick, 1),
        celdaDecimal(m.eficSep, 1),
      ];
    }),
  );
}
