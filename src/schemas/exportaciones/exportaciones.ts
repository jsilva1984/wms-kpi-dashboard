import { z } from "zod";

/**
 * CONTRATO — Exportaciones (Crear PL, Crear rótulos, Clientes).
 *
 * Réplica del módulo del Panel Logístico (applogistica/dashboard-logistico, doc §6) con un cambio pedido por el
 * usuario: los rótulos usan UN SOLO formato para todos los países (el de Uruguay, armado desde el Excel del PL, con
 * kg brutos/netos por bulto y origen Nacional/Importado). Por eso el importador y su ID fiscal salen de la ficha del
 * cliente de cada país (`idFiscal`), no de constantes en código.
 *
 * Casi todo corre en el navegador: el PL y los rótulos se calculan y se dibujan en el cliente. Lo único que se
 * guarda es el cliente de cada país (tabla `exportaciones_clientes`, escritura solo vía RPC
 * `exportaciones_guardar_cliente`, que exige `exportaciones.clientes`).
 *
 * Fuente de verdad compartida entre:
 *  - SQL: supabase/migrations/*_exportaciones.sql
 *  - Server: src/app/api/exportaciones/clientes/route.ts
 *  - Client: src/hooks/queries/useExportaciones.ts y src/components/exportaciones/*
 *  - Lógica pura: src/lib/exportaciones/{pl,rotulos}.ts
 */

/** Países soportados. El código es la clave de la fila en `exportaciones_clientes`. */
export const PAISES_EXPORTACION = [
  { pais: "ES", nombre: "España" },
  { pais: "UY", nombre: "Uruguay" },
] as const;
export const PaisExportacionSchema = z.enum(["ES", "UY"]);
export type PaisExportacion = z.infer<typeof PaisExportacionSchema>;

/** Largo máximo de cada campo del cliente (igual que el Panel). */
export const LARGO_MAXIMO_CAMPO_CLIENTE = 120;

/** Campos del cliente, en el orden en que se muestran y se validan, con su nombre para los mensajes. */
export const CAMPOS_CLIENTE = [
  { campo: "codigo", nombre: "el código", etiqueta: "Código" },
  { campo: "razonSocial", nombre: "la razón social", etiqueta: "Razón social (importador)" },
  { campo: "idFiscal", nombre: "el ID fiscal", etiqueta: "ID fiscal (CUIT / NIF)" },
  { campo: "direccion", nombre: "la dirección", etiqueta: "Dirección" },
  { campo: "ciudad", nombre: "la ciudad", etiqueta: "Ciudad" },
  { campo: "paisNombre", nombre: "el país", etiqueta: "País (como se imprime)" },
] as const;
export type CampoCliente = (typeof CAMPOS_CLIENTE)[number]["campo"];

/**
 * Cliente (destinatario / importador) de un país. Un país sin datos sale con los campos vacíos: la pantalla pide
 * cargarlo y no deja generar el PL ni los rótulos hasta que estén los 6 campos (`clienteCompleto`).
 */
export const ClienteExportacionSchema = z.object({
  pais: PaisExportacionSchema,
  codigo: z.string(),
  razonSocial: z.string(),
  /** CUIT (Uruguay pidió CUIT con guiones) o NIF/CIF del importador. Se imprime en el rótulo. */
  idFiscal: z.string(),
  direccion: z.string(),
  ciudad: z.string(),
  /** Nombre del país tal como se imprime ("ESPAÑA", "URUGUAY"): es el destino del rótulo. */
  paisNombre: z.string(),
  actualizadoEn: z.string().nullable(),
});
export type ClienteExportacion = z.infer<typeof ClienteExportacionSchema>;

/** GET /api/exportaciones/clientes: siempre una entrada por país, en el orden de PAISES_EXPORTACION. */
export const ClientesExportacionRespuestaSchema = z.object({
  clientes: z.array(ClienteExportacionSchema),
});
export type ClientesExportacionRespuesta = z.infer<typeof ClientesExportacionRespuestaSchema>;

/** Espacios colapsados y recorte; lo que se guarda y se valida. */
export const limpiarCampo = (v: string) => v.replace(/\s+/g, " ").trim();

const campoObligatorio = (nombre: string) =>
  z
    .string()
    .transform(limpiarCampo)
    .pipe(
      z
        .string()
        .min(1, `Falta ${nombre} del cliente.`)
        .max(LARGO_MAXIMO_CAMPO_CLIENTE, `El campo ${nombre} supera los ${LARGO_MAXIMO_CAMPO_CLIENTE} caracteres.`),
    );

/** PUT /api/exportaciones/clientes (permiso `exportaciones.clientes`): los 6 campos son obligatorios. */
export const GuardarClienteBodySchema = z.object({
  pais: PaisExportacionSchema,
  codigo: campoObligatorio("el código"),
  razonSocial: campoObligatorio("la razón social"),
  idFiscal: campoObligatorio("el ID fiscal"),
  direccion: campoObligatorio("la dirección"),
  ciudad: campoObligatorio("la ciudad"),
  paisNombre: campoObligatorio("el país"),
});
export type GuardarClienteBody = z.input<typeof GuardarClienteBodySchema>;

/** Respuesta del PUT: el cliente como quedó guardado. */
export const GuardarClienteRespuestaSchema = z.object({ cliente: ClienteExportacionSchema });

/** ¿El cliente tiene los 6 campos cargados? Sin eso no se genera ni el PL ni los rótulos. */
export function clienteCompleto(c: ClienteExportacion | null | undefined): c is ClienteExportacion {
  return !!c && CAMPOS_CLIENTE.every(({ campo }) => limpiarCampo(c[campo]) !== "");
}

/* ---------------- Endpoints y query keys ---------------- */

export const EXPORTACIONES_API = {
  clientes: "/api/exportaciones/clientes",
} as const;

export const exportacionesQueryKeys = {
  clientes: ["exportaciones", "clientes"] as const,
};
