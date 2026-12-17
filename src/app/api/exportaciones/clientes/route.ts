import type { SupabaseClient } from "@supabase/supabase-js";
import { connection, NextResponse } from "next/server";
import { z } from "zod";

import { puede } from "@/lib/auth/permisos";
import { conPermiso, conSesion } from "@/lib/auth/sesion";
import { responderError, responderValidadoEn } from "@/lib/datos/http";
import type { AuthError, Permiso, Sesion } from "@/schemas/auth/permisos";
import {
  ClientesExportacionRespuestaSchema,
  GuardarClienteBodySchema,
  GuardarClienteRespuestaSchema,
  PAISES_EXPORTACION,
  type ClienteExportacion,
  type PaisExportacion,
} from "@/schemas/exportaciones/exportaciones";

/**
 * /api/exportaciones/clientes — cliente (destinatario / importador) de cada país.
 *  - GET: cualquiera de exportaciones.pl / .rotulos / .clientes. Siempre una entrada por país.
 *  - PUT: exportaciones.clientes; escribe solo vía RPC `exportaciones_guardar_cliente`.
 */

const SIN_CACHE = { "Cache-Control": "no-store" } as const;
const MENSAJE_INTERNO = "Ocurrió un error inesperado. Intentá de nuevo.";

const PERMISOS_LECTURA: readonly Permiso[] = ["exportaciones.pl", "exportaciones.rotulos", "exportaciones.clientes"];
const PERMISO_EDICION: Permiso = "exportaciones.clientes";

/** Códigos de Postgres que levanta la RPC. */
const PG_SIN_PRIVILEGIO = "42501";
const PG_DATOS_INVALIDOS = "22023";

const COLUMNAS = "pais, codigo, razon_social, id_fiscal, direccion, ciudad, pais_nombre, actualizado_en";

/** Fila cruda de `exportaciones_clientes` (snake_case). */
const FilaClienteSchema = z.object({
  pais: z.string(),
  codigo: z.string().nullable(),
  razon_social: z.string().nullable(),
  id_fiscal: z.string().nullable(),
  direccion: z.string().nullable(),
  ciudad: z.string().nullable(),
  pais_nombre: z.string().nullable(),
  actualizado_en: z.string().nullable(),
});
type FilaCliente = z.infer<typeof FilaClienteSchema>;

const isoONull = (v: string | null): string | null => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

function aCliente(pais: PaisExportacion, fila: FilaCliente | undefined): ClienteExportacion {
  return {
    pais,
    codigo: fila?.codigo ?? "",
    razonSocial: fila?.razon_social ?? "",
    idFiscal: fila?.id_fiscal ?? "",
    direccion: fila?.direccion ?? "",
    ciudad: fila?.ciudad ?? "",
    paisNombre: fila?.pais_nombre ?? "",
    actualizadoEn: isoONull(fila?.actualizado_en ?? null),
  };
}

function sinPermiso(permiso?: Permiso): Response {
  const cuerpo: AuthError = permiso ? { error: "SIN_PERMISO", permiso } : { error: "SIN_PERMISO" };
  return NextResponse.json<AuthError>(cuerpo, { status: 403, headers: SIN_CACHE });
}

const puedeLeer = (sesion: Sesion) => PERMISOS_LECTURA.some((p) => puede(sesion, p));

/** Lee la tabla (RLS) y arma una entrada por país, en el orden de PAISES_EXPORTACION. */
async function leerClientes(supabase: SupabaseClient): Promise<ClienteExportacion[]> {
  const { data, error } = await supabase.from("exportaciones_clientes").select(COLUMNAS);
  if (error) throw new Error(`exportaciones_clientes: ${error.message}${error.code ? ` (${error.code})` : ""}`);
  const filas = z.array(FilaClienteSchema).parse(data ?? []);
  const porPais = new Map(filas.map((f) => [f.pais, f]));
  return PAISES_EXPORTACION.map(({ pais }) => aCliente(pais, porPais.get(pais)));
}

/** GET /api/exportaciones/clientes → `ClientesExportacionRespuesta`. */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!puedeLeer(sesion)) return sinPermiso();
  try {
    const clientes = await leerClientes(supabase);
    return responderValidadoEn("exportaciones", "GET clientes", ClientesExportacionRespuestaSchema, { clientes });
  } catch (err) {
    console.error("[exportaciones] GET clientes:", err);
    return responderError("ERROR_INTERNO", MENSAJE_INTERNO, 500);
  }
});

/** Body JSON validado con GuardarClienteBodySchema; inválido → 400 con el primer mensaje de Zod. */
async function leerBody(req: Request): Promise<{ ok: true; datos: z.output<typeof GuardarClienteBodySchema> } | { ok: false; respuesta: Response }> {
  let json: unknown;
  try {
    json = (await req.json()) as unknown;
  } catch {
    return { ok: false, respuesta: responderError("DATOS_INVALIDOS", "El cuerpo no es JSON válido.", 400) };
  }
  const parsed = GuardarClienteBodySchema.safeParse(json);
  if (!parsed.success) {
    const mensaje = parsed.error.issues[0]?.message ?? "Los datos del cliente no son válidos.";
    return { ok: false, respuesta: responderError("DATOS_INVALIDOS", mensaje, 400) };
  }
  return { ok: true, datos: parsed.data };
}

/**
 * PUT /api/exportaciones/clientes — body `GuardarClienteBody`. Responde `{ cliente }` como quedó
 * guardado. La RPC vuelve a validar el permiso (42501 → 403) y los datos (22023 → 400).
 */
export const PUT = conPermiso(PERMISO_EDICION, async (req, { supabase }) => {
  await connection();
  const leido = await leerBody(req);
  if (!leido.ok) return leido.respuesta;
  const b = leido.datos;
  try {
    const { data, error } = await supabase.rpc("exportaciones_guardar_cliente", {
      p_pais: b.pais,
      p_codigo: b.codigo,
      p_razon_social: b.razonSocial,
      p_id_fiscal: b.idFiscal,
      p_direccion: b.direccion,
      p_ciudad: b.ciudad,
      p_pais_nombre: b.paisNombre,
    });
    if (error) {
      if (error.code === PG_SIN_PRIVILEGIO) return sinPermiso(PERMISO_EDICION);
      if (error.code === PG_DATOS_INVALIDOS) {
        return responderError("DATOS_INVALIDOS", error.details?.trim() || "Los datos del cliente no son válidos.", 400);
      }
      throw new Error(`exportaciones_guardar_cliente: ${error.message}${error.code ? ` (${error.code})` : ""}`);
    }
    // La función devuelve una fila (objeto); por las dudas se acepta también un array de una fila.
    const fila = FilaClienteSchema.parse(Array.isArray(data) ? data[0] : data);
    const pais = PAISES_EXPORTACION.find((p) => p.pais === fila.pais)?.pais ?? b.pais;
    return responderValidadoEn("exportaciones", "PUT clientes", GuardarClienteRespuestaSchema, { cliente: aCliente(pais, fila) });
  } catch (err) {
    console.error("[exportaciones] PUT clientes:", err);
    return responderError("ERROR_INTERNO", MENSAJE_INTERNO, 500);
  }
});
