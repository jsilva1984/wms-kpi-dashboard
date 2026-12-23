import { crearGetEstado } from "@/lib/ingesta/rutas";

/** GET /api/ingesta/ciclo/estado → `EstadoIngestaResponse` (algún permiso `ciclo.*`). */
export const GET = crearGetEstado("ciclo");
