import type { Envio, LocalPendiente } from "@/schemas/expedicion/hojasRuta";

/**
 * Expedición › Hoja de Ruta: reglas puras. La pantalla también lo importa: nada de servidor acá (ni lib/expedicion/guias,
 * que arrastra pdf-lib al navegador).
 */

type BultosGuia = { cajas: number; bultos_insumos: number | null; bultos_producto: number | null };

/** Producto e insumos según el packing list; si no aplica o falta leerlo (`sinSeparar`), todo es producto. */
export function bultosDeGuia(g: BultosGuia, sinSeparar: boolean): { producto: number; insumos: number } {
  if (sinSeparar || g.bultos_insumos === null || g.bultos_producto === null) return { producto: g.cajas, insumos: 0 };
  return { producto: g.bultos_producto, insumos: g.bultos_insumos };
}

/** "1497 DISTRITO ARCOS" con código "1497" → "DISTRITO ARCOS". */
export function nombreDeCliente(cliente: string, codigo: string): string {
  const texto = cliente.trim();
  return texto.startsWith(codigo) ? texto.slice(codigo.length).trim() : texto;
}

export type TotalesEnvios = { envios: number; producto: number; insumos: number; bultos: number };

export function totalesEnvios(envios: readonly Pick<Envio, "producto" | "insumos">[]): TotalesEnvios {
  const producto = envios.reduce((n, e) => n + e.producto, 0);
  const insumos = envios.reduce((n, e) => n + e.insumos, 0);
  return { envios: envios.length, producto, insumos, bultos: producto + insumos };
}

/** Un envío pendiente, con el local tal como figura en él. */
export type PendienteDeLocal = { codigo: string; nombre: string; bultos: number };

/**
 * Un renglón por local, ordenados por código. Nombre: el del maestro (`nombres`) o, si falta, el primero no vacío de
 * sus pendientes.
 */
export function agruparLocales(
  pendientes: readonly PendienteDeLocal[],
  nombres: ReadonlyMap<string, string>,
  grupos: ReadonlyMap<string, string[]>,
): LocalPendiente[] {
  const locales = new Map<string, LocalPendiente>();
  for (const p of pendientes) {
    let local = locales.get(p.codigo);
    if (!local) {
      local = {
        codigo: p.codigo,
        nombre: nombres.get(p.codigo) ?? "",
        grupos: grupos.get(p.codigo) ?? [],
        envios: 0,
        bultos: 0,
      };
      locales.set(p.codigo, local);
    }
    local.nombre ||= p.nombre;
    local.envios += 1;
    local.bultos += p.bultos;
  }
  return [...locales.values()].sort((a, b) => a.codigo.localeCompare(b.codigo, "es", { numeric: true }));
}
