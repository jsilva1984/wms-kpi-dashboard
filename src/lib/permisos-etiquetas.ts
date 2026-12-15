import type { Modulo, Permiso } from "@/schemas/auth/permisos";

/** Nombre visible de cada módulo. */
export const ETIQUETA_MODULO: Record<Modulo, string> = {
  noecom: "Status No Ecom",
  ecom: "Status Ecom",
  produccion: "Producción",
  productividad: "Productividad del CD",
  despacho: "Pendiente de Despacho",
  carga_inicial: "Status Carga Inicial",
};

/** Nombre corto del submódulo/acción (sin el módulo). */
export const ETIQUETA_PERMISO_CORTA: Record<Permiso, string> = {
  "noecom.resumen": "Resumen",
  "noecom.por_fecha": "Por fecha",
  "noecom.por_pedidos": "Por pedidos",
  "noecom.por_clientes": "Por clientes",
  "noecom.actualizar": "Actualizar desde WMS",
  "noecom.exportar": "Exportar",
  "ecom.resumen": "Resumen",
  "ecom.por_fecha": "Por fecha",
  "ecom.por_pedidos": "Por pedidos",
  "ecom.actualizar": "Actualizar desde WMS",
  "ecom.exportar": "Exportar",
  "produccion.resumen": "Resumen",
  "produccion.importar": "Importar Excel",
  "produccion.actualizar": "Actualizar desde WMS",
  "productividad.ver": "Ver tablero",
  "productividad.actualizar": "Actualizar e importar Excel",
  "productividad.configurar": "Configurar horario y agrupaciones",
  "despacho.clientes": "Clientes",
  "despacho.propios": "Propios",
  "despacho.actualizar": "Actualizar desde WMS",
  "carga_inicial.resumen": "Resumen",
  "carga_inicial.colecciones": "Colecciones",
  "carga_inicial.datos": "Carga de datos (plan y artículos)",
  "carga_inicial.actualizar": "Actualizar desde WMS",
  "carga_inicial.eliminar": "Borrar pedidos",
};

/** Descripción legible completa: "Status No Ecom · Por pedidos". */
export const ETIQUETA_PERMISO: Record<Permiso, string> = {
  "noecom.resumen": "Status No Ecom · Resumen",
  "noecom.por_fecha": "Status No Ecom · Por fecha",
  "noecom.por_pedidos": "Status No Ecom · Por pedidos",
  "noecom.por_clientes": "Status No Ecom · Por clientes",
  "noecom.actualizar": "Status No Ecom · Actualizar desde WMS",
  "noecom.exportar": "Status No Ecom · Exportar",
  "ecom.resumen": "Status Ecom · Resumen",
  "ecom.por_fecha": "Status Ecom · Por fecha",
  "ecom.por_pedidos": "Status Ecom · Por pedidos",
  "ecom.actualizar": "Status Ecom · Actualizar desde WMS",
  "ecom.exportar": "Status Ecom · Exportar",
  "produccion.resumen": "Producción · Resumen",
  "produccion.importar": "Producción · Importar Excel",
  "produccion.actualizar": "Producción · Actualizar desde WMS",
  "productividad.ver": "Productividad del CD · Ver tablero",
  "productividad.actualizar": "Productividad del CD · Actualizar e importar Excel",
  "productividad.configurar": "Productividad del CD · Configurar horario y agrupaciones",
  "despacho.clientes": "Pendiente de Despacho · Clientes",
  "despacho.propios": "Pendiente de Despacho · Propios",
  "despacho.actualizar": "Pendiente de Despacho · Actualizar desde WMS",
  "carga_inicial.resumen": "Status Carga Inicial · Resumen",
  "carga_inicial.colecciones": "Status Carga Inicial · Colecciones",
  "carga_inicial.datos": "Status Carga Inicial · Carga de datos",
  "carga_inicial.actualizar": "Status Carga Inicial · Actualizar desde WMS",
  "carga_inicial.eliminar": "Status Carga Inicial · Borrar pedidos",
};
