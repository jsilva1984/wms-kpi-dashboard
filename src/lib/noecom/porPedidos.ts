import { metricas } from "@/lib/reglas/noecom";
import type { FilaPorPedido, Sumas } from "@/schemas/noecom/noecom";

/**
 * Por Pedidos (spec §6.3). Flujo en el navegador:
 *  1. filtrar a nivel (pedido, grupo) — rango, marca, canal, tipo, búsqueda, grupos de clientes;
 *  2. `consolidarPorPedido` (si hay grupo de mercadería elegido, solo esa porción);
 *  3. `filtro100` opcional; métricas y subtotal desde las sumas.
 */

/** Una fila por pedido; los campos a nivel pedido salen de su primera fila. */
export type PedidoConsolidado = Omit<FilaPorPedido, "grupo">;

/**
 * Suma por pedido lo que quedó tras filtrar. Con `grupoMercaderia` solo cuenta esa porción
 * (los pedidos sin ese grupo desaparecen). Conserva el orden de primera aparición.
 */
export function consolidarPorPedido(
  filas: readonly FilaPorPedido[],
  grupoMercaderia?: string,
): PedidoConsolidado[] {
  const acc = new Map<string, PedidoConsolidado>();
  for (const f of filas) {
    if (grupoMercaderia !== undefined && f.grupo !== grupoMercaderia) continue;
    const clave = `${f.marcaId}|${f.pedido}`;
    const actual = acc.get(clave);
    if (actual) {
      actual.uni += f.uni;
      actual.pick += f.pick;
      actual.sep += f.sep;
    } else {
      acc.set(clave, {
        pedido: f.pedido,
        nombrePedido: f.nombrePedido,
        codigoTienda: f.codigoTienda,
        cliente: f.cliente,
        grupoCliente: f.grupoCliente,
        tipoPedido: f.tipoPedido,
        marcaId: f.marcaId,
        canal: f.canal,
        fecha: f.fecha,
        uni: f.uni,
        pick: f.pick,
        sep: f.sep,
      });
    }
  }
  return [...acc.values()];
}

/** "Pick y Sep al 100%": pendientes de pick y de sep en 0 (no se compara el porcentaje). */
export function filtro100<T extends Sumas>(filas: readonly T[]): T[] {
  return filas.filter((f) => {
    const m = metricas(f);
    return m.pendPick === 0 && m.pendSep === 0;
  });
}

/* ---------------- Exportación CSV ---------------- */

const BOM = "﻿";
const SEPARADOR = ";";
const FIN_LINEA = "\r\n";

const COLUMNAS_CSV = [
  "Código Tienda",
  "Cliente",
  "Grupo de Clientes",
  "N° Pedido",
  "Marca",
  "Canal",
  "Fecha",
  "Unidades",
  "Pickeadas",
  "Separadas",
  "Pend. Pick",
  "Pend. Sep",
  "Efic Pick %",
  "Efic Sep %",
] as const;

/** Celda de texto: neutraliza fórmulas (=, +, -, @) y pone comillas si hace falta. */
function celdaTexto(valor: string): string {
  const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
  return /[";\r\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

/** Decimal con coma y `decimales` fijos (formato es-AR para Excel). */
function celdaDecimal(n: number, decimales: number): string {
  return n.toFixed(decimales).replace(".", ",");
}

/**
 * CSV de Por Pedidos para Excel: BOM UTF-8, separador `;`, decimales con coma
 * (eficiencias con 1 decimal), "Clientes" si el grupo de clientes es null,
 * fecha ISO o "SIN FECHA". `marcas`: id → nombre (si falta, el id).
 */
export function aCsvPedidos(
  filas: readonly PedidoConsolidado[],
  marcas: ReadonlyMap<string, string>,
): string {
  const lineas: string[] = [COLUMNAS_CSV.map(celdaTexto).join(SEPARADOR)];
  for (const f of filas) {
    const m = metricas(f);
    lineas.push(
      [
        celdaTexto(f.codigoTienda),
        celdaTexto(f.cliente),
        celdaTexto(f.grupoCliente ?? "Clientes"),
        celdaTexto(f.pedido),
        celdaTexto(marcas.get(f.marcaId) ?? f.marcaId),
        celdaTexto(f.canal),
        celdaTexto(f.fecha ?? "SIN FECHA"),
        String(f.uni),
        String(f.pick),
        String(f.sep),
        String(m.pendPick),
        String(m.pendSep),
        celdaDecimal(m.eficPick, 1),
        celdaDecimal(m.eficSep, 1),
      ].join(SEPARADOR),
    );
  }
  return BOM + lineas.join(FIN_LINEA) + FIN_LINEA;
}
