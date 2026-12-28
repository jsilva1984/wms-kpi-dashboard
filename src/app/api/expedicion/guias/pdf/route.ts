import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { armarPdf, leerCuerpoGuias, puedeGuias, responderExcepcionGuias, sinPermisoGuias } from "@/lib/expedicion/guiasServidor";
import { PdfGuiasBodySchema } from "@/schemas/expedicion/guias";

export const maxDuration = 120;

const TROZO = 256 * 1024;

/** Vercel limita a 4,5 MB las respuestas no transmitidas: el PDF sale en trozos. */
function enTrozos(bytes: Uint8Array): ReadableStream<Uint8Array> {
  let pos = 0;
  return new ReadableStream<Uint8Array>({
    pull(control) {
      if (pos >= bytes.length) {
        control.close();
        return;
      }
      control.enqueue(bytes.slice(pos, pos + TROZO));
      pos += TROZO;
    },
  });
}

/** POST `PdfGuiasBody` → application/pdf con las guías y sus remitos, en el orden recibido. */
export const POST = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  const cuerpo = await leerCuerpoGuias(req, PdfGuiasBodySchema);
  if (!cuerpo.ok) return cuerpo.respuesta;
  const permiso = cuerpo.valor.reimpresion ? "expedicion.guias_impresas" : "expedicion.para_imprimir";
  if (!puedeGuias(sesion, permiso)) return sinPermisoGuias();
  try {
    const pdf = await armarPdf(supabase, cuerpo.valor);
    return new Response(enTrozos(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="guias.pdf"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return responderExcepcionGuias("POST guias/pdf", err);
  }
});
