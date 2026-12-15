import type { EstadoSeguimiento } from "@/schemas/seguimiento/seguimiento";

/** Lógica pura de Seguimiento de Remanentes (sin I/O; ver estados.test.ts). */

const DESPACHADO = new Set(["DP_COT_OK", "DP_FINALIZADO", "DP_ACEPTADO_TOT_OOLL", "DP_ACEPTADO_PAR_OOLL"]);

export type DespachoWms = { guia: number | null; estado: string | null; fecha: string | null; transporte: string | null };
export type PreWms = { cliente: string | null; remito: string | null };

/** Código numérico al inicio de "5821 - ET5-AGUIRRE" o "7464 AW-ALTO PALERMO". */
export function codigoInicial(texto: string | null | undefined): string | null {
  const m = /^\s*(\d+)/.exec(texto ?? "");
  return m ? m[1] : null;
}

/** Estado del contenedor: el despacho más reciente manda; si no hay, el Pre despacho. */
export function estadoContenedor(
  despachos: readonly DespachoWms[],
  pre: readonly PreWms[],
  clienteDestino: string | null,
): { estado: EstadoSeguimiento; despacho: DespachoWms | null; pre: PreWms | null } {
  const desp = [...despachos].sort((a, b) => (b.fecha ?? "").localeCompare(a.fecha ?? ""))[0] ?? null;
  if (desp) return { estado: desp.estado && DESPACHADO.has(desp.estado) ? "DESP" : "ENV", despacho: desp, pre: pre[0] ?? null };
  const p = pre[0] ?? null;
  if (!p) return { estado: "SIN", despacho: null, pre: null };
  const cod = codigoInicial(p.cliente);
  return { estado: !clienteDestino || cod === clienteDestino ? "OK" : "OTRO", despacho: null, pre: p };
}

/* ---------------- Local destino → cliente ---------------- */

const RUIDO = new Set(["S", "A", "SA", "SRL", "CHEEK", "CHEEKY"]);

/** "CBA. PASEO LIBERTAD-CHEEK S.A." → "CBA PASEO LIBERTAD" (mayúsculas, sin acentos ni signos ni sufijos). */
export function normalizarLocal(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((t) => t && !RUIDO.has(t))
    .join(" ");
}

/**
 * Cliente del maestro para un ENVIAR A: los que contienen el nombre como palabras completas; si hay varios,
 * los que empiezan por él; resuelve solo si queda uno.
 */
export function resolverCliente(enviarA: string, clientes: readonly { codigo: string; nombre: string }[]): string | null {
  const objetivo = normalizarLocal(enviarA);
  if (!objetivo) return null;
  const re = new RegExp(`(^| )${objetivo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`);
  const candidatos = clientes.filter((c) => re.test(normalizarLocal(c.nombre)));
  if (candidatos.length === 1) return candidatos[0].codigo;
  const empiezan = candidatos.filter((c) => normalizarLocal(c.nombre).startsWith(objetivo));
  return empiezan.length === 1 ? empiezan[0].codigo : null;
}
