import { z } from "zod";

import {
  claveBulto,
  LecturaSchema,
  MAX_LECTURAS_POR_ENVIO,
  type BultoControl,
  type Lectura,
} from "@/schemas/expedicion/controlBultos";

// Lógica pura del Control de Bultos en el celular: sin red, cámara ni React.

export type ResultadoLectura = "nuevo" | "repetido" | "ajeno";

/* ---------------- Bultos ---------------- */

export function resolverLectura(bultos: readonly BultoControl[], codigo: string): ResultadoLectura {
  const clave = claveBulto(codigo);
  const iguales = bultos.filter((b) => claveBulto(b.codigo) === clave);
  if (iguales.length === 0) return "ajeno";
  return iguales.every((b) => b.escaneado) ? "repetido" : "nuevo";
}

/** Marca los códigos dados. Solo suma: lo que ya estaba escaneado no se desmarca. */
export function marcarEscaneados(bultos: readonly BultoControl[], codigos: readonly string[]): BultoControl[] {
  const claves = new Set(codigos.map(claveBulto));
  return bultos.map((b) => (!b.escaneado && claves.has(claveBulto(b.codigo)) ? { ...b, escaneado: true } : b));
}

/** Los que faltan según el servidor, sin mirar lo que marcó este celular. */
export function faltantes(bultos: readonly BultoControl[], escaneados: readonly string[]): BultoControl[] {
  const claves = new Set(escaneados.map(claveBulto));
  return bultos.filter((b) => !claves.has(claveBulto(b.codigo)));
}

export const contarEscaneados = (bultos: readonly BultoControl[]): number => bultos.filter((b) => b.escaneado).length;

/** Pendientes en el orden de la hoja; después los escaneados, el último de `leidos` arriba. */
export function ordenarBultos(bultos: readonly BultoControl[], leidos: readonly string[]): BultoControl[] {
  const orden = new Map(leidos.map((codigo, i) => [claveBulto(codigo), i]));
  const posicion = (b: BultoControl) => orden.get(claveBulto(b.codigo)) ?? -1;
  return [
    ...bultos.filter((b) => !b.escaneado),
    ...bultos.filter((b) => b.escaneado).sort((a, b) => posicion(b) - posicion(a)),
  ];
}

/* ---------------- Cola de lecturas ---------------- */

const ColaSchema = z.array(LecturaSchema);

export const claveCola = (controlId: number): string => `wms-control-bultos-cola-${controlId}`;

/** Lo guardado en localStorage. Si está corrupto, vacía. */
export function leerCola(texto: string | null): Lectura[] {
  if (!texto) return [];
  try {
    const cola = ColaSchema.safeParse(JSON.parse(texto));
    return cola.success ? cola.data : [];
  } catch {
    return [];
  }
}

export const siguienteTanda = (cola: readonly Lectura[]): Lectura[] => cola.slice(0, MAX_LECTURAS_POR_ENVIO);

export function sinConfirmadas(cola: readonly Lectura[], confirmadas: readonly Lectura[]): Lectura[] {
  const ids = new Set(confirmadas.map((l) => l.id));
  return cola.filter((l) => !ids.has(l.id));
}

/* ---------------- Cámara ---------------- */

/** Tiempo sin ver un código para volver a informarlo. */
export const MS_SIN_VER = 1_500;

/**
 * `enCuadro`: códigos del cuadro, el más centrado primero. Devuelve ese si recién aparece. Actualiza `vistos` (código →
 * última vez en cuadro), así el mismo código no se informa de nuevo mientras siga a la vista.
 */
export function codigoAInformar(vistos: Map<string, number>, enCuadro: readonly string[], ahora: number): string | null {
  for (const [codigo, visto] of vistos) if (ahora - visto >= MS_SIN_VER) vistos.delete(codigo);
  for (const codigo of enCuadro) if (vistos.has(codigo)) vistos.set(codigo, ahora);
  const central = enCuadro[0];
  if (central === undefined || vistos.has(central)) return null;
  vistos.set(central, ahora);
  return central;
}
