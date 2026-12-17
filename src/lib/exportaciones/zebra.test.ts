import { afterEach, describe, expect, it, vi } from "vitest";

import { BROWSER_PRINT_URLS, CLAVE_IMPRESORA_ZEBRA, type DispositivoZebra, type ErrorZebra } from "@/schemas/exportaciones/zebra";

import {
  buscarServicio,
  enviarZpl,
  FallaZebra,
  impresoraRecordada,
  imprimirRotulos,
  leerEstado,
  listarImpresoras,
  mensajeDeFalla,
  parsearHostStatus,
  recordarImpresora,
  type DepsZebra,
} from "./zebra";

const BASE = BROWSER_PRINT_URLS[0];

const zd421: DispositivoZebra = {
  deviceType: "printer",
  uid: "10.249.0.225",
  provider: "com.zebra.ds.webdriver.desktop.provider.DefaultDeviceProvider",
  name: "10.249.0.225",
  connection: "network",
  version: 4,
  manufacturer: "Zebra Technologies",
};
const otra: DispositivoZebra = { ...zd421, uid: "10.249.0.226", name: "10.249.0.226" };

/** Respuesta real de ~HS de la ZD421 del CD (lista). */
const HS_OK =
  "\u0002030,0,0,1206,000,0,0,0,000,0,0,0\u0003\r\n\u0002001,0,0,0,1,2,6,0,00000000,1,000\u0003\r\n\u00020000,0\u0003\r\n";

function hs(l1: string, l2: string): string {
  return `\u0002${l1}\u0003\r\n\u0002${l2}\u0003\r\n\u00020000,0\u0003\r\n`;
}

interface Llamada {
  url: string;
  init: RequestInit | undefined;
}

function fetchFalso(responder: (url: string, init: RequestInit | undefined) => Response | Promise<Response>) {
  const llamadas: Llamada[] = [];
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    llamadas.push({ url, init });
    return responder(url, init);
  }) as unknown as typeof globalThis.fetch;
  const deps: DepsZebra = { fetch, esperar: async () => {} };
  return { deps, llamadas };
}

function cuerpo(init: RequestInit | undefined): { device?: DispositivoZebra; data?: string } {
  return JSON.parse(String(init?.body)) as { device?: DispositivoZebra; data?: string };
}

async function falla(p: Promise<unknown>): Promise<ErrorZebra> {
  try {
    await p;
  } catch (e) {
    if (e instanceof FallaZebra) return e.detalle;
    throw e;
  }
  throw new Error("No falló");
}

describe("buscarServicio", () => {
  it("usa http 9100 si responde", async () => {
    const { deps } = fetchFalso(() => new Response('{"printer":[]}'));
    await expect(buscarServicio(deps)).resolves.toBe("http://127.0.0.1:9100");
  });

  it("cae a https 9101 si 9100 falla", async () => {
    const { deps, llamadas } = fetchFalso((url) => {
      if (url.startsWith("http://127.0.0.1:9100")) throw new TypeError("Failed to fetch");
      return new Response('{"printer":[]}');
    });
    await expect(buscarServicio(deps)).resolves.toBe("https://127.0.0.1:9101");
    expect(llamadas.map((l) => l.url)).toEqual(["http://127.0.0.1:9100/available", "https://127.0.0.1:9101/available"]);
  });

  it("cae a 9101 si 9100 responde con error HTTP", async () => {
    const { deps } = fetchFalso((url) => new Response("", { status: url.includes(":9100") ? 500 : 200 }));
    await expect(buscarServicio(deps)).resolves.toBe("https://127.0.0.1:9101");
  });

  it("sin_servicio si ninguna responde", async () => {
    const { deps } = fetchFalso(() => {
      throw new TypeError("Failed to fetch");
    });
    expect(await falla(buscarServicio(deps))).toEqual({ tipo: "sin_servicio" });
  });
});

describe("listarImpresoras", () => {
  it("valida, descarta inválidos, deduplica por uid y trae la predeterminada", async () => {
    const { deps } = fetchFalso((url) => {
      if (url.endsWith("/available")) return new Response(JSON.stringify({ printer: [zd421, { ...zd421 }, otra, { name: "rota" }] }));
      if (url.endsWith("/default?type=printer")) return new Response(JSON.stringify(otra));
      return new Response("", { status: 404 });
    });
    const r = await listarImpresoras(BASE, deps);
    expect(r.impresoras.map((d) => d.uid)).toEqual([zd421.uid, otra.uid]);
    expect(r.predeterminada?.uid).toBe(otra.uid);
  });

  it("predeterminada null si /default viene vacío", async () => {
    const { deps } = fetchFalso((url) =>
      url.endsWith("/available") ? new Response(JSON.stringify({ printer: [zd421] })) : new Response(""),
    );
    const r = await listarImpresoras(BASE, deps);
    expect(r.impresoras).toHaveLength(1);
    expect(r.predeterminada).toBeNull();
  });

  it("sin_impresoras si no hay ninguna", async () => {
    const { deps } = fetchFalso((url) => (url.endsWith("/available") ? new Response("{}") : new Response("")));
    expect(await falla(listarImpresoras(BASE, deps))).toEqual({ tipo: "sin_impresoras" });
  });

  it("sin_servicio si /available no responde", async () => {
    const { deps } = fetchFalso(() => {
      throw new TypeError("Failed to fetch");
    });
    expect(await falla(listarImpresoras(BASE, deps))).toEqual({ tipo: "sin_servicio" });
  });
});

