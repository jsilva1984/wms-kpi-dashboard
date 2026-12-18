import { z } from "zod";

import { TIPO_POR_ESTADO_CERRADO, type ContenedorValidado, type Correccion, type Validacion } from "@/schemas/predespacho/predespacho";

/** Lógica pura del Predespacho (Remanentes y Pendiente de Despacho; sin I/O; ver logica.test.ts). */

const txt = (v: unknown): string | null => {
  const s = typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
  return s === "" ? null : s;
};
const entero = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);

/** El filtro `numero` del WMS es por contenido y a veces trae HTML: número limpio en mayúsculas. */
export const numeroLimpio = (v: unknown) => String(v ?? "").replace(/<[^>]*>/g, "").trim().toUpperCase();

/** Código numérico al inicio de "1198 - VILLA DEVOTO - CHEEK S.A.". */
export function codigoDe(texto: string | null): string | null {
  const m = /^\s*(\d+)/.exec(texto ?? "");
  return m ? m[1] : null;
}

/** Contenedores pegados (uno por línea, o separados por espacios, comas o punto y coma), sin repetidos. */
export function parsearContenedores(texto: string): string[] {
  const vistos = new Set<string>();
  for (const t of texto.split(/[\s,;]+/)) {
    const c = t.trim().toUpperCase();
    if (c) vistos.add(c);
  }
  return [...vistos];
}

/* ---------------- Pre despacho ---------------- */

export const PreFilaSchema = z.looseObject({
  palletId: z.unknown().optional(),
  numero: z.unknown().optional(),
  clienteNombre: z.unknown().optional(),
  unidades: z.unknown().optional(),
  remito: z.unknown().optional(),
  remito_generado: z.unknown().optional(),
});
export type PreFila = { palletId: number | null; cliente: string | null; unidades: number | null; remito: string | null; generado: boolean };

/** Filas de `pallet/find_pre_despacho` (lista completa) agrupadas por contenedor. */
export function prePorContenedor(datos: unknown): Map<string, PreFila[]> {
  const mapa = new Map<string, PreFila[]>();
  for (const p of z.array(PreFilaSchema).parse(datos)) {
    const n = numeroLimpio(p.numero);
    if (!n) continue;
    const lista = mapa.get(n) ?? [];
    lista.push(aPreFila(p));
    mapa.set(n, lista);
  }
  return mapa;
}

const aPreFila = (p: z.infer<typeof PreFilaSchema>): PreFila => ({
  palletId: entero(p.palletId),
  cliente: txt(p.clienteNombre),
  unidades: typeof p.unidades === "number" ? p.unidades : null,
  remito: txt(p.remito),
  generado: p.remito_generado === true || txt(p.remito) !== null,
});

/** Filas de `pallet/find_pre_despacho?numero=` del contenedor exacto. */
export function preDelContenedor(datos: unknown, contenedor: string): PreFila[] {
  return z
    .array(PreFilaSchema)
    .parse(datos)
    .filter((p) => numeroLimpio(p.numero) === contenedor)
    .map(aPreFila);
}

/** Validación de un contenedor para un plan con destino `codigoDestino`. */
/** Despacho: no se reasigna; sirve si está en Pre despacho, sin remito y con un local asignado. */
export function clasificarDespacho(pre: readonly PreFila[], enOtroPlan: boolean): Validacion {
  if (enOtroPlan) return "EN_OTRO_PLAN";
  if (pre.length === 0) return "NO_ENCONTRADO";
  if (pre.some((p) => p.generado)) return "CON_REMITO";
  return pre.every((p) => codigoDe(p.cliente) !== null) ? "LISTO" : "SIN_CLIENTE";
}

export function clasificar(pre: readonly PreFila[], codigoDestino: string, enOtroPlan: boolean): Validacion {
  if (enOtroPlan) return "EN_OTRO_PLAN";
  if (pre.length === 0) return "NO_ENCONTRADO";
  if (pre.some((p) => p.generado)) return "CON_REMITO";
  return pre.every((p) => codigoDe(p.cliente) === codigoDestino) ? "LISTO" : "REASIGNAR";
}

/* ---------------- Contenedor (pantalla Contenedores › Editar) ---------------- */

