import { crearPostActualizar } from "@/lib/ingesta/rutas";

/** La lectura completa del WMS puede tardar varios minutos. */
export const maxDuration = 300;

/** POST /api/ingesta/ecom — actualiza el listado de pedidos Ecom desde el WMS. */
export const POST = crearPostActualizar("ecom");
