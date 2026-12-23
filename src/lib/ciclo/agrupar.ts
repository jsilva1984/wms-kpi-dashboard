import { fechaAr } from "@/lib/ciclo/reglas";
import { ETAPAS_CICLO, type EtapaCiclo, type PedidoCiclo } from "@/schemas/ciclo/ciclo";

/** Cabecera de la tabla del Ciclo: los pedidos de un local que ingresaron el mismo día. */
export interface LocalCiclo {
  /** marca + tienda + cliente + fecha: una tienda puede tener pedidos de más de una marca. */
  clave: string;
  marca: string;
  tienda: string;
  cliente: string;
  /** Día de ingreso en Argentina (YYYY-MM-DD). */
  fecha: string;
  /** Grupos de cliente distintos de sus pedidos (casi siempre uno). */
  grupos: (string | null)[];
  /** Los más atrasados primero, en el orden en que llegaron. */
  pedidos: PedidoCiclo[];
  /** La etapa más atrasada y cuántos pedidos están ahí. */
  etapa: EtapaCiclo;
  enEtapa: number;
  /** Ya salió algo en una guía, pero queda algún pedido por despachar. */
  parcial: boolean;
  unidades: number;
  planificadas: number;
  pickeadas: number;
  separadas: number;
  enPreDespacho: number;
  enGuia: number;
  /** El primer vencimiento entre los pedidos sin despachar; si ya salieron todos, entre todos. */
  previsto: string;
  /** La peor demora entre los pedidos sin despachar; si ya salieron todos, la del que salió más tarde. */
  diasDemora: number | null;
  demorado: boolean;
}

const orden = (e: EtapaCiclo): number => ETAPAS_CICLO.indexOf(e);
const abierto = (p: PedidoCiclo): boolean => p.etapa !== "despachado" && p.etapa !== "cerrado_sin_guia";

function resumir(clave: string, fecha: string, pedidos: PedidoCiclo[]): LocalCiclo {
  const [primero] = pedidos;
  const abiertos = pedidos.filter(abierto);
  const mandan = abiertos.length > 0 ? abiertos : pedidos;
  const etapa = pedidos.reduce((e, p) => (orden(p.etapa) < orden(e) ? p.etapa : e), primero.etapa);
  const suma = (k: "unidades" | "planificadas" | "pickeadas" | "separadas" | "enPreDespacho" | "enGuia"): number =>
    pedidos.reduce((s, p) => s + p[k], 0);
  const demoras = mandan.flatMap((p) => (p.diasDemora === null ? [] : [p.diasDemora]));
  const enGuia = suma("enGuia");
  return {
    clave,
    marca: primero.marca,
    tienda: primero.tienda,
    cliente: primero.cliente,
    fecha,
    grupos: [...new Set(pedidos.map((p) => p.grupoCliente))],
    pedidos,
    etapa,
    enEtapa: pedidos.filter((p) => p.etapa === etapa).length,
    parcial: abiertos.length > 0 && enGuia > 0,
    unidades: suma("unidades"),
    planificadas: suma("planificadas"),
    pickeadas: suma("pickeadas"),
    separadas: suma("separadas"),
    enPreDespacho: suma("enPreDespacho"),
    enGuia,
    previsto: mandan.reduce((f, p) => (p.previsto < f ? p.previsto : f), mandan[0].previsto),
    diasDemora: demoras.length > 0 ? Math.max(...demoras) : null,
    demorado: pedidos.some((p) => p.demorado),
  };
}

/** Agrupa por local y día de ingreso: demorados primero (más días arriba), después ingreso más viejo y tienda. */
export function agruparPorLocal(pedidos: readonly PedidoCiclo[]): LocalCiclo[] {
  const grupos = new Map<string, { fecha: string; pedidos: PedidoCiclo[] }>();
  for (const p of pedidos) {
    const fecha = fechaAr(p.ingresoEn);
    const clave = JSON.stringify([p.marca, p.tienda, p.cliente, fecha]);
    const g = grupos.get(clave);
    if (g) g.pedidos.push(p);
    else grupos.set(clave, { fecha, pedidos: [p] });
  }
  const dias = (l: LocalCiclo): number => (l.demorado ? (l.diasDemora ?? 0) : 0);
  return [...grupos]
    .map(([clave, g]) => resumir(clave, g.fecha, g.pedidos))
    .sort((a, b) => dias(b) - dias(a) || a.fecha.localeCompare(b.fecha) || a.tienda.localeCompare(b.tienda, "es", { numeric: true }));
}
