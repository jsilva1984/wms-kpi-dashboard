import { crearGetEstado } from "@/lib/ingesta/rutas";

/** GET /api/ingesta/remanentes/estado → `EstadoIngestaResponse` (algún permiso `remanentes.*`). */
export const GET = crearGetEstado("remanentes");
