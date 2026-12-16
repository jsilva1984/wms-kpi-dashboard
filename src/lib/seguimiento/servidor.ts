// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { estadoContenedor, normalizarLocal, resolverCliente, type DespachoWms, type PreWms } from "@/lib/seguimiento/estados";
import { ErrorSupabase, llamarRpc } from "@/lib/maestros/supabase";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { abrirSesionWms, type SesionWms } from "@/lib/wms/cliente";
import {
  EstadoSeguimientoSchema,
  type ContenedorSeguimiento,
  type LocalSeguimiento,
  type SeguimientoResponse,
} from "@/schemas/seguimiento/seguimiento";

/** Consultas al WMS a la vez (2 por contenedor, ~0,2–0,5 s cada una). */
const EN_PARALELO = 6;

/* ---------------- Maestro: local → cliente y grupos ---------------- */

const MaestroSchema = z.object({
  clientes: z.array(z.tuple([z.string(), z.string(), z.string().nullable()])),
  grupos: z.record(z.string(), z.array(z.string())),
  equivalencias: z.record(z.string(), z.string()),
});
type Maestro = z.infer<typeof MaestroSchema>;

export async function leerMaestro(supabase: SupabaseClient): Promise<Maestro> {
  return MaestroSchema.parse(await llamarRpc(supabase, "seguimiento_maestro", {}));
}

export function crearResolutor(m: Maestro) {
  const clientes = m.clientes.map(([codigo, nombre, canal]) => ({ codigo, nombre, canal }));
  const porCodigo = new Map(clientes.map((c) => [c.codigo, c]));
  const cache = new Map<string, string | null>();
  return {
    codigo(enviarA: string): string | null {
      const norm = normalizarLocal(enviarA);
      if (!cache.has(norm)) cache.set(norm, m.equivalencias[norm] ?? resolverCliente(enviarA, clientes));
      return cache.get(norm) ?? null;
    },
    cliente: (codigo: string | null) => (codigo ? (porCodigo.get(codigo) ?? null) : null),
    grupos: (codigo: string | null) => (codigo ? (m.grupos[codigo] ?? []) : []),
  };
}

/* ---------------- Vista ---------------- */

const ImportacionRow = z.object({
  id: z.string(),
  archivo: z.string(),
  hojas: z.record(z.string(), z.number()),
  contenedores: z.number(),
  importado_por_email: z.string().nullable(),
  importado_en: z.string(),
  estados_en: z.string().nullable(),
});
const ContRow = z.object({
  contenedor: z.string(),
  hoja: z.string(),
  origen: z.string().nullable(),
  enviar_a: z.string(),
  unidades: z.number(),
  observacion: z.string().nullable(),
  estado: EstadoSeguimientoSchema,
  pre_cliente: z.string().nullable(),
  guia: z.number().nullable(),
  guia_estado: z.string().nullable(),
  guia_fecha: z.string().nullable(),
  transporte: z.string().nullable(),
});

const iso = (s: string | null) => (s ? new Date(s).toISOString() : null);

export type PermisosVista = { puedeImportar: boolean; puedeEliminar: boolean };

const esSurtido = (hoja: string) => /SURTIDO/i.test(hoja);

export async function leerVista(
  supabase: SupabaseClient,
  importacion: string | null,
  permisos: PermisosVista,
): Promise<SeguimientoResponse> {
  const { data: imps, error } = await supabase
    .from("seguimiento_importaciones")
    .select("id, archivo, hojas, contenedores, importado_por_email, importado_en, estados_en")
    .order("importado_en", { ascending: false })
    .limit(100);
  if (error) throw new ErrorSupabase("leer seguimiento_importaciones", error);
  const importaciones = z.array(ImportacionRow).parse(imps ?? []).map((r) => ({
    id: r.id,
    archivo: r.archivo,
    importadoEn: new Date(r.importado_en).toISOString(),
    importadoPor: r.importado_por_email,
    hojas: r.hojas,
    contenedores: r.contenedores,
    estadosEn: iso(r.estados_en),
  }));
  const actual = (importacion ? importaciones.find((i) => i.id === importacion) : importaciones[0]) ?? null;
  if (!actual) return { importaciones, actual: null, locales: [], ...permisos };

  const [{ data: conts, error: e2 }, maestro] = await Promise.all([
    supabase
      .from("seguimiento_contenedores")
      .select("contenedor, hoja, origen, enviar_a, unidades, observacion, estado, pre_cliente, guia, guia_estado, guia_fecha, transporte")
      .eq("importacion_id", actual.id)
      .order("id")
      .limit(5000),
    leerMaestro(supabase),
  ]);
  if (e2) throw new ErrorSupabase("leer seguimiento_contenedores", e2);
  const r = crearResolutor(maestro);
  const locales = new Map<string, LocalSeguimiento>();
  for (const c of z.array(ContRow).parse(conts ?? [])) {
    // Un local por cliente: distintos textos de ENVIAR A del mismo cliente se agrupan.
    const codigo = r.codigo(c.enviar_a);
    const clave = codigo ?? `texto:${c.enviar_a}`;
    let l = locales.get(clave);
    if (!l) {
      const cli = r.cliente(codigo);
      l = {
        destino: cli?.nombre?.trim() || c.enviar_a,
        enviarA: c.enviar_a,
        clienteCodigo: codigo,
        clienteNombre: cli?.nombre ?? null,
        canal: cli?.canal ?? null,
        grupos: r.grupos(codigo),
        contenedores: [],
      };
      locales.set(clave, l);
    }
    const fila: ContenedorSeguimiento = {
      contenedor: c.contenedor,
      hoja: c.hoja,
      tipo: esSurtido(c.hoja) ? "SURTIDO" : "NORMAL",
      origen: c.origen,
      unidades: c.unidades,
      observacion: c.observacion,
      estado: c.estado,
      preCliente: c.pre_cliente,
      guia: c.guia,
      guiaEstado: c.guia_estado,
      guiaFecha: iso(c.guia_fecha),
      transporte: c.transporte,
    };
    l.contenedores.push(fila);
  }
  return {
    importaciones,
    actual,
    locales: [...locales.values()].sort((a, b) => b.contenedores.length - a.contenedores.length),
    ...permisos,
  };
}

