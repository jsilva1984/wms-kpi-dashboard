import { nombreUsuarioWms } from "@/lib/productividad/nombre";
import type { FilaProductividadCd, ImportarExcelBody } from "@/schemas/productividad/productividad";

/**
 * Expansión del Excel histórico (formato compacto: diccionarios + tuplas
 * [iNombre, fecha, iMarca, iProceso, articulo, unidades]) a filas de carga. Puro.
 */

/** Tope de días que acepta `ingesta_iniciar_productividad` con origen 'excel'. */
export const DIAS_EXCEL_MAX = 400;

export type ExcelExpandido =
  | { ok: true; filas: FilaProductividadCd[]; desde: string; hasta: string }
  | { ok: false; mensaje: string };

const limpiar = (v: string): string => v.replace(/\s+/g, " ").trim().toUpperCase();

/**
 * Expande las tuplas a filas y agrega por (fecha, usuario, marca, proceso, artículo) sumando
 * unidades (conserva el orden de primera aparición). Usuario con `nombreUsuarioWms`; marca y
 * proceso en mayúsculas, sin espacios de más. Índice fuera de rango o marca / proceso vacíos
 * → `{ ok: false }` con la fila (1-based) del body. Rango = fecha mínima .. máxima.
 */
export function expandirExcel(body: ImportarExcelBody): ExcelExpandido {
  const usuarios = body.nombres.map((n) => nombreUsuarioWms(n, ""));
  const marcas = body.marcas.map(limpiar);
  const procesos = body.procesos.map(limpiar);

  const porClave = new Map<string, FilaProductividadCd>();
  let desde: string | null = null;
  let hasta: string | null = null;

  for (let i = 0; i < body.filas.length; i++) {
    const tupla = body.filas[i];
    if (tupla === undefined) continue;
    const [iNombre, fecha, iMarca, iProceso, articulo, unidades] = tupla;
    const usuario = usuarios[iNombre];
    const marca = marcas[iMarca];
    const proceso = procesos[iProceso];
    const fila = i + 1;

    if (usuario === undefined) {
      return { ok: false, mensaje: `Fila ${fila}: el índice de usuario ${iNombre} no existe en "nombres".` };
    }
    if (marca === undefined) {
      return { ok: false, mensaje: `Fila ${fila}: el índice de marca ${iMarca} no existe en "marcas".` };
    }
    if (proceso === undefined) {
      return { ok: false, mensaje: `Fila ${fila}: el índice de proceso ${iProceso} no existe en "procesos".` };
    }
    if (marca === "") return { ok: false, mensaje: `Fila ${fila}: la marca está vacía.` };
    if (proceso === "") return { ok: false, mensaje: `Fila ${fila}: el tipo de proceso está vacío.` };

    if (desde === null || fecha < desde) desde = fecha;
    if (hasta === null || fecha > hasta) hasta = fecha;

    const k = `${fecha}\u0000${usuario}\u0000${marca}\u0000${proceso}\u0000${articulo}`;
    const previa = porClave.get(k);
    if (previa) previa.unidades += unidades;
    else {
      porClave.set(k, {
        fecha,
        usuario,
        marca_wms: marca,
        tipo_proceso: proceso,
        articulo,
        unidades,
      });
    }
  }

  if (desde === null || hasta === null) {
    return { ok: false, mensaje: "El archivo no trae filas." };
  }
  return { ok: true, filas: [...porClave.values()], desde, hasta };
}
