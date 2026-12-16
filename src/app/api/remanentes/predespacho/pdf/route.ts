import { connection } from "next/server";
import { z } from "zod";

import { conSesion } from "@/lib/auth/sesion";
import { puedeVerPre, responder, responderErrorPre } from "@/lib/predespacho/rutas";
import { leerPdf } from "@/lib/predespacho/servidor";

/** GET ?plan=<uuid> → PDF de remitos que devolvió el WMS al ejecutar el plan. */
export const GET = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  if (!puedeVerPre(sesion)) return responder("SIN_PERMISO", "No tenés permiso para ver el Predespacho de Remanentes.", 403);
  const id = z.uuid().safeParse(req.nextUrl.searchParams.get("plan"));
  if (!id.success) return responder("DATOS_INVALIDOS", "Plan inválido.", 400);
  try {
    const pdf = await leerPdf(supabase, id.data);
    if (!pdf) return responder("NO_ENCONTRADO", "Ese plan no tiene PDF de remitos.", 404);
    const archivo = `Remitos ${pdf.nombre}`.replace(/[^\w .-]+/g, "_").slice(0, 100) + ".pdf";
    return new Response(new Uint8Array(pdf.bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${archivo}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return responderErrorPre("GET pdf", err);
  }
});
