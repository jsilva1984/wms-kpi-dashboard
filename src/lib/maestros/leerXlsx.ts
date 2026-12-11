/**
 * Lector mínimo de .xlsx (primera hoja) sin dependencias: un .xlsx es un ZIP con XML.
 *
 * - Lee el directorio central del ZIP y extrae las entradas "stored" (sin compresión, como
 *   la bajada directa del WMS) o "deflate" (Excel/LibreOffice), estas últimas con
 *   `DecompressionStream("deflate-raw")` (navegador y Node ≥ 18).
 * - Soporta celdas de texto compartido (t="s"), texto inline (t="inlineStr"), fórmula de
 *   texto (t="str"), booleanos y números (se devuelven como el texto crudo de <v>).
 * - Devuelve el contenido como TSV (tabs, con comillas cuando hace falta) para reusar
 *   `parsearTabla`, que ya normaliza encabezados, alias y validaciones.
 *
 * Se descartó la librería `xlsx` de npm (versión sin mantenimiento con vulnerabilidades
 * conocidas); este lector solo necesita la primera hoja con texto y números.
 */

const FIRMA_EOCD = 0x06054b50;
const FIRMA_CENTRAL = 0x02014b50;
const FIRMA_LOCAL = 0x04034b50;

type EntradaZip = { nombre: string; metodo: number; tamanoComprimido: number; offsetLocal: number };

export class XlsxError extends Error {}

function leerDirectorio(datos: DataView, bytes: Uint8Array): EntradaZip[] {
  // End Of Central Directory: últimos 22 bytes + comentario opcional (≤ 65.535).
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (datos.getUint32(i, true) === FIRMA_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new XlsxError("El archivo no es un Excel .xlsx válido.");

  const total = datos.getUint16(eocd + 10, true);
  let p = datos.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  const entradas: EntradaZip[] = [];
  for (let n = 0; n < total; n++) {
    if (datos.getUint32(p, true) !== FIRMA_CENTRAL) throw new XlsxError("El Excel está dañado (directorio ZIP).");
    const metodo = datos.getUint16(p + 10, true);
    const tamanoComprimido = datos.getUint32(p + 20, true);
    const largoNombre = datos.getUint16(p + 28, true);
    const largoExtra = datos.getUint16(p + 30, true);
    const largoComentario = datos.getUint16(p + 32, true);
    const offsetLocal = datos.getUint32(p + 42, true);
    const nombre = decoder.decode(bytes.subarray(p + 46, p + 46 + largoNombre));
    entradas.push({ nombre, metodo, tamanoComprimido, offsetLocal });
    p += 46 + largoNombre + largoExtra + largoComentario;
  }
  return entradas;
}

async function extraer(datos: DataView, bytes: Uint8Array, e: EntradaZip): Promise<string> {
  const p = e.offsetLocal;
  if (datos.getUint32(p, true) !== FIRMA_LOCAL) throw new XlsxError("El Excel está dañado (entrada ZIP).");
  const inicio = p + 30 + datos.getUint16(p + 26, true) + datos.getUint16(p + 28, true);
  const crudo = bytes.subarray(inicio, inicio + e.tamanoComprimido);
  if (e.metodo === 0) return new TextDecoder().decode(crudo);
  if (e.metodo !== 8) throw new XlsxError(`Compresión no soportada en ${e.nombre}.`);
  const stream = new Blob([crudo.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).text();
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function desescaparXml(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, ent: string) => {
    if (ent.startsWith("#x")) return String.fromCodePoint(parseInt(ent.slice(2), 16));
    if (ent.startsWith("#")) return String.fromCodePoint(parseInt(ent.slice(1), 10));
    return ENTIDADES[ent] ?? "";
  });
}

/** Concatena los <t> de un fragmento (texto con formato = varias corridas <r><t>). */
function textoDe(fragmento: string): string {
  let out = "";
  for (const m of fragmento.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)) out += m[1] ?? "";
  return desescaparXml(out);
}

function columnaAIndice(ref: string): number {
  const letras = /^[A-Z]+/.exec(ref)?.[0] ?? "A";
  let n = 0;
  for (const ch of letras) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Celdas de la hoja como matriz de strings (filas en orden, columnas por referencia A, B…). */
export function leerHoja(xmlHoja: string, compartidos: readonly string[]): string[][] {
  const filas: string[][] = [];
  for (const mFila of xmlHoja.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const fila: string[] = [];
    const cuerpo = mFila[1] ?? "";
    for (const mCelda of cuerpo.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = mCelda[1] ?? "";
      const contenido = mCelda[2] ?? "";
      const ref = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1];
      const tipo = /\bt="(\w+)"/.exec(attrs)?.[1] ?? "n";
      const v = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(contenido)?.[1];
      let valor: string;
      if (tipo === "s") valor = compartidos[Number(v)] ?? "";
      else if (tipo === "inlineStr") valor = textoDe(/<is>([\s\S]*?)<\/is>/.exec(contenido)?.[1] ?? "");
      else if (tipo === "b") valor = v === "1" ? "TRUE" : "FALSE";
      else valor = v !== undefined ? desescaparXml(v) : "";
      const idx = ref ? columnaAIndice(ref) : fila.length;
      while (fila.length < idx) fila.push("");
      fila[idx] = valor;
    }
    filas.push(fila);
  }
  return filas;
}

