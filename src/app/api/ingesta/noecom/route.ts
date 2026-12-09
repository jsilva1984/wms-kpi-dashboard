import { crearPostActualizar } from "@/lib/ingesta/rutas";

/** La lectura completa del WMS puede tardar varios minutos. */
export const maxDuration = 300;

/** POST /api/ingesta/noecom — actualiza grupo, tienda y grupo-tienda desde el WMS. */
export const POST = crearPostActualizar("noecom");