export const PalletFilaSchema = z.looseObject({
  palletId: z.unknown().optional(),
  numero: z.unknown().optional(),
  tipo: z.unknown().optional(),
  sellerId: z.unknown().optional(),
  estadoId: z.unknown().optional(),
  tienda: z.unknown().optional(),
  clienteId: z.unknown().optional(),
  sucursalId: z.unknown().optional(),
  ruta: z.unknown().optional(),
  curva: z.unknown().optional(),
  grupo: z.unknown().optional(),
  estadoValor: z.unknown().optional(),
  clienteNombre: z.unknown().optional(),
  clienteCodigo: z.unknown().optional(),
  unidades: z.unknown().optional(),
});
export type PalletFila = z.infer<typeof PalletFilaSchema>;

const listaDe = <S extends z.ZodType>(schema: S, datos: unknown): z.infer<S>[] => {
  const filas = z.union([z.object({ content: z.array(schema) }), z.array(schema)]).parse(datos);
  return Array.isArray(filas) ? filas : filas.content;
};

/** Fila de `pallet/find_by_paginated?numero=` del contenedor exacto (o null). */
export function palletDelContenedor(datos: unknown, contenedor: string): PalletFila | null {
  return listaDe(PalletFilaSchema, datos).find((p) => numeroLimpio(p.numero) === contenedor) ?? null;
}

/** ¿Hay que reasignar el contenedor (otro cliente u otro lugar de entrega)? */
export const necesitaReasignar = (p: PalletFila, clienteId: number, sucursalId: number) =>
  entero(p.clienteId) !== clienteId || entero(p.sucursalId) !== sucursalId;

/**
 * Formulario de `pallet/actualizar` (Contenedores › Editar): los campos actuales del contenedor tal cual (vacío si
 * null) + estado, cliente y lugar de entrega indicados (vacío si null/undefined). Va `sucursalId` además de
 * `sucursal` (el que manda la pantalla): el WMS ignora `sucursal` y, sin `sucursalId`, el contenedor queda con el
 * lugar de entrega del cliente anterior.
 */
export function formEditar(
  p: PalletFila,
  campos: { estadoId: unknown; clienteId: unknown; sucursalId: unknown; tipo?: string | null },
): URLSearchParams {
  const v = (x: unknown) => (x === null || x === undefined ? "" : String(x));
  const palletId = entero(p.palletId);
  if (palletId === null) throw new Error("El contenedor no tiene palletId.");
  return new URLSearchParams([
    ["palletId", String(palletId)],
    ["tipo", v(campos.tipo ?? p.tipo)],
    ["sellerId", v(p.sellerId)],
    ["estadoId", v(campos.estadoId)],
    ["tienda", v(p.tienda)],
    ["clienteId", v(campos.clienteId)],
    ["sucursal", v(campos.sucursalId)],
    ["sucursalId", v(campos.sucursalId)],
    ["ruta", v(p.ruta)],
    ["curva", v(p.curva)],
    ["grupo", v(p.grupo)],
  ]);
}

/** Formulario de `pallet/actualizar` para reasignar: mismo estado, cliente y lugar de entrega nuevos. */
export const formReasignar = (p: PalletFila, clienteId: number, sucursalId: number): URLSearchParams =>
  formEditar(p, { estadoId: p.estadoId, clienteId, sucursalId });

/* ---------------- Corregir contenedores que no figuran en Pre despacho ---------------- */

const EstadoFilaSchema = z.looseObject({ estadoId: z.unknown().optional(), valor: z.unknown().optional() });

/** Estados de contenedor de `estado/find_by?agrupador=PA` (array plano o `{content}`). */
export function estadosPallet(datos: unknown): { estadoId: number; valor: string }[] {
  const salida: { estadoId: number; valor: string }[] = [];
  for (const e of listaDe(EstadoFilaSchema, datos)) {
    const estadoId = entero(e.estadoId);
    const valor = txt(e.valor);
    if (estadoId !== null && valor !== null) salida.push({ estadoId, valor });
  }
  return salida;
}

/**
 * Qué corregir de un contenedor que no figura en Pre despacho (el Pre despacho solo lista cerrados "_C" y con cliente):
 *   - sin pallet → todo null (no existe en el WMS).
 *   - estado "_A" con su "_C" en la lista → estadoNuevo = el "_C" (y estadoIdNuevo su id).
 *   - estado "_C" → estadoNuevo null. Cualquier otro estado (o "_A" sin "_C") → no corregible.
 *   - asignarLocal = no tiene clienteId.
 *   - tipoNuevo = el tipo que exige el Pre despacho para el estado cerrado final (CI / DP), si el actual es otro
 *     (ej. "GU"); null si ya es ese o si el estado cerrado no tiene tipo conocido.
 *   Si no cambia ni el estado, ni el local, ni el tipo → no corregible (no sabemos por qué no figura).
 */