/** Celda TSV: con comillas si tiene tab, salto de línea o comillas. */
function celdaTsv(v: string): string {
  return /[\t\r\n"]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** ZIP abierto: directorio + extracción de entradas por nombre. */
type LibroZip = {
  entradas: EntradaZip[];
  porNombre: Map<string, EntradaZip>;
  leer: (e: EntradaZip) => Promise<string>;
};

function abrirZip(buffer: ArrayBuffer): LibroZip {
  const bytes = new Uint8Array(buffer);
  const datos = new DataView(buffer);
  const entradas = leerDirectorio(datos, bytes);
  return {
    entradas,
    porNombre: new Map(entradas.map((e) => [e.nombre, e])),
    leer: (e) => extraer(datos, bytes, e),
  };
}

async function leerCompartidos(zip: LibroZip): Promise<string[]> {
  const ss = zip.porNombre.get("xl/sharedStrings.xml");
  if (!ss) return [];
  return [...(await zip.leer(ss)).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textoDe(m[1] ?? ""));
}

/** Valor de un atributo XML (cualquier orden; acepta comillas simples o dobles). */
function atributo(attrs: string, nombre: string): string | undefined {
  const re = new RegExp(`(?:^|\\s)${nombre.replace(":", "\\:")}=(?:"([^"]*)"|'([^']*)')`);
  const m = re.exec(attrs);
  return m ? (m[1] ?? m[2]) : undefined;
}

/** Target de una relación → ruta dentro del ZIP (relativa a xl/ salvo que empiece con "/"). */
function rutaDeTarget(target: string): string {
  return target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
}

/** Hojas del libro en orden (nombre + ruta) según xl/workbook.xml + rels. Vacío si no se pueden leer. */
async function hojasDelLibro(zip: LibroZip): Promise<{ nombre: string; ruta: string }[]> {
  const wb = zip.porNombre.get("xl/workbook.xml");
  const rels = zip.porNombre.get("xl/_rels/workbook.xml.rels");
  if (!wb || !rels) return [];
  const relsXml = await zip.leer(rels);
  const targets = new Map<string, string>();
  for (const m of relsXml.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const attrs = m[1] ?? "";
    const id = atributo(attrs, "Id");
    const target = atributo(attrs, "Target");
    if (id && target) targets.set(id, target);
  }
  const hojas: { nombre: string; ruta: string }[] = [];
  for (const m of (await zip.leer(wb)).matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const attrs = m[1] ?? "";
    const rid = atributo(attrs, "r:id");
    const target = rid ? targets.get(rid) : undefined;
    if (!target) continue;
    hojas.push({ nombre: desescaparXml(atributo(attrs, "name") ?? ""), ruta: rutaDeTarget(target) });
  }
  return hojas;
}

/** Lee la primera hoja de un .xlsx y la devuelve como TSV (primera fila = encabezados). */
export async function xlsxATexto(buffer: ArrayBuffer): Promise<string> {
  const zip = abrirZip(buffer);

  // Primera hoja según workbook.xml + rels; si falla, la primera worksheet que aparezca.
  const rutaHoja = (await hojasDelLibro(zip))[0]?.ruta;
  const hoja =
    (rutaHoja && zip.porNombre.get(rutaHoja)) ||
    zip.entradas.find((e) => /^xl\/worksheets\/[^/]+\.xml$/.test(e.nombre));
  if (!hoja) throw new XlsxError("El Excel no tiene hojas.");

  const filas = leerHoja(await zip.leer(hoja), await leerCompartidos(zip));
  return filas.map((f) => f.map(celdaTsv).join("\t")).join("\n");
}

/**
 * Lee TODAS las hojas de un .xlsx, en el orden del libro, con su nombre.
 * Si falta workbook.xml / rels, devuelve las worksheets del ZIP con el nombre del archivo
 * ("sheet1", "sheet2"…).
 */
export async function leerLibroXlsx(buffer: ArrayBuffer): Promise<{ nombre: string; filas: string[][] }[]> {
  const zip = abrirZip(buffer);
  let hojas = (await hojasDelLibro(zip)).filter((h) => zip.porNombre.has(h.ruta));
  if (hojas.length === 0) {
    hojas = zip.entradas
      .filter((e) => /^xl\/worksheets\/[^/]+\.xml$/.test(e.nombre))
      .map((e) => ({ nombre: e.nombre.replace(/^xl\/worksheets\//, "").replace(/\.xml$/, ""), ruta: e.nombre }));
  }
  if (hojas.length === 0) throw new XlsxError("El Excel no tiene hojas.");

  const compartidos = await leerCompartidos(zip);
  const out: { nombre: string; filas: string[][] }[] = [];
  for (const h of hojas) {
    const entrada = zip.porNombre.get(h.ruta);
    if (!entrada) continue;
    out.push({ nombre: h.nombre, filas: leerHoja(await zip.leer(entrada), compartidos) });
  }
  return out;
}

/** ¿El archivo parece un .xlsx? (por extensión o tipo MIME). */
export function esXlsx(archivo: { name: string; type?: string }): boolean {
  return (
    /\.xlsx$/i.test(archivo.name) ||
    archivo.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
}
