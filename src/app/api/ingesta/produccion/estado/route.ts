import { crearGetEstado } from "@/lib/ingesta/rutas";

/** GET /api/ingesta/produccion/estado — estado de la última ingesta de Producción. */
export const GET = crearGetEstado("produccion");