export function correccionDe(
  pallet: PalletFila | null,
  estados: readonly { estadoId: number; valor: string }[],
): { estadoWms: string | null; correccion: Correccion | null; estadoIdNuevo: number | null } {
  if (!pallet) return { estadoWms: null, correccion: null, estadoIdNuevo: null };
  const estadoWms = txt(pallet.estadoValor);
  const nada = { estadoWms, correccion: null, estadoIdNuevo: null };
  let nuevo: { estadoId: number; valor: string } | null = null;
  if (estadoWms?.endsWith("_A")) {
    const cerrado = `${estadoWms.slice(0, -2)}_C`;
    nuevo = estados.find((e) => e.valor === cerrado) ?? null;
    if (!nuevo) return nada;
  } else if (!estadoWms?.endsWith("_C")) {
    return nada;
  }
  const asignarLocal = entero(pallet.clienteId) === null;
  const tipoEsperado = TIPO_POR_ESTADO_CERRADO[nuevo?.valor ?? estadoWms ?? ""] ?? null;
  const tipoNuevo = tipoEsperado !== null && txt(pallet.tipo)?.toUpperCase() !== tipoEsperado ? tipoEsperado : null;
  if (!nuevo && !asignarLocal && tipoNuevo === null) return nada;
  return {
    estadoWms,
    correccion: { estadoNuevo: nuevo?.valor ?? null, asignarLocal, tipoNuevo, tipoActual: txt(pallet.tipo) },
    estadoIdNuevo: nuevo?.estadoId ?? null,
  };
}

/**
 * Local del contenedor legible ("1116 - SAN JUSTO - CHEEK S.A.") a partir de clienteCodigo / clienteNombre del pallet
 * (clienteNombre a veces ya viene con el código adelante). null si no tiene cliente.
 */
export function localDe(p: PalletFila | null): string | null {
  if (!p) return null;
  const codigo = txt(p.clienteCodigo);
  const nombre = txt(p.clienteNombre);
  if (nombre === null) return codigo;
  if (codigo === null || codigoDe(nombre) === codigo) return nombre;
  return `${codigo} - ${nombre}`;
}

/** Tipo del contenedor según Contenedores ("GU", "CI"), o null. */
export const tipoDe = (p: PalletFila | null): string | null => (p ? txt(p.tipo) : null);

/** Estado del contenedor según Contenedores ("PA_CARGA_INICIAL_A"), o null. */
export const estadoDe = (p: PalletFila | null): string | null => (p ? txt(p.estadoValor) : null);

/** Unidades del contenedor según Contenedores (null si no es número). */
export const unidadesDe = (p: PalletFila | null): number | null => (typeof p?.unidades === "number" ? p.unidades : null);

/** Formulario de `despacho/imprimir_pre_remito_pdf` (botón "Descargar PDF"): 1 impresión, sin impresora. */
export function formRemitos(palletIds: readonly number[]): URLSearchParams {
  const f = new URLSearchParams([["cantidad", "1"]]);
  for (const id of palletIds) f.append("pallets", String(id));
  f.append("impresora_id", "");
  return f;
}

/* ---------------- Respuestas del WMS ---------------- */

const ResultadoWmsSchema = z.looseObject({ resultado: z.unknown().optional(), mensajes: z.unknown().optional() });

/** `{resultado: "EXITO"|"ERROR", mensajes: [...]}` → null si salió bien; si no, el mensaje. */
export function errorDeResultado(datos: unknown): string | null {
  const r = ResultadoWmsSchema.safeParse(datos);
  if (!r.success) return "Respuesta inesperada del WMS.";
  if (r.data.resultado === "EXITO") return null;
  const mensajes = Array.isArray(r.data.mensajes) ? r.data.mensajes.map(String).filter(Boolean) : [];
  return mensajes.join(" · ") || `El WMS respondió ${String(r.data.resultado ?? "sin resultado")}.`;
}

/* ---------------- Clientes y lugares de entrega ---------------- */

