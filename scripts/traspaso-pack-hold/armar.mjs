// Arma el archivo del traspaso (contrato: src/schemas/pack-hold/traspaso.ts) con lo leído del Panel.
// Uso: node armar.mjs <carpeta con los .txt de cada consulta de lecturas.sql> <salida.json> <hora de la lectura ISO>
// Cada .txt es la respuesta tal cual del conector de Supabase.
import fs from "node:fs";
import path from "node:path";

const [carpeta, salida, leidoEn] = process.argv.slice(2);
const P = {};
for (const f of fs.readdirSync(carpeta).filter((f) => f.endsWith(".txt"))) {
  const sobre = JSON.parse(fs.readFileSync(path.join(carpeta, f), "utf8")).result;
  Object.assign(P, JSON.parse(sobre.slice(sobre.indexOf("\n[") + 1, sobre.lastIndexOf("]\n") + 1))[0]);
}
for (const k of ["ph_guias", "ph_layout", "ph_posiciones", "ph_planes", "ph_eventos"])
  if (!Array.isArray(P[k])) throw new Error(`Falta la consulta de ${k}`);

const t = (v) => (v == null ? null : String(v).trim() || null);

const guias = P.ph_guias.map(([cab_id, numero, codigo, cliente, creada_en, estado, importada_en, actualizada_en, contenedores]) => ({
  cab_id, numero: Number(numero), cliente: t(cliente) ?? t(codigo) ?? "SIN CLIENTE", cliente_codigo: t(codigo), creada_en,
  cajas: contenedores.length, unidades: contenedores.reduce((n, c) => n + (c[1] ?? 0), 0), estado, importada_en, actualizada_en,
  contenedores: contenedores.map(([c, u, remito]) => [c, u ?? 0, t(remito)]),
}));
const posiciones = P.ph_posiciones.map(([posicion, cab_id, contenedor, registrada_en, por]) => ({
  posicion, cab_id, contenedor: t(contenedor), registrada_en, registrada_por: t(por),
}));
const planes = P.ph_planes.map(([panel_id, codigo, cc, cliente, estado, por, creado_en, cerrado_en, cabs, pos]) => ({
  panel_id, codigo, cliente_codigo: t(cc), cliente: t(cliente) ?? t(cc) ?? "SIN CLIENTE", estado, creado_por: t(por), creado_en, cerrado_en,
  guias: cabs,
  posiciones: pos.map(([posicion, cab_id, orden, ok, ok_en, ok_por, contenedor]) => ({
    posicion, cab_id, orden, ok, ok_en, ok_por: t(ok_por), contenedor: t(contenedor),
  })),
}));
const eventos = P.ph_eventos.map(([panel_id, tipo, resultado, mensaje, contenedor, guia, posicion, plan, usuario, en]) => {
  // El tablero no registra la relectura de una posición; para no perder el evento queda como un registro con su aclaración.
  const repetida = tipo === "posicion_ya_registrada";
  return {
    panel_id, tipo: repetida ? "registrar_posicion" : tipo, ok: resultado === "ok", mensaje: t(mensaje) ?? (repetida ? "Ya estaba registrada." : null),
    contenedor: t(contenedor), guia: guia == null ? null : Number(guia), posicion: t(posicion), plan: t(plan), usuario: t(usuario), en,
  };
});
// LOLEA es de otro módulo del Panel y el tablero no la guarda.
const layout = P.ph_layout.filter(([, zona]) => zona.trim().toUpperCase() !== "LOLEA");

const cabs = new Set(guias.map((g) => g.cab_id));
for (const x of [...posiciones, ...planes.flatMap((p) => p.posiciones), ...planes.flatMap((p) => p.guias.map((cab_id) => ({ cab_id })))])
  if (!cabs.has(x.cab_id)) throw new Error(`Falta la guía ${x.cab_id}`);

const archivo = {
  origen: "pack-hold",
  version: 1,
  leidoEn,
  cantidades: {
    layout: layout.length,
    guias: guias.length,
    contenedores: guias.reduce((n, g) => n + g.cajas, 0),
    posiciones: posiciones.length,
    planes: planes.length,
    posicionesDePlanes: planes.reduce((n, p) => n + p.posiciones.length, 0),
    eventos: eventos.length,
  },
  datos: { layout, guias, posiciones, planes, eventos },
};
fs.writeFileSync(salida, JSON.stringify(archivo));
console.log({ ...archivo.cantidades, pendientes: guias.filter((g) => g.estado === "pendiente").length, planesActivos: planes.filter((p) => ["pendiente", "en_curso"].includes(p.estado)).length });
console.log(`${(fs.statSync(salida).size / 1048576).toFixed(1)} MB`);
