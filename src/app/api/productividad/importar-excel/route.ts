import { connection } from "next/server";

import { conPermiso } from "@/lib/auth/sesion";
import { responderEjecucion } from "@/lib/ingesta/rutas";
import { diasDelRango } from "@/lib/produccion/calcular";
import { DIAS_EXCEL_MAX, expandirExcel } from "@/lib/productividad/excel";
import { ejecutarImportacionExcel } from "@/lib/productividad/ingesta";
import { datosInvalidos, leerCuerpo } from "@/lib/productividad/rutas";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { ImportarExcelBodySchema } from "@/schemas/productividad/productividad";

/** Hasta 150.000 filas en lotes de FILAS_POR_LOTE: puede tardar varios minutos. */
export const maxDuration = 300;

/**
 * POST /api/productividad/importar-excel — body `ImportarExcelBody` (compacto, ~1–2 MB).
 * Permiso `productividad.actualizar`. Reemplaza marca + fecha + artículo presentes en el archivo.
 * Responde `Ejecucion` (200) o `IngestaError`; body inválido, índices fuera de rango, días no
 * cerrados o más de DIAS_EXCEL_MAX días → 400 DATOS_INVALIDOS.
 */
export const POST = conPermiso("productividad.actualizar", async (req, { supabase }) => {
  await connection();

  const leido = await leerCuerpo(req, ImportarExcelBodySchema);
  if (!leido.ok) return leido.respuesta;
  const body = leido.datos;

  // Validación previa (índices, rango) para responder 400 antes de abrir una ejecución.
  const expandido = expandirExcel(body);
  if (!expandido.ok) return datosInvalidos(expandido.mensaje);
  if (expandido.hasta >= hoyArgentina()) {
    return datosInvalidos("El archivo trae días no cerrados: solo se importan días hasta ayer.");
  }
  if (diasDelRango(expandido.desde, expandido.hasta) > DIAS_EXCEL_MAX) {
    return datosInvalidos(`El archivo abarca más de ${DIAS_EXCEL_MAX} días; partilo en varios.`);
  }

  return responderEjecucion("productividad", () => ejecutarImportacionExcel(supabase, body));
});
