import { z } from "zod";

/**
 * CONTRATO — Impresión de rótulos en Zebra (ZD421) desde el navegador, vía Zebra Browser Print.
 *
 * Camino comprobado el 17/12/2026 en el CD:
 *  - Las ZD421 solo son alcanzables desde la red WiFi-Handheld (10.249.0.x).
 *  - Browser Print corre en la PC (http://127.0.0.1:9100 y https://127.0.0.1:9101), acepta el origen del tablero
 *    (CORS + Access-Control-Allow-Private-Network) y ve las ZD421 de la red. La impresora del Panel es la
 *    10.249.0.225 (predeterminada en Browser Print).
 *  - Chrome/Edge piden una vez el permiso de "acceso a la red local" para el tablero.
 *  - Nada pasa por el servidor ni por ningún agente: el navegador arma el ZPL y Browser Print lo manda por la red.
 *
 * Medio cargado en la ZD421 (config.html): 203 dpi, PRINT WIDTH 832 dots, LABEL LENGTH 1206 dots (≈ 10,4 × 15,1 cm),
 * gap/notch, tear-off, firmware V93 (soporta ^CI28 UTF-8).
 */

/** Base de Browser Print. El http de loopback no es contenido mixto para Chrome; el https usa un cert propio. */
export const BROWSER_PRINT_URLS = ["http://127.0.0.1:9100", "https://127.0.0.1:9101"] as const;

/** Dispositivo tal como lo devuelve Browser Print (se reenvía tal cual en /write). */
export const DispositivoZebraSchema = z
  .object({
    deviceType: z.string(),
    uid: z.string().min(1),
    name: z.string(),
    connection: z.string(),
    provider: z.string(),
    version: z.number(),
    manufacturer: z.string(),
  })
  .loose();
export type DispositivoZebra = z.infer<typeof DispositivoZebraSchema>;

/** GET /available → `{ printer: [...] }` (puede no traer la clave si no hay impresoras). */
export const DisponiblesSchema = z.object({ printer: z.array(DispositivoZebraSchema).default([]) }).loose();

/** Medida de la etiqueta de la ZD421 del CD, en dots a 203 dpi. */
export const ETIQUETA_ZEBRA = { dpi: 203, anchoDots: 832, largoDots: 1206 } as const;

/** Rótulos por envío a Browser Print (lotes chicos: si uno falla se sabe desde cuál reintentar). */
export const ROTULOS_POR_ENVIO = 20;

/** Clave de localStorage con el uid de la impresora elegida en esta PC. */
export const CLAVE_IMPRESORA_ZEBRA = "exportaciones.zebra.uid";

/** Estado de la impresora leído con ~HS (host status), sin imprimir. */
export const EstadoZebraSchema = z.object({
  lista: z.boolean(),
  /** Motivos legibles si no está lista: "Sin etiquetas", "Cabezal abierto", "En pausa", "Sin ribbon", "Temperatura". */
  problemas: z.array(z.string()),
});
export type EstadoZebra = z.infer<typeof EstadoZebraSchema>;

/** Errores con causa conocida, para que la pantalla diga qué hacer. */
export type ErrorZebra =
  | { tipo: "sin_servicio" } // Browser Print no responde: no instalado / cerrado / permiso de red local denegado
  | { tipo: "sin_impresoras" }
  | { tipo: "impresora_no_lista"; problemas: string[] }
  | { tipo: "envio"; mensaje: string; enviados: number; /** Rótulos del lote completo (para "rótulo N de T"). */ total?: number };