describe("parsearHostStatus", () => {
  it("la respuesta real de la ZD421 está lista", () => {
    expect(parsearHostStatus(HS_OK)).toEqual({ lista: true, problemas: [] });
  });

  it("sin papel y en pausa", () => {
    const e = parsearHostStatus(hs("030,1,1,1206,000,0,0,0,000,0,0,0", "001,0,0,0,1,2,6,0,00000000,1,000"));
    expect(e.lista).toBe(false);
    expect(e.problemas).toEqual(["Sin etiquetas", "En pausa"]);
  });

  it("cabezal abierto", () => {
    const e = parsearHostStatus(hs("030,0,0,1206,000,0,0,0,000,0,0,0", "001,0,1,0,1,2,6,0,00000000,1,000"));
    expect(e).toEqual({ lista: false, problemas: ["Cabezal abierto"] });
  });

  it("sin ribbon, buffer lleno y temperatura", () => {
    const e = parsearHostStatus(hs("030,0,0,1206,000,1,0,0,000,0,1,1", "001,0,0,1,1,2,6,0,00000000,1,000"));
    expect(e.problemas).toEqual(["Sin ribbon", "Buffer lleno", "Temperatura"]);
  });

  it("con una respuesta vieja en el buffer usa la última", () => {
    const vieja = hs("030,1,0,1206,000,0,0,0,000,0,0,0", "001,0,0,0,1,2,6,0,00000000,1,000");
    expect(parsearHostStatus(vieja + HS_OK).lista).toBe(true);
  });

  it("texto ilegible", () => {
    const ilegible = { lista: false, problemas: ["No pude leer el estado de la impresora"] };
    expect(parsearHostStatus("")).toEqual(ilegible);
    expect(parsearHostStatus("hola")).toEqual(ilegible);
    expect(parsearHostStatus("\u0002030,0,0\u0003\r\n\u0002001\u0003")).toEqual(ilegible);
  });
});

/** Browser Print falso: ~HS responde `estado`; los ZPL se guardan; el write N° `fallaEn` de ZPL da 500. */
function impresoraFalsa(estado: string, fallaEn?: number) {
  const zpls: string[] = [];
  const falso = fetchFalso((url, init) => {
    if (url.endsWith("/read")) return new Response(estado);
    if (url.endsWith("/write")) {
      const { data, device } = cuerpo(init);
      expect(device?.uid).toBe(zd421.uid);
      expect((init?.headers as Record<string, string>)["Content-Type"]).toBe("text/plain");
      if (data === "~HS") return new Response("{}");
      zpls.push(data ?? "");
      if (zpls.length === fallaEn) return new Response("Printer not reachable", { status: 500 });
      return new Response("{}");
    }
    return new Response("", { status: 404 });
  });
  return { ...falso, zpls };
}

const rotulosZpl = (n: number) => Array.from({ length: n }, (_, i) => `^XA^FD${i + 1}^FS^XZ`);

describe("leerEstado", () => {
  it("manda ~HS, lee y parsea", async () => {
    const { deps, llamadas } = impresoraFalsa(HS_OK);
    await expect(leerEstado(BASE, zd421, deps)).resolves.toEqual({ lista: true, problemas: [] });
    expect(llamadas.map((l) => l.url)).toEqual([`${BASE}/write`, `${BASE}/read`]);
    expect(cuerpo(llamadas[0].init).data).toBe("~HS");
  });

  it("junta la respuesta si llega en partes", async () => {
    const partes = [HS_OK.slice(0, 20), HS_OK.slice(20)];
    let i = 0;
    const { deps } = fetchFalso((url) => (url.endsWith("/read") ? new Response(partes[i++] ?? "") : new Response("{}")));
    await expect(leerEstado(BASE, zd421, deps)).resolves.toEqual({ lista: true, problemas: [] });
  });

  it("ilegible si la impresora nunca contesta", async () => {
    const { deps } = impresoraFalsa("");
    const e = await leerEstado(BASE, zd421, deps);
    expect(e.lista).toBe(false);
    expect(e.problemas[0]).toBe("No pude leer el estado de la impresora");
  });
});

