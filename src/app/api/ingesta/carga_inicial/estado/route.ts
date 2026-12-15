import { crearGetEstado } from "@/lib/ingesta/rutas";

/** GET /api/ingesta/carga_inicial/estado → `EstadoIngestaResponse` (algún permiso `carga_inicial.*`). */
export const GET = crearGetEstado("carga_inicial");
