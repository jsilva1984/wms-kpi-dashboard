/* ------------------------------------------------------------------ */
/* Marcas (admin): fila cruda y mapeo snake → camel                    */
/* ------------------------------------------------------------------ */

export type MarcaAdminRow = {
  id: string;
  nombre: string;
  nombre_wms: string;
  wms_seller_id: number | null;
  color: string | null;
  tipo: string;
  activa: boolean;
  created_at: string;
};

export const COLUMNAS_MARCA_ADMIN =
  "id, nombre, nombre_wms, wms_seller_id, color, tipo, activa, created_at";

/** Mensaje estándar para violación de UNIQUE (nombre_wms / wms_seller_id). */
export const MENSAJE_MARCA_DUPLICADA = "Ya existe una marca con ese nombre WMS o seller ID.";

/** Código Postgres de violación de UNIQUE. */
export const PG_UNIQUE_VIOLATION = "23505";

/** Marca del error que lanza el trigger de DB al tocar algo más que el color de una marca de sistema. */
export const ERROR_DB_MARCA_SISTEMA = "MARCA_SISTEMA";

export const MENSAJE_MARCA_SISTEMA = "Las marcas de sistema solo admiten cambio de color.";

/** Campos del body que una marca de sistema (tipo distinto de 'seller') no admite. */
const CAMPOS_SOLO_SELLER = ["nombre", "nombreWms", "wmsSellerId", "activa"] as const;

/** Campos presentes en el body que no se pueden cambiar en una marca de sistema. */
export function camposProhibidosMarcaSistema(input: {
  nombre?: unknown;
  nombreWms?: unknown;
  wmsSellerId?: unknown;
  activa?: unknown;
}): string[] {
  return CAMPOS_SOLO_SELLER.filter((campo) => input[campo] !== undefined);
}

/**
 * Mapea una fila de `marcas` al shape de `MarcaAdminSchema` (sin validar;
 * la ruta valida con el schema del contrato antes de responder).
 */
export function mapearMarcaAdmin(row: MarcaAdminRow) {
  return {
    id: row.id,
    nombre: row.nombre,
    nombreWms: row.nombre_wms,
    wmsSellerId: row.wms_seller_id,
    color: row.color,
    tipo: row.tipo,
    activa: row.activa,
    creadaEn: row.created_at,
  };
}