describe("enviarZpl", () => {
  it("manda el ZPL tal cual con el dispositivo", async () => {
    const { deps, zpls } = impresoraFalsa(HS_OK);
    await enviarZpl(BASE, zd421, "^XA^XZ", deps);
    expect(zpls).toEqual(["^XA^XZ"]);
  });
});

describe("imprimirRotulos", () => {
  it("45 rótulos van en 3 envíos (20 + 20 + 5) con progreso", async () => {
    const { deps, zpls } = impresoraFalsa(HS_OK);
    const progreso: [number, number][] = [];
    await imprimirRotulos(BASE, zd421, rotulosZpl(45), (e, t) => progreso.push([e, t]), deps);
    expect(zpls).toHaveLength(3);
    expect(zpls.map((z) => z.match(/\^XA/g)?.length)).toEqual([20, 20, 5]);
    expect(zpls[0].startsWith("^XA^FD1^FS^XZ")).toBe(true);
    expect(zpls[2].endsWith("^XA^FD45^FS^XZ")).toBe(true);
    expect(progreso).toEqual([
      [20, 45],
      [40, 45],
      [45, 45],
    ]);
  });

  it("si el 2.º envío falla, corta con enviados = 20", async () => {
    const { deps, zpls } = impresoraFalsa(HS_OK, 2);
    const progreso: [number, number][] = [];
    const e = await falla(imprimirRotulos(BASE, zd421, rotulosZpl(45), (a, t) => progreso.push([a, t]), deps));
    expect(e.tipo).toBe("envio");
    if (e.tipo !== "envio") return;
    expect(e.enviados).toBe(20);
    expect(e.mensaje).toContain("500");
    expect(zpls).toHaveLength(2);
    expect(progreso).toEqual([[20, 45]]);
    expect(mensajeDeFalla(e, 45)).toContain("Se cortó en el rótulo 21 de 45");
  });

  it("no imprime si la impresora no está lista", async () => {
    const { deps, zpls } = impresoraFalsa(hs("030,1,0,1206,000,0,0,0,000,0,0,0", "001,0,1,0,1,2,6,0,00000000,1,000"));
    const e = await falla(imprimirRotulos(BASE, zd421, rotulosZpl(3), undefined, deps));
    expect(e).toEqual({ tipo: "impresora_no_lista", problemas: ["Sin etiquetas", "Cabezal abierto"] });
    expect(zpls).toHaveLength(0);
  });

  it("sin rótulos no hace nada", async () => {
    const { deps, llamadas } = impresoraFalsa(HS_OK);
    await imprimirRotulos(BASE, zd421, [], undefined, deps);
    expect(llamadas).toHaveLength(0);
  });
});

describe("mensajeDeFalla", () => {
  it("explica cada caso en castellano", () => {
    expect(mensajeDeFalla({ tipo: "sin_servicio" })).toContain("Zebra Browser Print");
    expect(mensajeDeFalla({ tipo: "sin_impresoras" })).toContain("ninguna impresora");
    expect(mensajeDeFalla({ tipo: "impresora_no_lista", problemas: ["Sin etiquetas", "En pausa"] })).toContain(
      "Sin etiquetas, En pausa",
    );
    expect(mensajeDeFalla({ tipo: "envio", mensaje: "x", enviados: 0 })).toContain("Se cortó en el rótulo 1");
  });

  it("FallaZebra lleva el detalle y el mensaje", () => {
    const e = new FallaZebra({ tipo: "sin_servicio" });
    expect(e).toBeInstanceOf(Error);
    expect(e.detalle).toEqual({ tipo: "sin_servicio" });
    expect(e.message).toBe(mensajeDeFalla({ tipo: "sin_servicio" }));
  });
});

describe("impresora recordada", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("guarda y lee el uid en localStorage", () => {
    const datos = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => datos.get(k) ?? null,
      setItem: (k: string, v: string) => void datos.set(k, v),
    });
    expect(impresoraRecordada()).toBeNull();
    recordarImpresora(zd421.uid);
    expect(datos.get(CLAVE_IMPRESORA_ZEBRA)).toBe(zd421.uid);
    expect(impresoraRecordada()).toBe(zd421.uid);
  });

  it("tolera que no exista localStorage", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(() => recordarImpresora("x")).not.toThrow();
    expect(impresoraRecordada()).toBeNull();
  });

  it("tolera que localStorage tire error", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceeded");
      },
    });
    expect(() => recordarImpresora("x")).not.toThrow();
    expect(impresoraRecordada()).toBeNull();
  });
});
