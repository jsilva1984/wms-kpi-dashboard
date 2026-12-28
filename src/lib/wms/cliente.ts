// Solo servidor: usa credenciales del WMS (WMS_BASE_URL, WMS_USER, WMS_PASSWORD).
// No importar desde componentes cliente.

/**
 * Cliente HTTP contra el WMS (Spring + ExtJS, login por formulario, cookie de sesión, sin CSRF).
 * Lecturas por allowlist; las únicas escrituras son las de `ENDPOINTS_WMS_ESCRITURA` (sin reintentos).
 * Nunca loguear la contraseña ni las cookies.
 */

/** Endpoints permitidos (todos GET de lectura). Cualquier otro no compila. */
export const ENDPOINTS_WMS = [
  "pedido/find_resumen_grupo_by",
  "pedido/find_resumen_tienda_by",
  "pedido/find_resumen_grupo_tienda_by",
  "pedido/find_by",
  // F6 Producción: Indicadores > Productividad y lista de marcas del WMS.
  "indicadores/find_by_productividad",
  "producto/distinct_marca",
  // Pendiente de Despacho: Bandeja comercial (Clientes) y Pre despacho (Propios).
  "pallet/find_bandeja_comercial",
  "pallet/find_pre_despacho",
  // Pendiente de Despacho: catálogo de productos por seller y master (marca de las cajas sin pedido).
  "producto/find_by_paginated",
  // Status Carga Inicial: lista de pedidos (combo "Pedido" de Resumen CI).
  "carga_inicial/find_all",
  // Seguimiento de Remanentes: despachos (guía) de un contenedor.
  "despacho/find_by_cab",
  // Predespacho de Remanentes: clientes (id interno), lugares de entrega y datos editables del contenedor.
  "cliente/find_all",
  "sucursal/find_by",
  "pallet/find_by_paginated",
  // Predespacho › Corregir contenedores: estados de contenedor (agrupador=PA) para pasar de "_A" a "_C".
  "estado/find_by",
  // Planeamiento (No Ecom GR&T y Olas Ecom): sectores y pickers de la ventana "Planificar picking consolidado".
  "almacen/sectores_disponibles",
  "almacen/sectores_prioridad_picking",
  "usuario/find_all",
  // Planeamiento › Asignar pickers: olas de picking (estado, tipo, agrupación) de la ventana "Picking".
  "picking/find_by",
  // Planeamiento › Status de oleadas: avance (requeridas, pickeadas, separadas) por ola y piso.
  "picking/find_avance_by",
  // Ciclo del pedido: líneas de las olas (el WMS toma fecha_hh como "desde").
  "picking/planes_picking/find_by",
  // Expedición › Para imprimir: copias de guía por tipo (CANT_GUIA_<TIPO>) → { valor: "2" }.
  "parametro/find_by_nombre",
] as const;
/** Precios: stock por SKU de un contenedor (`pallet/{palletId}/stock`, GET). Solo ids numéricos. */
export type EndpointStockPallet = `pallet/${number}/stock`;
export const endpointStockPallet = (palletId: number): EndpointStockPallet => {
  if (!Number.isSafeInteger(palletId) || palletId <= 0) throw new WmsError("WMS_ERROR", "Id de contenedor inválido.");
  return `pallet/${palletId}/stock`;
};
/** Ciclo del pedido: historial de estados de un pedido, cajas de una guía y contenido de una caja (GET). */
export type EndpointCiclo =
  | `pedido/${number}/estados`
  | `despacho/${number}/find_by_det`
  | `pallet/${string}/contenido_by_numero_as_dto`;
const idValido = (id: number, que: string): number => {
  if (!Number.isSafeInteger(id) || id <= 0) throw new WmsError("WMS_ERROR", `Id de ${que} inválido.`);
  return id;
};
export const endpointEstadosPedido = (pedidoId: number): EndpointCiclo => `pedido/${idValido(pedidoId, "pedido")}/estados`;
export const endpointCajasGuia = (cabId: number): EndpointCiclo => `despacho/${idValido(cabId, "guía")}/find_by_det`;
export const endpointContenidoCaja = (numero: string): EndpointCiclo => {
  if (!/^[A-Z]{2}\d{1,12}$/.test(numero)) throw new WmsError("WMS_ERROR", "Número de caja inválido.");
  return `pallet/${numero}/contenido_by_numero_as_dto`;
};
export type EndpointWms = (typeof ENDPOINTS_WMS)[number] | EndpointStockPallet | EndpointCiclo;

