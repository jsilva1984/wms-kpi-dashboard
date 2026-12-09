import { crearGetEstado } from "@/lib/ingesta/rutas";

/** GET /api/ingesta/ecom/estado — última OK, en curso y último error. */
export const GET = crearGetEstado("ecom");
