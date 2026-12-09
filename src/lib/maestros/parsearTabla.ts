/**
 * Parser de tablas pegadas desde Excel (tabs) o archivos CSV (`;` o `,`).
 * Puro y sin dependencias: se usa en el navegador antes de mandar las filas a la API.
 */

export interface TablaParseada {
  /** Encabezados normalizados (`"Código Tienda"` → `codigo_tienda`). */
  encabezados: string[];
  /** Una entrada por fila de datos, indexada por encabezado normalizado. */
  filas: Record<string, string>[];
}

type Separador = "\t" | ";" | ",";

/** Minúsculas, sin acentos, corridas no alfanuméricas → "_", sin "_" en los extremos. */
export function normalizarEncabezado(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Cuenta apariciones de `sep` fuera de comillas dobles. */
function contarFueraDeComillas(linea: string, sep: string): number {
  let n = 0;
  let enComillas = false;
  for (const c of linea) {
    if (c === '"') enComillas = !enComillas;
    else if (c === sep && !enComillas) n++;
  }
  return n;
}

function detectarSeparador(primeraLinea: string): Separador {
  if (primeraLinea.includes("\t")) return "\t";
  const pc = contarFueraDeComillas(primeraLinea, ";");
  const coma = contarFueraDeComillas(primeraLinea, ",");
  return pc > coma ? ";" : ",";
}

/** Separa el texto en registros (array de campos crudos), respetando comillas. */
function tokenizar(texto: string, sep: Separador): string[][] {
  const registros: string[][] = [];
  let registro: string[] = [];
  let campo = "";
  let enComillas = false;
  let i = 0;

  while (i < texto.length) {
    const c = texto[i];
    if (enComillas) {
      if (c === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i += 2;
          continue;
        }
        enComillas = false;
        i++;
        continue;
      }
      campo += c;
      i++;
      continue;
    }

    if (c === '"' && campo.trim() === "") {
      // Comilla de apertura (se tolera espacio previo).
      campo = "";
      enComillas = true;
      i++;
    } else if (c === sep) {
      registro.push(campo);
      campo = "";
      i++;
    } else if (c === "\r" || c === "\n") {
      registro.push(campo);
      registros.push(registro);
      registro = [];
      campo = "";
      i += c === "\r" && texto[i + 1] === "\n" ? 2 : 1;
    } else {
      campo += c;
      i++;
    }
  }
  if (campo !== "" || registro.length > 0) {
    registro.push(campo);
    registros.push(registro);
  }
  return registros;
}

export function parsearTabla(texto: string): TablaParseada {
  const limpio = texto.replace(/^﻿/, "");
  const primeraLinea = limpio.split(/\r?\n/).find((l) => l.trim() !== "") ?? "";
  if (primeraLinea === "") return { encabezados: [], filas: [] };

  const sep = detectarSeparador(primeraLinea);
  const registros = tokenizar(limpio, sep).filter((r) => r.some((v) => v.trim() !== ""));
  const [cabecera, ...datos] = registros;
  if (!cabecera) return { encabezados: [], filas: [] };

  const encabezados = cabecera.map(normalizarEncabezado);
  const filas = datos.map((r) => {
    const fila: Record<string, string> = {};
    encabezados.forEach((h, idx) => {
      if (h === "" || h in fila) return; // columnas sin nombre o duplicadas: gana la primera
      fila[h] = (r[idx] ?? "").trim();
    });
    return fila;
  });

  return { encabezados, filas };
}

/**
 * Lleva una fila a las claves canónicas: para cada clave toma el primer alias presente
 * con valor no vacío (o "" si ninguno tiene valor). Las columnas que no están en `alias`
 * se descartan.
 */
export function mapearAlias<K extends string>(
  fila: Record<string, string>,
  alias: Record<K, readonly string[]>
): Record<K, string> {
  const salida = {} as Record<K, string>;
  for (const clave of Object.keys(alias) as K[]) {
    let valor = "";
    for (const a of alias[clave]) {
      const v = fila[a];
      if (v !== undefined && v !== "") {
        valor = v;
        break;
      }
    }
    salida[clave] = valor;
  }
  return salida;
}

/** ¿Algún alias de `clave` aparece entre los encabezados? */
export function tieneColumna(encabezados: readonly string[], aliasDeClave: readonly string[]): boolean {
  return aliasDeClave.some((a) => encabezados.includes(a));
}

export const ALIAS_CLIENTES = {
  codigo: ["codigo", "codigo_tienda", "cod_tienda", "tienda"],
  nombre: ["nombre", "nombre_cliente", "cliente", "razon_social"],
  canal: ["canal"],
  cp: ["cp", "codigo_postal"],
  tipo_doc: ["tipo_doc"],
  num_doc: ["num_doc", "nro_doc", "documento", "cuit"],
  provincia: ["provincia"],
  localidad: ["localidad"],
  barrio: ["barrio"],
  calle: ["calle"],
  num: ["num", "numero", "nro"],
  piso: ["piso"],
  depto: ["depto", "departamento"],
  mail: ["mail", "email", "correo"],
  tel: ["tel", "telefono"],
  tipo: ["tipo"],
  borrado: ["borrado"],
} as const satisfies Record<string, readonly string[]>;

export const ALIAS_GRUPOS = {
  grupo: ["grupo", "nombre_grupo", "grupo_clientes"],
  codigo_cliente: ["codigo_cliente", "codigo", "codigo_tienda", "tienda"],
} as const satisfies Record<string, readonly string[]>;