/**
 * Exportaciones CSV que el WMS solo sirve por POST de formulario (son lecturas: el botón
 * "CSV Completo" de la pantalla hace un submit). Cualquier otro no compila.
 */
export const ENDPOINTS_WMS_CSV = [
  // Pendiente de Despacho: Contenedores (tipo CI, no despachados) → marca de cada contenedor.
  "pallet/find_by_as_csv",
  // Status Carga Inicial / Remanentes: "CSV Completo" de Resumen CI de un pedido.
  "carga_inicial/findResumen_byToCSV",
  // Expedición › Para imprimir: "Packing List" de una guía (form cabId) → qué SKU lleva cada caja.
  "despacho/packing_list",
] as const;
export type EndpointWmsCsv = (typeof ENDPOINTS_WMS_CSV)[number];

/**
 * ESCRITURAS en el WMS (Predespacho de Remanentes y Planeamiento). Un solo intento, nunca se reintentan: un reintento podría
 * reasignar dos veces o generar remitos duplicados. Cualquier otro no compila.
 */
export const ENDPOINTS_WMS_ESCRITURA = [
  // Contenedores › Editar: validación previa (JSON {palletId}) y guardado (formulario).
  "pallet/validar_edicion",
  "pallet/actualizar",
  // Pre despacho › Imprimir remito › Descargar PDF: genera los remitos y devuelve el PDF.
  "despacho/imprimir_pre_remito_pdf",
  // Expedición › Para imprimir: PDF de la guía y de los remitos (form cantidad, despachos, impresora_id vacío). Solo
  // arman el PDF: la guía no cambia (verificado 28/12/2026). No existe por GET.
  "despacho/imprimir_guia_pdf",
  "despacho/imprimir_remito_pdf",
  // Planificar pedidos No Ecom: submit de la ventana "Planificar picking consolidado" (Reposición / B2B).
  "wms/planificar_picking_grupo_tienda",
  // Olas Ecom: submit de Planificación de picking consolidado (ECOM). Una ola SU puede llevar 1000 paquetes: usa el
  // mismo TIMEOUT_LECTURA_MS (120 s) que todo request de la sesión, igual al TIMEOUT_ENVIO_MS del Agente del Panel.
  "wms/planificar_picking",
  // Asignar pickers (ventana "Agrupación" de una ola). Los tres son POST JSON y se llaman con `sesion.escribirJson`:
  //  - resumen: es una LECTURA (unidades/posiciones/contenedores por piso), pero el WMS solo la sirve por POST JSON;
  //    está acá porque getJson es solo GET. No modifica nada.
  "picking/agrupacion/resumen",
  //  - asignar: arma el reparto de pickers por piso/pasillo y lo devuelve; NO persiste nada.
  "picking/agrupacion/asignar",
  //  - guardar: PERSISTE la agrupación (nombre + cantidad de pickers) en la ola. Nunca se reintenta.
  "picking/agrupacion/guardar",
  // Precios: opción 6 "Transfer.SKU/EAN" de la handheld (form pallet, sku, cantidades, palletDestino). Mueve stock.
  "wms/transferir_sku",
] as const;
export type EndpointWmsEscritura = (typeof ENDPOINTS_WMS_ESCRITURA)[number];

/** Archivo binario devuelto por el WMS (PDF). */
export type ArchivoWms = { contentType: string; bytes: Uint8Array };

export type CodigoWmsError = "FALTA_CONFIG_WMS" | "WMS_LOGIN" | "WMS_ERROR" | "SIN_DATOS";

export class WmsError extends Error {
  readonly codigo: CodigoWmsError;

  constructor(codigo: CodigoWmsError, mensaje: string, opciones?: { cause?: unknown }) {
    super(mensaje, opciones);
    this.name = "WmsError";
    this.codigo = codigo;
  }
}