const ClienteFilaSchema = z.looseObject({ clienteId: z.unknown().optional(), codigo: z.unknown().optional(), nombre: z.unknown().optional() });

export function clientesDe(datos: unknown): { clienteId: number; codigo: string; nombre: string }[] {
  const salida: { clienteId: number; codigo: string; nombre: string }[] = [];
  for (const c of listaDe(ClienteFilaSchema, datos)) {
    const id = entero(c.clienteId);
    const codigo = txt(c.codigo);
    if (id === null || id <= 0 || codigo === null) continue;
    salida.push({ clienteId: id, codigo, nombre: txt(c.nombre) ?? "" });
  }
  return salida;
}

/** Busca por cualquier parte del código o del nombre (palabras en cualquier orden); el código exacto va primero. */
export function filtrarClientes<T extends { codigo: string; nombre: string }>(clientes: readonly T[], q: string, max = 20): T[] {
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  const partes = norm(q).split(/\s+/).filter(Boolean);
  if (partes.length === 0) return [];
  const codigo = q.trim();
  const exacto = clientes.filter((c) => c.codigo === codigo);
  const resto = clientes.filter((c) => c.codigo !== codigo && partes.every((p) => `${c.codigo} ${norm(c.nombre)}`.includes(p)));
  return [...exacto, ...resto].slice(0, max);
}

const SucursalFilaSchema = z.looseObject({ sucursalId: z.unknown().optional(), descripcion: z.unknown().optional(), nombre: z.unknown().optional() });

/**
 * Lugar de entrega del cliente destino: si tiene uno, ese; si tiene varios, el "LUGAR DE ENTREGA 1 DE <código>".
 * Si no se puede decidir → error con el motivo.
 */
export function elegirSucursal(datos: unknown, codigo: string): { sucursalId: number; descripcion: string } | { error: string } {
  const lista = listaDe(SucursalFilaSchema, datos)
    .map((s) => ({ sucursalId: entero(s.sucursalId), descripcion: txt(s.descripcion) ?? txt(s.nombre) ?? "" }))
    .filter((s): s is { sucursalId: number; descripcion: string } => s.sucursalId !== null);
  if (lista.length === 0) return { error: `El cliente ${codigo} no tiene lugar de entrega en el WMS.` };
  if (lista.length === 1) return lista[0];
  const principal = lista.filter((s) => s.descripcion.toUpperCase() === `LUGAR DE ENTREGA 1 DE ${codigo}`);
  if (principal.length === 1) return principal[0];
  return { error: `El cliente ${codigo} tiene ${lista.length} lugares de entrega en el WMS; no se puede elegir uno solo.` };
}

/** ¿Los bytes son un PDF ("%PDF")? */
export const esPdf = (bytes: Uint8Array) =>
  bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;

/** Máximo de contenedores por plan (lo controla también la RPC). */
const MAX_PLAN = 100;

/**
 * Despacho: arma los planes a crear con los contenedores incluibles.
 * `porLocal` → un plan por local (código de cliente); si no, uno con todo. Más de 100 se parte en varios ("(1/3)").
 */
export function armarPlanesDespacho(
  nombre: string,
  incluidos: readonly ContenedorValidado[],
  porLocal: boolean,
): { nombre: string; contenedores: ContenedorValidado[]; local: { codigo: string; nombre: string } | null }[] {
  const grupos = new Map<string, ContenedorValidado[]>();
  for (const c of incluidos) {
    const clave = porLocal ? (codigoDe(c.clienteActual) ?? "?") : "";
    const lista = grupos.get(clave) ?? [];
    lista.push(c);
    grupos.set(clave, lista);
  }
  const salida: ReturnType<typeof armarPlanesDespacho> = [];
  for (const [clave, lista] of [...grupos].sort(([a], [b]) => a.localeCompare(b, "es", { numeric: true }))) {
    const local = porLocal && clave !== "?" ? { codigo: clave, nombre: lista[0]?.clienteActual ?? clave } : null;
    const base = local ? `${nombre} · ${local.nombre}` : nombre;
    const partes = Math.ceil(lista.length / MAX_PLAN);
    for (let i = 0; i < partes; i++) {
      salida.push({
        nombre: (partes > 1 ? `${base} (${i + 1}/${partes})` : base).slice(0, 120),
        contenedores: lista.slice(i * MAX_PLAN, (i + 1) * MAX_PLAN),
        local,
      });
    }
  }
  return salida;
}
