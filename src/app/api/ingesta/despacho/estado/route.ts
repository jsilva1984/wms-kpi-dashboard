import { crearGetEstado } from "@/lib/ingesta/rutas";

/** GET /api/ingesta/despacho/estado → `EstadoIngestaResponse` (algún permiso `despacho.*`). */
export const GET = crearGetEstado("despacho");