/* ---------------- Estados desde el WMS ---------------- */

const DespachosSchema = z.array(
  z.looseObject({ guia: z.unknown(), estado_nombre: z.unknown(), fecha_creacion: z.unknown(), transporte_nombre: z.unknown() }),
);
const PreSchema = z.array(z.looseObject({ clienteNombre: z.unknown(), remito: z.unknown(), numero: z.unknown() }));
const txt = (v: unknown) => {
  const s = typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
  return s === "" ? null : s;
};

function restarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}

async function consultar(sesion: SesionWms, contenedor: string, desde: string, hasta: string, preDesde: string) {
  const [desp, pre] = await Promise.all([
    sesion.getJson("despacho/find_by_cab", new URLSearchParams({ fecha_dd: desde, fecha_hh: hasta, caja: contenedor })),
    sesion.getJson("pallet/find_pre_despacho", new URLSearchParams({ fecha_desde: preDesde, numero: contenedor })),
  ]);
  const despachos: DespachoWms[] = DespachosSchema.parse(desp).map((d) => ({
    guia: Number.isFinite(Number(d.guia)) && d.guia != null ? Number(d.guia) : null,
    estado: txt(d.estado_nombre),
    fecha: txt(d.fecha_creacion),
    transporte: txt(d.transporte_nombre),
  }));
  // El filtro "numero" del WMS es por contenido: me quedo con el contenedor exacto.
  const pres: PreWms[] = PreSchema.parse(pre)
    .filter((p) => String(p.numero ?? "").replace(/<[^>]*>/g, "").trim().toUpperCase() === contenedor)
    .map((p) => ({ cliente: txt(p.clienteNombre), remito: txt(p.remito) }));
  return { despachos, pres };
}

/** Reconsulta en el WMS todos los contenedores de la importación y guarda sus estados. */
export async function actualizarEstados(supabase: SupabaseClient, importacionId: string): Promise<void> {
  const { data: imp, error } = await supabase
    .from("seguimiento_importaciones")
    .select("importado_en")
    .eq("id", importacionId)
    .maybeSingle();
  if (error) throw new ErrorSupabase("leer seguimiento_importaciones", error);
  if (!imp) throw new Error("NO_ENCONTRADA");
  const { data: conts, error: e2 } = await supabase
    .from("seguimiento_contenedores")
    .select("contenedor, enviar_a")
    .eq("importacion_id", importacionId)
    .limit(5000);
  if (e2) throw new ErrorSupabase("leer seguimiento_contenedores", e2);
  const lista = z.array(z.object({ contenedor: z.string(), enviar_a: z.string() })).parse(conts ?? []);
  const r = crearResolutor(await leerMaestro(supabase));

  const hoy = hoyArgentina();
  const importado = new Date(String(imp.importado_en)).toISOString().slice(0, 10);
  const desde = restarDias(importado, 90);
  const hasta = restarDias(hoy, -1);
  const preDesde = restarDias(hoy, 730);
  const sesion = await abrirSesionWms();

  const estados: object[] = [];
  let i = 0;
  const trabajador = async () => {
    while (i < lista.length) {
      const c = lista[i++];
      const { despachos, pres } = await consultar(sesion, c.contenedor, desde, hasta, preDesde);
      const e = estadoContenedor(despachos, pres, r.codigo(c.enviar_a));
      estados.push({
        contenedor: c.contenedor,
        estado: e.estado,
        preCliente: e.pre?.cliente ?? null,
        guia: e.despacho?.guia ?? null,
        guiaEstado: e.despacho?.estado ?? null,
        guiaFecha: e.despacho?.fecha ?? null,
        transporte: e.despacho?.transporte ?? null,
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(EN_PARALELO, lista.length) }, trabajador));
  for (let k = 0; k < estados.length; k += 1000) {
    await llamarRpc(supabase, "seguimiento_guardar_estados", { p_id: importacionId, p_estados: estados.slice(k, k + 1000) });
  }
  if (estados.length === 0) await llamarRpc(supabase, "seguimiento_guardar_estados", { p_id: importacionId, p_estados: [] });
}

