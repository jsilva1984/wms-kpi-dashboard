import { FilaImportSchema, type FilaImport } from "@/schemas/seguimiento/seguimiento";

/**
 * Excel "PEDIDO CD …" → filas de importación (puro; lo usa el navegador sobre `leerLibroXlsx`).
 * En cada hoja se busca la fila de encabezado con "contenedor" y "ENVIAR A"; la columna A es el origen.
 * Hojas sin esas columnas se ignoran (se informan en `hojasIgnoradas`).
 */

const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function entero(v: string | undefined): number {
  const n = Number(String(v ?? "").trim().replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

export function filasDesdeLibro(hojas: readonly { nombre: string; filas: readonly (readonly string[])[] }[]): {
  filas: FilaImport[];
  porHoja: Record<string, number>;
  hojasIgnoradas: string[];
  duplicados: string[];
} {
  const filas: FilaImport[] = [];
  const porHoja: Record<string, number> = {};
  const hojasIgnoradas: string[] = [];
  const vistos = new Set<string>();
  const duplicados: string[] = [];
  for (const hoja of hojas) {
    const iEnc = hoja.filas.findIndex((f) => {
      const n = f.map((c) => norm(String(c ?? "")));
      return n.includes("contenedor") && n.includes("enviar a");
    });
    if (iEnc === -1) {
      hojasIgnoradas.push(hoja.nombre);
      continue;
    }
    const enc = hoja.filas[iEnc].map((c) => norm(String(c ?? "")));
    const iCont = enc.indexOf("contenedor");
    const iDest = enc.indexOf("enviar a");
    const iTot = enc.findIndex((h) => h === "total" || h === "unidades");
    const iObs = enc.findIndex((h) => h.startsWith("observacion"));
    let n = 0;
    for (const f of hoja.filas.slice(iEnc + 1)) {
      const contenedor = String(f[iCont] ?? "").trim().toUpperCase();
      const enviarA = String(f[iDest] ?? "").trim().replace(/\s+/g, " ");
      if (!contenedor || !enviarA) continue;
      if (vistos.has(contenedor)) {
        duplicados.push(contenedor);
        continue;
      }
      vistos.add(contenedor);
      const origen = String(f[0] ?? "").trim() || null;
      const obs = iObs === -1 ? "" : String(f[iObs] ?? "").trim();
      filas.push(
        FilaImportSchema.parse({
          hoja: hoja.nombre.trim(),
          origen: iCont === 0 ? null : origen,
          contenedor,
          enviarA: enviarA.toUpperCase(),
          unidades: iTot === -1 ? 0 : entero(f[iTot]),
          observacion: obs || null,
        }),
      );
      n++;
    }
    porHoja[hoja.nombre.trim()] = n;
  }
  return { filas, porHoja, hojasIgnoradas, duplicados };
}
