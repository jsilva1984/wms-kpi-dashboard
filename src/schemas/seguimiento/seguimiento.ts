import { z } from "zod";

/**
 * CONTRATO — Status Remanentes › Seguimiento (permisos remanentes.seguimiento / remanentes.seguimiento_importar).
 *
 * Se importa el Excel "PEDIDO CD …" (todas sus hojas; hoy RESERVADO CHK y SURTIDO CHK). De cada hoja:
 *   col A = origen (local donde estaba reservado, o "SURTIDO CD"), "contenedor", "ENVIAR A", "Total", "Observacion".
 * Cada importación queda en el historial con su fecha. Cada contenedor se sigue en el WMS (consultas en vivo,
 * solo lectura) al importar y con "Actualizar estados":
 *   Despachos    GET despacho/find_by_cab?caja=<cont>&fecha_dd&fecha_hh  → guía, estado, fecha, transporte
 *   Pre despacho GET pallet/find_pre_despacho?numero=<cont>&fecha_desde  → cliente del predespacho, remito
 * Estado (el más avanzado gana):
 *   DESP  Despachado      guía con DP_COT_OK, DP_FINALIZADO, DP_ACEPTADO_TOT_OOLL o DP_ACEPTADO_PAR_OOLL
 *   ENV   En despacho     guía con DP_INICIADO, DP_CARGA_CAMION o DP_COT_NO
 *   OK    Predespacho     en Pre despacho para el cliente del local destino (o sin cliente asociado para comparar)
 *   OTRO  A otro local    en Pre despacho para otro cliente
 *   SIN   Sin predespacho no figura en ninguno
 * Local destino → cliente: tabla de equivalencias (nombre normalizado → código). Al importar se resuelve solo si el
 * nombre matchea un único cliente del maestro; si no, queda "sin cliente" hasta que alguien lo asocie (se guarda y se
 * reutiliza). Grupo de despacho: grupos_clientes_miembros del código.
 */

export const ESTADOS_SEGUIMIENTO = ["DESP", "ENV", "OK", "OTRO", "SIN"] as const;
export const EstadoSeguimientoSchema = z.enum(ESTADOS_SEGUIMIENTO);
export type EstadoSeguimiento = z.infer<typeof EstadoSeguimientoSchema>;

export const ETIQUETA_ESTADO: Record<EstadoSeguimiento, string> = {
  DESP: "Despachado",
  ENV: "En despacho",
  OK: "Predespacho",
  OTRO: "A otro local",
  SIN: "Sin predespacho",
};

/* ---------------- Importar ---------------- */

export const FilaImportSchema = z.object({
  hoja: z.string().min(1).max(100),
  origen: z.string().max(200).nullable(),
  contenedor: z.string().trim().min(1).max(40),
  enviarA: z.string().trim().min(1).max(200),
  unidades: z.number().int().nonnegative(),
  observacion: z.string().max(500).nullable(),
});
export type FilaImport = z.infer<typeof FilaImportSchema>;

/** POST /api/remanentes/seguimiento/importar → `SeguimientoResponse` de la importación nueva. */
export const ImportarSeguimientoBodySchema = z.object({
  archivo: z.string().trim().min(1).max(250),
  filas: z.array(FilaImportSchema).min(1, "El Excel no tiene contenedores.").max(5000),
});
export type ImportarSeguimientoBody = z.infer<typeof ImportarSeguimientoBodySchema>;

/* ---------------- Lectura ---------------- */

const fechaHora = z.iso.datetime({ offset: true });

export const ImportacionSchema = z.object({
  id: z.uuid(),
  archivo: z.string(),
  importadoEn: fechaHora,
  importadoPor: z.string().nullable(),
  /** { "RESERVADO CHK": 74, "SURTIDO CHK": 83 } */
  hojas: z.record(z.string(), z.number().int()),
  contenedores: z.number().int(),
  /** Última vez que se consultaron los estados en el WMS. */
  estadosEn: fechaHora.nullable(),
});
export type Importacion = z.infer<typeof ImportacionSchema>;