export interface SesionWms {
  /** GET JSON de un endpoint permitido, con la cookie de sesión y reintentos. */
  getJson(endpoint: EndpointWms, params: URLSearchParams): Promise<unknown>;
  /** POST de formulario a una exportación CSV permitida; devuelve el texto (decodificado por charset). */
  postCsv(endpoint: EndpointWmsCsv, form: URLSearchParams): Promise<string>;
  /** ESCRITURA: POST con cuerpo JSON → respuesta JSON. Un solo intento. */
  escribirJson(endpoint: EndpointWmsEscritura, cuerpo: Record<string, unknown>): Promise<unknown>;
  /** ESCRITURA: POST de formulario → respuesta JSON. Un solo intento. */
  escribirForm(endpoint: EndpointWmsEscritura, form: URLSearchParams): Promise<unknown>;
  /** ESCRITURA: POST de formulario → archivo (PDF). Un solo intento. */
  escribirFormArchivo(endpoint: EndpointWmsEscritura, form: URLSearchParams): Promise<ArchivoWms>;
  /** ESCRITURA: POST de formulario → cuerpo de la respuesta como texto (el que lo llama lo interpreta). Un solo intento. */
  escribirFormTexto(endpoint: EndpointWmsEscritura, form: URLSearchParams): Promise<string>;
}

const TIMEOUT_LOGIN_MS = 30_000;
const TIMEOUT_LECTURA_MS = 120_000;
/** Intentos totales por request (igual que el original). */
const REINTENTOS = 3;
const MAX_REDIRECCIONES = 5;
const ESTADOS_REDIRECCION = new Set([301, 302, 303, 307, 308]);

const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/* ---------------- Configuración ---------------- */

type ConfigWms = { base: string; usuario: string; password: string };

/**
 * Cuenta del WMS con la que se abre la sesión:
 *  - "tablero": usuario dedicado del tablero (WMS_USER / WMS_PASSWORD), para todo lo demás.
 *  - "planificacion": usuario personal de quien planifica (WMS_PLANIF_USER / WMS_PLANIF_PASSWORD), para que
 *    las olas queden a su nombre en el WMS. Sin respaldo: si faltan, falla (nunca planifica como "tablero").
 */
export type CuentaWms = "tablero" | "planificacion";

function leerConfig(cuenta: CuentaWms): ConfigWms {
  const base = process.env.WMS_BASE_URL?.trim();
  const planif = cuenta === "planificacion";
  const usuario = (planif ? process.env.WMS_PLANIF_USER : process.env.WMS_USER)?.trim();
  const password = planif ? process.env.WMS_PLANIF_PASSWORD : process.env.WMS_PASSWORD;
  if (!base || !usuario || !password) {
    throw new WmsError(
      "FALTA_CONFIG_WMS",
      planif
        ? "Falta configurar el usuario de planificación del WMS (WMS_BASE_URL, WMS_PLANIF_USER, WMS_PLANIF_PASSWORD)."
        : "Falta configurar el acceso al WMS (WMS_BASE_URL, WMS_USER, WMS_PASSWORD).",
    );
  }
  // Sin barra final: las URLs se arman como `${base}/${ruta}`.
  return { base: base.replace(/\/+$/, ""), usuario, password };
}

/* ---------------- Cookies ---------------- */

/** Cookie jar mínimo nombre → valor (un solo host). */
class CookieJar {
  private readonly cookies = new Map<string, string>();

  guardar(res: Response): void {
    for (const linea of res.headers.getSetCookie()) {
      const par = linea.split(";", 1)[0] ?? "";
      const igual = par.indexOf("=");
      if (igual <= 0) continue;
      const nombre = par.slice(0, igual).trim();
      const valor = par.slice(igual + 1).trim();
      // Valor vacío o Max-Age=0: el servidor la borra.
      if (valor === "" || /;\s*max-age=0\b/i.test(linea)) this.cookies.delete(nombre);
      else this.cookies.set(nombre, valor);
    }
  }

  /** Headers + `Cookie` (solo si hay cookies). */
  conCookie(headers: Record<string, string> = {}): Record<string, string> {
    if (this.cookies.size === 0) return headers;
    const cookie = Array.from(this.cookies, ([n, v]) => `${n}=${v}`).join("; ");
    return { ...headers, Cookie: cookie };
  }
}

/* ---------------- Helpers HTTP ---------------- */

/** Libera el body sin leerlo (evita conexiones colgadas). */
async function descartar(res: Response): Promise<void> {
  try {
    await res.body?.cancel();
  } catch {
    // sin importancia
  }
}

/** ¿La URL es la pantalla de login o trae un error de login? */
function esUrlDeLogin(url: URL): boolean {
  const ruta = url.pathname.replace(/\/+$/, "").toLowerCase();
  return ruta.endsWith("/login") || /error/i.test(url.search);
}

