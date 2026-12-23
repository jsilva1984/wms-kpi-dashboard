import { ESTILO_ETAPA } from "@/components/ciclo/etapas";
import { etiquetaGrupoCliente } from "@/components/noecom/util";
import { fmtFechaHora } from "@/lib/format";
import type { Celda, Hoja } from "@/lib/productividad/escribirXlsx";
import { ETAPAS_CICLO, type PedidoCiclo } from "@/schemas/ciclo/ciclo";
import { ETIQUETA_MERCADERIA } from "@/schemas/noecom/noecom";

const fechaHora = (iso: string | null): string =>
  iso === null ? "" : fmtFechaHora.format(new Date(iso)).replace(",", "");

/** 'YYYY-MM-DD' → 'DD/MM/YYYY', sin pasar por Date (evita el corrimiento de zona horaria). */
const fechaLarga = (iso: string): string => iso.split("-").reverse().join("/");

type Columna = { titulo: string; ancho: number; valor: (p: PedidoCiclo) => Celda };

const COLUMNAS: readonly Columna[] = [
  { titulo: "Pedido", ancho: 14, valor: (p) => p.pedido },
  { titulo: "Nombre", ancho: 30, valor: (p) => p.nombre },
  { titulo: "Tipo", ancho: 8, valor: (p) => p.tipo },
  {
    titulo: "Mercadería",
    ancho: 12,
    valor: (p) => (p.mercaderia === null ? null : ETIQUETA_MERCADERIA[p.mercaderia]),
  },
  { titulo: "Marca", ancho: 18, valor: (p) => p.marca },
  { titulo: "Tienda", ancho: 28, valor: (p) => p.tienda },
  { titulo: "Cliente", ancho: 32, valor: (p) => p.cliente },
  { titulo: "Grupo de cliente", ancho: 20, valor: (p) => etiquetaGrupoCliente(p.grupoCliente) },
  { titulo: "Etapa", ancho: 18, valor: (p) => ESTILO_ETAPA[p.etapa].etiqueta },
  { titulo: "Parcial", ancho: 9, valor: (p) => (p.parcial ? "Sí" : "No") },
  { titulo: "Demorado", ancho: 10, valor: (p) => (p.demorado ? "Sí" : "No") },
  { titulo: "Despacho previsto", ancho: 17, valor: (p) => fechaLarga(p.previsto) },
  { titulo: "Días hábiles de demora", ancho: 22, valor: (p) => p.diasDemora },
  { titulo: "Horas hábiles", ancho: 13, valor: (p) => (p.horas === null ? null : Math.round(p.horas * 10) / 10) },
  { titulo: "Estado WMS", ancho: 18, valor: (p) => p.estadoWms },
  { titulo: "Pedidas", ancho: 10, valor: (p) => p.unidades },
  { titulo: "Planificadas", ancho: 12, valor: (p) => p.planificadas },
  { titulo: "Pickeadas", ancho: 11, valor: (p) => p.pickeadas },
  { titulo: "Separadas", ancho: 11, valor: (p) => p.separadas },
  { titulo: "Pendientes en ola", ancho: 17, valor: (p) => p.pendientesOla },
  { titulo: "En pre despacho", ancho: 16, valor: (p) => p.enPreDespacho },
  { titulo: "En guía", ancho: 10, valor: (p) => p.enGuia },
  { titulo: "Ingreso", ancho: 18, valor: (p) => fechaHora(p.ingresoEn) },
  { titulo: "Planificado", ancho: 18, valor: (p) => fechaHora(p.planificadoEn) },
  { titulo: "Primer pick", ancho: 18, valor: (p) => fechaHora(p.primerPickEn) },
  { titulo: "Última separación", ancho: 18, valor: (p) => fechaHora(p.ultimaSeparacionEn) },
  { titulo: "Despachado", ancho: 18, valor: (p) => fechaHora(p.despachadoEn) },
  { titulo: "Estado guía", ancho: 18, valor: (p) => p.estadoGuia },
  { titulo: "Guías", ancho: 18, valor: (p) => p.guias.join(", ") },
  { titulo: "Olas", ancho: 30, valor: (p) => p.olas.join(", ") },
  { titulo: "Contenedores", ancho: 40, valor: (p) => p.cajas.join(", ") },
  { titulo: "Tracking", ancho: 26, valor: (p) => p.tracking },
];

/** Hojas "Pedidos" (filas filtradas) y "Resumen por etapa". */
export function hojasCiclo(pedidos: readonly PedidoCiclo[]): Hoja[] {
  const resumen: Celda[][] = [
    ["Etapa", "Pedidos", "Demorados", "Pedidas", "Separadas", "En pre despacho", "En guía"],
  ];
  for (const e of ETAPAS_CICLO) {
    let cantidad = 0;
    let demorados = 0;
    let pedidas = 0;
    let separadas = 0;
    let enPre = 0;
    let enGuia = 0;
    for (const p of pedidos) {
      if (p.etapa !== e) continue;
      cantidad += 1;
      if (p.demorado) demorados += 1;
      pedidas += p.unidades;
      separadas += p.separadas;
      enPre += p.enPreDespacho;
      enGuia += p.enGuia;
    }
    resumen.push([ESTILO_ETAPA[e].etiqueta, cantidad, demorados, pedidas, separadas, enPre, enGuia]);
  }
  return [
    {
      nombre: "Pedidos",
      filas: [COLUMNAS.map((c) => c.titulo), ...pedidos.map((p) => COLUMNAS.map((c) => c.valor(p)))],
      anchos: COLUMNAS.map((c) => c.ancho),
      autofiltro: true,
    },
    { nombre: "Resumen por etapa", filas: resumen, anchos: [22, 10, 12, 12, 12, 16, 12] },
  ];
}