export const ContenedorSeguimientoSchema = z.object({
  contenedor: z.string(),
  hoja: z.string(),
  /** SURTIDO si la hoja del Excel es de surtido (su nombre contiene "SURTIDO"); si no, NORMAL. */
  tipo: z.enum(["SURTIDO", "NORMAL"]),
  origen: z.string().nullable(),
  unidades: z.number().int(),
  observacion: z.string().nullable(),
  estado: EstadoSeguimientoSchema,
  /** Cliente del Pre despacho ("5821 - ET5-AGUIRRE"), si figura. */
  preCliente: z.string().nullable(),
  guia: z.number().int().nullable(),
  guiaEstado: z.string().nullable(),
  guiaFecha: fechaHora.nullable(),
  transporte: z.string().nullable(),
});
export type ContenedorSeguimiento = z.infer<typeof ContenedorSeguimientoSchema>;

export const LocalSeguimientoSchema = z.object({
  /** Nombre normalizado del destino: el del maestro de clientes; si no hay cliente asociado, el texto de ENVIAR A. */
  destino: z.string(),
  /** Texto de ENVIAR A del Excel (el primero, si varios textos apuntan al mismo cliente). */
  enviarA: z.string(),
  clienteCodigo: z.string().nullable(),
  clienteNombre: z.string().nullable(),
  canal: z.string().nullable(),
  grupos: z.array(z.string()),
  contenedores: z.array(ContenedorSeguimientoSchema),
});
export type LocalSeguimiento = z.infer<typeof LocalSeguimientoSchema>;

/** GET /api/remanentes/seguimiento[?importacion=<uuid>] (sin parámetro: la última). */
export const SeguimientoResponseSchema = z.object({
  /** Historial, más nueva primero. */
  importaciones: z.array(ImportacionSchema),
  actual: ImportacionSchema.nullable(),
  /** Un local por cliente (los textos de ENVIAR A que apuntan al mismo cliente se agrupan). */
  locales: z.array(LocalSeguimientoSchema),
  puedeImportar: z.boolean(),
  /** remanentes.seguimiento_eliminar: puede borrar importaciones (DELETE ?importacion=). */
  puedeEliminar: z.boolean(),
});
export type SeguimientoResponse = z.infer<typeof SeguimientoResponseSchema>;

/** POST /api/remanentes/seguimiento/estados { importacion } → `SeguimientoResponse` (reconsulta el WMS). */
export const ActualizarEstadosBodySchema = z.object({ importacion: z.uuid() });

/* ---------------- Equivalencias ---------------- */

export const CandidatoClienteSchema = z.object({
  codigo: z.string(),
  nombre: z.string(),
  origen: z.enum(["maestro", "pre_despacho"]),
});
export type CandidatoCliente = z.infer<typeof CandidatoClienteSchema>;

/** GET /api/remanentes/seguimiento/equivalencias?q=texto → candidatos (maestro de clientes y clientes vistos en Pre despacho). */
export const CandidatosResponseSchema = z.object({ candidatos: z.array(CandidatoClienteSchema) });

/** POST /api/remanentes/seguimiento/equivalencias { enviarA, clienteCodigo, importacion? } → `SeguimientoResponse`. */
export const AsociarLocalBodySchema = z.object({
  enviarA: z.string().trim().min(1).max(200),
  clienteCodigo: z.string().trim().regex(/^\d+$/, "El código de cliente es numérico."),
  importacion: z.uuid().optional(),
});
export type AsociarLocalBody = z.infer<typeof AsociarLocalBodySchema>;

export const SEGUIMIENTO_API = {
  /** GET vista; DELETE `?importacion=<uuid>` → `SeguimientoResponse` de la última que queda. */
  base: "/api/remanentes/seguimiento",
  importar: "/api/remanentes/seguimiento/importar",
  estados: "/api/remanentes/seguimiento/estados",
  equivalencias: "/api/remanentes/seguimiento/equivalencias",
} as const;

export const seguimientoKeys = {
  vista: (importacion: string | null) => ["seguimiento", "vista", importacion ?? "ultima"] as const,
  candidatos: (q: string) => ["seguimiento", "candidatos", q] as const,
};
