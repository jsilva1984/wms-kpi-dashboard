// QR en modo byte, corrección M, versiones 1 a 4 (hasta 62 caracteres). Alcanza para códigos de etiqueta.

/** Por versión: datos y corrección por bloque, y cantidad de bloques. */
const VERSIONES = [
  { datos: 16, correccion: 10, bloques: 1 },
  { datos: 28, correccion: 16, bloques: 1 },
  { datos: 44, correccion: 26, bloques: 1 },
  { datos: 32, correccion: 18, bloques: 2 },
] as const;
/** Modo (4 bits) y largo (8 bits). */
const CABECERA_BITS = 12;

/** Caracteres que entran en la versión más grande. */
export const MAX_CARACTERES_QR = 62;

const EXP = new Array<number>(512).fill(0);
const LOG = new Array<number>(256).fill(0);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = x << 1 >= 256 ? (x << 1) ^ 0x11d : x << 1;
}
const por = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function correccion(datos: readonly number[], grado: number): number[] {
  let generador = [1];
  for (let i = 0; i < grado; i++) {
    const sig = [...generador, 0];
    generador.forEach((c, j) => (sig[j + 1] ^= por(c, EXP[i])));
    generador = sig;
  }
  const resto = [...datos, ...new Array<number>(grado).fill(0)];
  for (let i = 0; i < datos.length; i++) {
    const f = resto[i];
    if (f) generador.forEach((c, j) => (resto[i + j] ^= por(c, f)));
  }
  return resto.slice(datos.length);
}

/** Versión más chica en la que entra, o null. */
function versionPara(largo: number): number | null {
  const i = VERSIONES.findIndex((v) => largo * 8 + CABECERA_BITS <= v.datos * v.bloques * 8);
  return i < 0 ? null : i + 1;
}

/** Matriz del QR: true = negro. Sin zona muda. */
export function matrizQr(texto: string): boolean[][] {
  if (!/^[\x20-\x7e]+$/.test(texto)) throw new Error("QR: solo caracteres ASCII imprimibles.");
  const version = versionPara(texto.length);
  if (!version) throw new Error(`QR: hasta ${MAX_CARACTERES_QR} caracteres.`);
  const { datos: porBloque, correccion: grado, bloques } = VERSIONES[version - 1];

  const total = porBloque * bloques;
  let bits = "0100" + texto.length.toString(2).padStart(8, "0");
  for (const c of texto) bits += c.charCodeAt(0).toString(2).padStart(8, "0");
  bits += "0".repeat(Math.min(4, total * 8 - bits.length));
  bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, "0");
  const palabras = (bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2));
  for (let i = 0; palabras.length < total; i++) palabras.push(i % 2 ? 0x11 : 0xec);

  const partes = Array.from({ length: bloques }, (_, i) => palabras.slice(i * porBloque, (i + 1) * porBloque));
  const controles = partes.map((p) => correccion(p, grado));
  const intercalar = (ls: number[][]) => ls[0].flatMap((_, i) => ls.map((l) => l[i]));
  const flujo = [...intercalar(partes), ...intercalar(controles)].map((p) => p.toString(2).padStart(8, "0")).join("");

  const n = 17 + 4 * version;
  const m: (boolean | null)[][] = Array.from({ length: n }, () => new Array<boolean | null>(n).fill(null));
  const buscador = (f0: number, c0: number) => {
    for (let f = -1; f <= 7; f++)
      for (let c = -1; c <= 7; c++) {
        if (!m[f0 + f] || c0 + c < 0 || c0 + c >= n) continue;
        const anillo = Math.max(Math.abs(f - 3), Math.abs(c - 3));
        m[f0 + f][c0 + c] = anillo <= 1 || anillo === 3;
      }
  };
  buscador(0, 0);
  buscador(0, n - 7);
  buscador(n - 7, 0);
  if (version > 1) {
    for (let f = -2; f <= 2; f++)
      for (let c = -2; c <= 2; c++) m[n - 7 + f][n - 7 + c] = Math.max(Math.abs(f), Math.abs(c)) !== 1;
  }
  for (let i = 8; i < n - 8; i++) m[6][i] = m[i][6] = i % 2 === 0;

  // Formato: corrección M con máscara 0 (15 bits ya protegidos).
  const formato = 0b101010000010010;
  const bit = (i: number) => ((formato >> i) & 1) === 1;
  for (let i = 0; i < 15; i++) {
    m[i < 6 ? i : i < 8 ? i + 1 : n - 15 + i][8] = bit(i);
    m[8][i < 8 ? n - 1 - i : i < 9 ? 7 : 14 - i] = bit(i);
  }
  m[n - 8][8] = true;

  let k = 0;
  for (let c = n - 1, sube = true; c > 0; c -= 2, sube = !sube) {
    if (c === 6) c--;
    for (let i = 0; i < n; i++) {
      const f = sube ? n - 1 - i : i;
      for (const cc of [c, c - 1]) {
        if (m[f][cc] !== null) continue;
        m[f][cc] = (flujo[k++] === "1") !== ((f + cc) % 2 === 0);
      }
    }
  }
  return m.map((fila) => fila.map((v) => v === true));
}
