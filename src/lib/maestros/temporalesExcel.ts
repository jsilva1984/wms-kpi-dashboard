import type { Celda, Hoja } from "@/lib/productividad/escribirXlsx";
import type { ClienteBase, MiembroTemporal } from "@/schemas/maestros/temporales";

/**
 * Excel de un grupo temporal, para revisarlo antes de activarlo: una fila por cliente cargado con su grupo base,
 * el grupo temporal y si cambia. Una segunda hoja resume cuántos clientes van a cada grupo temporal.
 */

export type EstadoFilaTemporal = "Cambia" | "Sin cambio" | "Grupo nuevo" | "No está en el maestro" | "Falta el grupo";

/** Igual que el editor: "sin cambio" solo si el cliente tiene UN grupo base y es el mismo. */
export function estadoFilaTemporal(
  m: MiembroTemporal,
  base: ClienteBase | undefined,
  gruposExistentes: ReadonlySet<string>,
): EstadoFilaTemporal {
  const grupo = m.grupo.trim();
  if (grupo === "") return "Falta el grupo";
  if (!base) return "No está en el maestro";
  if (base.grupos.length === 1 && base.grupos[0] === grupo) return "Sin cambio";
  if (!gruposExistentes.has(grupo)) return "Grupo nuevo";
  return "Cambia";
}

function codigoNumerico(c: string): string | number {
  return /^\d{1,15}$/.test(c) ? Number(c) : c;
}

export function hojasTemporal(args: {
  nombre: string;
  hasta: string | null;
  miembros: readonly MiembroTemporal[];
  base: readonly ClienteBase[];
  grupos: readonly string[];
}): Hoja[] {
  const porCodigo = new Map(args.base.map((c) => [c.codigoCliente, c]));
  const existentes = new Set(args.grupos);
  const ordenados = [...args.miembros].sort((a, b) =>
    a.codigoCliente.localeCompare(b.codigoCliente, "es", { numeric: true }),
  );

  const detalle: Celda[][] = [
    ["Código cliente", "Cliente", "Grupo base", "Grupo temporal", "Estado"],
  ];
  const resumen = new Map<string, { clientes: number; cambian: number }>();
  for (const m of ordenados) {
    const b = porCodigo.get(m.codigoCliente);
    const estado = estadoFilaTemporal(m, b, existentes);
    const grupo = m.grupo.trim();
    detalle.push([
      codigoNumerico(m.codigoCliente),
      b?.clienteNombre ?? null,
      b && b.grupos.length > 0 ? b.grupos.join(" / ") : null,
      grupo,
      estado,
    ]);
    const r = resumen.get(grupo) ?? { clientes: 0, cambian: 0 };
    r.clientes++;
    if (estado !== "Sin cambio") r.cambian++;
    resumen.set(grupo, r);
  }

  const filasResumen: Celda[][] = [["Grupo temporal", "Clientes", "Cambian de grupo", "Grupo nuevo"]];
  for (const [grupo, r] of [...resumen].sort((a, b) => a[0].localeCompare(b[0], "es"))) {
    filasResumen.push([grupo, r.clientes, r.cambian, existentes.has(grupo) ? "No" : "Sí"]);
  }
  filasResumen.push([]);
  filasResumen.push(["Temporal", args.nombre]);
  filasResumen.push(["Se desactiva solo el", args.hasta ? { fecha: args.hasta } : "Sin fecha de fin"]);

  return [
    { nombre: "Clientes", filas: detalle, anchos: [14, 36, 28, 28, 22], autofiltro: true },
    { nombre: "Resumen por grupo", filas: filasResumen, anchos: [28, 12, 18, 14] },
  ];
}

/** Nombre de archivo seguro: grupo_temporal_<nombre>.xlsx */
export function archivoTemporal(nombre: string): string {
  const limpio = nombre
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return `grupo_temporal_${limpio || "sin_nombre"}.xlsx`;
}