/**
 * Hace un request con `redirect: "manual"` y sigue hasta MAX_REDIRECCIONES
 * acumulando cookies. Las redirecciones se siguen siempre con GET.
 * Devuelve la última respuesta (body sin consumir) y su URL.
 */
type PedidoInicial = {
  method: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
};

async function seguirRedirecciones(
  jar: CookieJar,
  url: URL,
  init: PedidoInicial,
): Promise<{ res: Response; url: URL }> {
  let actual = url;
  let res = await fetch(actual, {
    method: init.method,
    body: init.body,
    redirect: "manual",
    cache: "no-store",
    headers: jar.conCookie(init.headers),
    signal: AbortSignal.timeout(TIMEOUT_LOGIN_MS),
  });
  jar.guardar(res);

  for (let saltos = 0; ESTADOS_REDIRECCION.has(res.status); saltos++) {
    const location = res.headers.get("location");
    if (!location) break;
    if (saltos >= MAX_REDIRECCIONES) {
      await descartar(res);
      throw new WmsError("WMS_LOGIN", "El WMS redirigió demasiadas veces durante el login.");
    }
    await descartar(res);
    actual = new URL(location, actual);
    res = await fetch(actual, {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
      headers: jar.conCookie(),
      signal: AbortSignal.timeout(TIMEOUT_LOGIN_MS),
    });
    jar.guardar(res);
  }
  return { res, url: actual };
}

/* ---------------- Login ---------------- */

/** Abre una sesión nueva en el WMS (login por formulario) con la cuenta indicada ("tablero" por defecto). */
export async function abrirSesionWms(cuenta: CuentaWms = "tablero"): Promise<SesionWms> {
  const { base, usuario, password } = leerConfig(cuenta);
  const jar = new CookieJar();

  let urlBase: URL;
  try {
    urlBase = new URL(`${base}/`);
  } catch (err) {
    throw new WmsError("FALTA_CONFIG_WMS", "WMS_BASE_URL no es una URL válida.", { cause: err });
  }

  try {
    // (a) Cookies iniciales.
    const inicial = await seguirRedirecciones(jar, urlBase, { method: "GET" });
    await descartar(inicial.res);

    // (b) + (c) Login por formulario y redirecciones manuales.
    const cuerpo = new URLSearchParams({ ssoId: usuario, password });
    const login = await seguirRedirecciones(jar, new URL(`${base}/login`), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: cuerpo.toString(),
    });
    await descartar(login.res);

    // Solo se rechaza con señal explícita (?error o 4xx/5xx). Si el login responde 200
    // sin redirigir (login AJAX), la sesión se verifica en la primera lectura: getJson
    // devuelve WMS_LOGIN si el WMS manda HTML o redirige al login.
    if (/error/i.test(login.url.search) || login.res.status >= 400) {
      throw new WmsError(
        "WMS_LOGIN",
        "No se pudo entrar al WMS: revisá el usuario y la contraseña configurados.",
      );
    }
  } catch (err) {
    if (err instanceof WmsError) throw err;
    // Red caída, DNS o timeout: sin detalles sensibles.
    throw new WmsError("WMS_ERROR", "No se pudo conectar con el WMS para iniciar sesión.", {
      cause: err,
    });
  }

  return {
    getJson: (endpoint, params) =>
      conReintentos(() => intentoLeer(base, jar, endpoint, { method: "GET", params }, "json")),
    postCsv: (endpoint, form) =>
      conReintentos(async () => {
        const texto = await intentoLeer(base, jar, endpoint, { method: "POST", form }, "texto");
        return texto as string;
      }),
    escribirJson: (endpoint, cuerpo) => intentoLeer(base, jar, endpoint, { method: "POST", json: cuerpo }, "json"),
    escribirForm: (endpoint, form) => intentoLeer(base, jar, endpoint, { method: "POST", form }, "json"),
    escribirFormArchivo: async (endpoint, form) =>
      (await intentoLeer(base, jar, endpoint, { method: "POST", form }, "archivo")) as ArchivoWms,
    escribirFormTexto: async (endpoint, form) =>
      (await intentoLeer(base, jar, endpoint, { method: "POST", form }, "texto")) as string,
  };
}

/* ---------------- Lectura ---------------- */

type Pedido =
  | { method: "GET"; params: URLSearchParams }
  | { method: "POST"; form: URLSearchParams }
  | { method: "POST"; json: Record<string, unknown> };

