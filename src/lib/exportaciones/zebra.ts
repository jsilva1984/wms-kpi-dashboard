import {
  BROWSER_PRINT_URLS,
  CLAVE_IMPRESORA_ZEBRA,
  DisponiblesSchema,
  DispositivoZebraSchema,
  ROTULOS_POR_ENVIO,
  type DispositivoZebra,
  type ErrorZebra,
  type EstadoZebra,
} from "@/schemas/exportaciones/zebra";

// Cliente de Zebra Browser Print (servicio local en la PC del CD). Solo navegador, sin React.
// El navegador arma el ZPL y Browser Print lo reenvía a la ZD421 por la red WiFi-Handheld.
// Todas las funciones con red aceptan `deps` para inyectar fetch y la espera en los tests.

export interface DepsZebra {
  fetch?: typeof fetch;
  esperar?: (ms: number) => Promise<void>;
}

/** Timeout de las consultas cortas (/available, /default, ~HS). */
const TIMEOUT_CONSULTA_MS = 4000;
/** Timeout de un envío de ZPL (un lote de hasta 20 rótulos). */
const TIMEOUT_ENVIO_MS = 15000;
/** Espera entre mandar ~HS y leer la respuesta. */
const ESPERA_ESTADO_MS = 300;
/** Lecturas de /read antes de dar el estado por ilegible (la respuesta puede llegar en partes). */
const INTENTOS_LECTURA = 3;

const ESTADO_ILEGIBLE = "No pude leer el estado de la impresora";

export class FallaZebra extends Error {
  readonly detalle: ErrorZebra;

  constructor(detalle: ErrorZebra) {
    super(mensajeDeFalla(detalle));
    this.name = "FallaZebra";
    this.detalle = detalle;
  }
}

function fetchDe(deps?: DepsZebra): typeof fetch {
  return deps?.fetch ?? ((input, init) => globalThis.fetch(input, init));
}

function esperarDe(deps?: DepsZebra): (ms: number) => Promise<void> {
  return deps?.esperar ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
}

function timeout(ms: number): AbortSignal | undefined {
  return typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(ms) : undefined;
}

function textoDeError(e: unknown): string {
  if (e instanceof Error) return e.name === "TimeoutError" || e.name === "AbortError" ? "Browser Print no respondió a tiempo" : e.message;
  return String(e);
}

/** POST a Browser Print con el formato que espera: text/plain y un JSON en el cuerpo. */
function post(base: string, ruta: "write" | "read", cuerpo: unknown, ms: number, deps?: DepsZebra): Promise<Response> {
  return fetchDe(deps)(`${base}/${ruta}`, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: JSON.stringify(cuerpo),
    signal: timeout(ms),
  });
}

async function detalleHttp(res: Response): Promise<string> {
  const texto = (await res.text().catch(() => "")).trim().slice(0, 200);
  return texto ? `Browser Print respondió ${res.status}: ${texto}` : `Browser Print respondió ${res.status}`;
}

/** La primera base de Browser Print que responde /available (http 9100 y después https 9101). */
export async function buscarServicio(deps?: DepsZebra): Promise<string> {
  const f = fetchDe(deps);
  for (const base of BROWSER_PRINT_URLS) {
    try {
      const res = await f(`${base}/available`, { signal: timeout(TIMEOUT_CONSULTA_MS) });
      if (res.ok) return base;
    } catch {
      // Probar la siguiente.
    }
  }
  throw new FallaZebra({ tipo: "sin_servicio" });
}

/** Dispositivos válidos de la respuesta de /available; si uno viene mal, se descarta solo ese. */
function dispositivosDe(json: unknown): DispositivoZebra[] | null {
  const todo = DisponiblesSchema.safeParse(json);
  if (todo.success) return todo.data.printer;
  if (typeof json !== "object" || json === null) return null;
  const crudos: unknown = (json as { printer?: unknown }).printer;
  if (!Array.isArray(crudos)) return null;
  return crudos.flatMap((d) => {
    const r = DispositivoZebraSchema.safeParse(d);
    return r.success ? [r.data] : [];
  });
}

