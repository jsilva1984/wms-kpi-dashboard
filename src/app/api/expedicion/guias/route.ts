import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import {
  leerGuias,
  puedeGuias,
  responderErrorGuias,
  responderExcepcionGuias,
  responderGuias,
  sinPermisoGuias,
} from "@/lib/expedicion/guiasServidor";
import { GuiasResponseSchema, VistaGuiasSchema } from "@/schemas/expedicion/guias";

/** GET ?vista=imprimir|impresas → `GuiasResponse`. Cada vista exige su permiso (o admin). */
export const GET = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  const vista = VistaGuiasSchema.safeParse(req.nextUrl.searchParams.get("vista"));
  if (!vista.success) return responderErrorGuias("INVALIDO", "Vista inválida.");
  const permiso = vista.data === "imprimir" ? "expedicion.para_imprimir" : "expedicion.guias_impresas";
  if (!puedeGuias(sesion, permiso)) return sinPermisoGuias();
  try {
    const datos = await leerGuias(supabase, vista.data);
    const puedeMarcar = puedeGuias(sesion, "expedicion.marcar_impresas");
    return responderGuias("GET guias", GuiasResponseSchema, { ...datos, puedeMarcar });
  } catch (err) {
    return responderExcepcionGuias("GET guias", err);
  }
});