/** Charset del Content-Type ("text/csv;charset=ISO-8859-1" → "iso-8859-1"); utf-8 por defecto. */
function charsetDe(contentType: string): string {
  const m = /charset=([^;]+)/i.exec(contentType);
  return (m?.[1] ?? "utf-8").trim().replace(/^"|"$/g, "").toLowerCase();
}

/**
 * Un intento (GET JSON, POST de formulario o JSON) que devuelve JSON, texto o un archivo.
 * Lanza WmsError con el código que corresponda.
 */
async function intentoLeer(
  base: string,
  jar: CookieJar,
  endpoint: EndpointWms | EndpointWmsCsv | EndpointWmsEscritura,
  pedido: Pedido,
  como: "json" | "texto" | "archivo",
): Promise<unknown> {
  const url =
    pedido.method === "GET"
      ? new URL(`${base}/${endpoint}?${pedido.params.toString()}`)
      : new URL(`${base}/${endpoint}`);
  let res: Response;
  try {
    res = await fetch(url, {
      method: pedido.method,
      redirect: "manual",
      cache: "no-store",
      ...("form" in pedido ? { body: pedido.form.toString() } : {}),
      ...("json" in pedido ? { body: JSON.stringify(pedido.json) } : {}),
      headers: jar.conCookie({
        "X-Requested-With": "XMLHttpRequest",
        Accept: como === "json" ? "application/json" : como === "archivo" ? "application/pdf, */*" : "text/csv, text/plain, */*",
        ...("form" in pedido ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
        ...("json" in pedido ? { "Content-Type": "application/json" } : {}),
      }),
      signal: AbortSignal.timeout(TIMEOUT_LECTURA_MS),
    });
  } catch (err) {
    const timeout = err instanceof Error && err.name === "TimeoutError";
    throw new WmsError(
      "WMS_ERROR",
      timeout
        ? `${endpoint}: el WMS no respondió en ${TIMEOUT_LECTURA_MS / 1000} s.`
        : `${endpoint}: no se pudo conectar con el WMS.`,
      { cause: err },
    );
  }
  jar.guardar(res);

  if (ESTADOS_REDIRECCION.has(res.status)) {
    const location = res.headers.get("location");
    await descartar(res);
    if (location && esUrlDeLogin(new URL(location, url))) {
      throw new WmsError("WMS_LOGIN", "La sesión del WMS no es válida (redirigió al login).");
    }
    throw new WmsError("WMS_ERROR", `${endpoint}: el WMS respondió una redirección inesperada (${res.status}).`);
  }
  if (res.status === 401 || res.status === 403) {
    await descartar(res);
    throw new WmsError("WMS_LOGIN", `La sesión del WMS no es válida (${endpoint} respondió ${res.status}).`);
  }
  if (!res.ok) {
    await descartar(res);
    throw new WmsError("WMS_ERROR", `${endpoint} respondió ${res.status}.`);
  }

  const tipo = res.headers.get("content-type") ?? "";
  if (tipo.toLowerCase().includes("text/html")) {
    await descartar(res);
    throw new WmsError("WMS_LOGIN", "La sesión del WMS no es válida (devolvió una página HTML).");
  }

  if (como === "archivo") {
    try {
      return { contentType: tipo, bytes: new Uint8Array(await res.arrayBuffer()) } satisfies ArchivoWms;
    } catch (err) {
      throw new WmsError("WMS_ERROR", `${endpoint}: no se pudo leer el archivo del WMS.`, { cause: err });
    }
  }
  if (como === "texto") {
    try {
      const bytes = await res.arrayBuffer();
      return new TextDecoder(charsetDe(tipo)).decode(bytes);
    } catch (err) {
      throw new WmsError("WMS_ERROR", `${endpoint}: no se pudo leer la respuesta del WMS.`, { cause: err });
    }
  }
  try {
    return (await res.json()) as unknown;
  } catch (err) {
    throw new WmsError("WMS_ERROR", `${endpoint}: la respuesta del WMS no es JSON válido.`, {
      cause: err,
    });
  }
}

/** Reintentos (1 s × intento). La sesión inválida no se reintenta. */
async function conReintentos<T>(intento: () => Promise<T>): Promise<T> {
  let ultimo: unknown;
  for (let n = 1; n <= REINTENTOS; n++) {
    try {
      return await intento();
    } catch (err) {
      if (err instanceof WmsError && err.codigo === "WMS_LOGIN") throw err;
      ultimo = err;
      if (n < REINTENTOS) await esperar(1000 * n);
    }
  }
  throw ultimo;
}