async function predeterminadaDe(base: string, deps?: DepsZebra): Promise<DispositivoZebra | null> {
  try {
    const res = await fetchDe(deps)(`${base}/default?type=printer`, { signal: timeout(TIMEOUT_CONSULTA_MS) });
    if (!res.ok) return null;
    const texto = (await res.text()).trim();
    if (!texto) return null;
    const r = DispositivoZebraSchema.safeParse(JSON.parse(texto));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/** Impresoras que ve Browser Print (sin repetir uid) y la predeterminada, si hay. */
export async function listarImpresoras(
  base: string,
  deps?: DepsZebra,
): Promise<{ impresoras: DispositivoZebra[]; predeterminada: DispositivoZebra | null }> {
  const [disponibles, predeterminada] = await Promise.all([
    (async () => {
      let res: Response;
      try {
        res = await fetchDe(deps)(`${base}/available`, { signal: timeout(TIMEOUT_CONSULTA_MS) });
      } catch {
        throw new FallaZebra({ tipo: "sin_servicio" });
      }
      if (!res.ok) throw new FallaZebra({ tipo: "sin_servicio" });
      let json: unknown;
      try {
        json = await res.json();
      } catch {
        throw new FallaZebra({ tipo: "sin_servicio" });
      }
      const lista = dispositivosDe(json);
      if (!lista) throw new FallaZebra({ tipo: "sin_servicio" });
      return lista;
    })(),
    predeterminadaDe(base, deps),
  ]);

  const porUid = new Map<string, DispositivoZebra>();
  for (const d of disponibles) if (!porUid.has(d.uid)) porUid.set(d.uid, d);
  // La predeterminada puede no estar en /available (p. ej. todavía no la descubrió): se agrega igual.
  if (predeterminada && !porUid.has(predeterminada.uid)) porUid.set(predeterminada.uid, predeterminada);
  const impresoras = [...porUid.values()];
  if (!impresoras.length) throw new FallaZebra({ tipo: "sin_impresoras" });
  return { impresoras, predeterminada: predeterminada ? (porUid.get(predeterminada.uid) ?? predeterminada) : null };
}

/** Bloques STX…ETX completos de la respuesta cruda. */
function bloquesHostStatus(texto: string): string[] {
  const partes = texto.split("\u0002").slice(1);
  const bloques: string[] = [];
  for (const p of partes) {
    const fin = p.indexOf("\u0003");
    if (fin >= 0) bloques.push(p.slice(0, fin).trim());
  }
  return bloques;
}

/** Estado de ~HS, o null si el texto no es legible. */
function intentarParsear(texto: string): EstadoZebra | null {
  let bloques = bloquesHostStatus(texto);
  // Si quedó una respuesta vieja en el buffer, la del ~HS recién pedido son los 3 últimos bloques.
  if (bloques.length > 3) bloques = bloques.slice(-3);
  if (bloques.length < 2) return null;
  const campos = (b: string) => b.split(",").map((c) => c.trim());
  const l1 = campos(bloques[0]);
  const l2 = campos(bloques[1]);
  const numerico = (c: string) => /^\d+$/.test(c);
  if (l1.length < 12 || l2.length < 11 || !l1.every(numerico) || !l2.every(numerico)) return null;
  const activo = (c: string) => Number(c) !== 0;

  const problemas: string[] = [];
  if (activo(l1[1])) problemas.push("Sin etiquetas");
  if (activo(l1[2])) problemas.push("En pausa");
  if (activo(l2[2])) problemas.push("Cabezal abierto");
  if (activo(l2[3])) problemas.push("Sin ribbon");
  if (activo(l1[5])) problemas.push("Buffer lleno");
  if (activo(l1[10]) || activo(l1[11])) problemas.push("Temperatura");
  return { lista: problemas.length === 0, problemas };
}

/**
 * Interpreta la respuesta de ~HS (host status). Línea 1 `aaa,b,c,dddd,eee,f,g,h,iii,j,k,l`:
 * b sin papel, c pausa, f buffer lleno, k baja temperatura, l sobretemperatura. Línea 2
 * `mmm,n,o,p,q,r,s,t,uuuuuuuu,v,www`: o cabezal abierto, p sin ribbon.
 */
export function parsearHostStatus(texto: string): EstadoZebra {
  return intentarParsear(texto) ?? { lista: false, problemas: [ESTADO_ILEGIBLE] };
}

/** Pide ~HS a la impresora y lo interpreta (no imprime nada). */
export async function leerEstado(base: string, d: DispositivoZebra, deps?: DepsZebra): Promise<EstadoZebra> {
  const esperar = esperarDe(deps);
  const ilegible = (motivo?: string): EstadoZebra => ({
    lista: false,
    problemas: motivo ? [ESTADO_ILEGIBLE, motivo] : [ESTADO_ILEGIBLE],
  });

  let res: Response;
  try {
    res = await post(base, "write", { device: d, data: "~HS" }, TIMEOUT_CONSULTA_MS, deps);
  } catch {
    throw new FallaZebra({ tipo: "sin_servicio" });
  }
  if (!res.ok) return ilegible(await detalleHttp(res));

  let acumulado = "";
  for (let intento = 0; intento < INTENTOS_LECTURA; intento++) {
    await esperar(ESPERA_ESTADO_MS);
    let lectura: Response;
    try {
      lectura = await post(base, "read", { device: d }, TIMEOUT_CONSULTA_MS, deps);
    } catch {
      throw new FallaZebra({ tipo: "sin_servicio" });
    }
    if (!lectura.ok) return ilegible(await detalleHttp(lectura));
    acumulado += await lectura.text();
    const estado = intentarParsear(acumulado);
    if (estado) return estado;
  }
  return ilegible();
}

/** Manda ZPL crudo a la impresora. Si falla lanza FallaZebra `envio` con `enviados: 0`. */
export async function enviarZpl(base: string, d: DispositivoZebra, zpl: string, deps?: DepsZebra): Promise<void> {
  let res: Response;
  try {
    res = await post(base, "write", { device: d, data: zpl }, TIMEOUT_ENVIO_MS, deps);
  } catch (e) {
    throw new FallaZebra({ tipo: "envio", mensaje: textoDeError(e), enviados: 0 });
  }
  if (!res.ok) throw new FallaZebra({ tipo: "envio", mensaje: await detalleHttp(res), enviados: 0 });
}

/**
 * Imprime los rótulos: primero verifica el estado (~HS) y después manda lotes de ROTULOS_POR_ENVIO
 * (un solo write por lote), avisando el progreso. Si un lote falla, `enviados` dice cuántos rótulos
 * ya salieron (se reintenta desde el siguiente).
 */
export async function imprimirRotulos(
  base: string,
  d: DispositivoZebra,
  zpls: readonly string[],
  onProgreso?: (enviados: number, total: number) => void,
  deps?: DepsZebra,
): Promise<void> {
  const total = zpls.length;
  if (!total) return;
  const estado = await leerEstado(base, d, deps);
  if (!estado.lista) throw new FallaZebra({ tipo: "impresora_no_lista", problemas: estado.problemas });

  let enviados = 0;
  for (let i = 0; i < total; i += ROTULOS_POR_ENVIO) {
    const lote = zpls.slice(i, i + ROTULOS_POR_ENVIO);
    try {
      await enviarZpl(base, d, lote.join("\n"), deps);
    } catch (e) {
      const mensaje = e instanceof FallaZebra && e.detalle.tipo === "envio" ? e.detalle.mensaje : textoDeError(e);
      throw new FallaZebra({ tipo: "envio", mensaje, enviados, total });
    }
    enviados += lote.length;
    onProgreso?.(enviados, total);
  }
}

/** Mensaje en castellano para la pantalla. `total` (opcional) completa el "de T" de un envío cortado. */
export function mensajeDeFalla(e: ErrorZebra, total?: number): string {
  switch (e.tipo) {
    case "sin_servicio":
      return "No encuentro Zebra Browser Print en esta PC. Tiene que estar instalado y abierto, la PC conectada a WiFi-Handheld y el navegador con permiso de acceso a la red local para el tablero.";
    case "sin_impresoras":
      return "Zebra Browser Print está abierto pero no ve ninguna impresora. Revisá que la Zebra esté prendida y en la red WiFi-Handheld, y agregala en Browser Print.";
    case "impresora_no_lista":
      return `La impresora no está lista: ${e.problemas.join(", ") || "estado desconocido"}. Corregilo y volvé a imprimir.`;
    case "envio": {
      const t = e.total ?? total;
      const de = t !== undefined ? ` de ${t}` : "";
      const ya = e.enviados > 0 ? ` Ya salieron ${e.enviados}: reintentá desde el ${e.enviados + 1}.` : "";
      return `Se cortó en el rótulo ${e.enviados + 1}${de}: ${e.mensaje}.${ya}`;
    }
  }
}

function almacen(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

/** Guarda el uid de la impresora elegida en esta PC. */
export function recordarImpresora(uid: string): void {
  try {
    almacen()?.setItem(CLAVE_IMPRESORA_ZEBRA, uid);
  } catch {
    // Sin localStorage (modo privado lleno, SSR): no se recuerda.
  }
}

/** El uid recordado en esta PC, o null. */
export function impresoraRecordada(): string | null {
  try {
    const uid = almacen()?.getItem(CLAVE_IMPRESORA_ZEBRA);
    return uid ? uid : null;
  } catch {
    return null;
  }
}
