import { connection, type NextRequest } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import {
  guardarResultado,
  idLoteDe,
  leerCuerpo,
  puedeImprimirEtiquetas,
  responderErrorEtiquetas,
  responderExcepcion,
  responderValidado,
  sinPermisoEtiquetas,
} from "@/lib/expedicion/etiquetasServidor";
import { LoteResponseSchema, ResultadoLoteBodySchema } from "@/schemas/expedicion/etiquetas";

/**
 * POST /api/expedicion/etiquetas/[id]/resultado — body `ResultadoLoteBody`. Guarda cómo salió la impresión
 * (o reimpresión) vía RPC `expedicion_resultado_etiquetas` y responde `{ lote }` actualizado.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = idLoteDe((await params).id);
  return conSesion(async (r, { sesion, supabase }) => {
    await connection();
    if (!puedeImprimirEtiquetas(sesion)) return sinPermisoEtiquetas();
    if (id === null) return responderErrorEtiquetas("INVALIDO", "Lote inválido.");
    const cuerpo = await leerCuerpo(r, ResultadoLoteBodySchema);
    if (!cuerpo.ok) return cuerpo.respuesta;
    try {
      const lote = await guardarResultado(supabase, id, cuerpo.valor);
      return responderValidado("POST resultado", LoteResponseSchema, { lote });
    } catch (err) {
      return responderExcepcion("POST resultado", err);
    }
  })(req);
}
