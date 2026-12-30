import { CrearUsuarioInputSchema } from "@/schemas/admin/admin";

/** Filas para dar de alta usuarios (a mano o desde un Excel). Puro: sin red ni DOM. */

export interface FilaAlta {
  /** Identificador local de la fila. */
  id: string;
  email: string;
  nombre: string;
  password: string;
}

export const MAX_FILAS_ALTA = 500;

const normalizar = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const TITULOS = {
  email: ["email", "e mail", "mail", "correo", "correo electronico", "usuario", "user", "login"],
  password: ["contrasena", "password", "clave", "pass", "contrasenia"],
  nombre: ["nombre", "nombre y apellido", "nombre completo", "apellido y nombre", "nombres"],
  apellido: ["apellido", "apellidos"],
} as const;

/** "juan.perez@x.com" → "Juan Perez". */
export function nombreDeEmail(email: string): string {
  return email
    .split("@")[0]
    .split(/[._-]+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1).toLowerCase())
    .join(" ");
}

/** Lee la tabla del Excel. Las columnas se reconocen por su título; el orden no importa. */
export function filasDeTabla(tabla: readonly (readonly string[])[]): Omit<FilaAlta, "id">[] {
  const columnaDe = (fila: readonly string[], campo: keyof typeof TITULOS) => {
    const titulos = fila.map(normalizar);
    // En el orden de TITULOS: con "Usuario" y "Email" a la vez, manda "Email".
    for (const t of TITULOS[campo]) {
      const i = titulos.indexOf(t);
      if (i >= 0) return i;
    }
    return -1;
  };
  const cabecera = tabla.findIndex((f) => columnaDe(f, "email") >= 0 && columnaDe(f, "password") >= 0);
  if (cabecera < 0) throw new Error("El Excel necesita una columna Email (o Usuario) y otra Contraseña, con esos títulos.");
  const fila0 = tabla[cabecera];
  const col = {
    email: columnaDe(fila0, "email"),
    password: columnaDe(fila0, "password"),
    nombre: columnaDe(fila0, "nombre"),
    apellido: columnaDe(fila0, "apellido"),
  };
  const celda = (f: readonly string[], i: number) => (i >= 0 ? (f[i] ?? "").trim() : "");

  const filas = tabla
    .slice(cabecera + 1)
    .map((f) => {
      const email = celda(f, col.email).toLowerCase();
      const nombre = [celda(f, col.nombre), celda(f, col.apellido)].filter(Boolean).join(" ").replace(/\s+/g, " ");
      return { email, nombre: nombre || nombreDeEmail(email), password: celda(f, col.password) };
    })
    .filter((f) => f.email || f.password);
  if (filas.length === 0) throw new Error("El Excel no tiene usuarios.");
  if (filas.length > MAX_FILAS_ALTA) throw new Error(`Se pueden cargar hasta ${MAX_FILAS_ALTA} usuarios por vez.`);
  return filas;
}

/** Usuario sin dominio completo, tipo "mariano@cantero": es válido, pero puede ser un ".com" olvidado. */
export const sinDominio = (email: string) => !(email.split("@")[1] ?? "").includes(".");

export type EstadoFila = { tipo: "ok" } | { tipo: "existe" } | { tipo: "error"; mensaje: string };

/** Qué le pasa a cada fila antes de crear. `existentes` = emails (en minúscula) que ya están en el tablero. */
export function revisarFilas(filas: readonly FilaAlta[], existentes: ReadonlySet<string>): Map<string, EstadoFila> {
  const veces = new Map<string, number>();
  const clave = (f: FilaAlta) => f.email.trim().toLowerCase();
  for (const f of filas) veces.set(clave(f), (veces.get(clave(f)) ?? 0) + 1);

  return new Map(
    filas.map((f): [string, EstadoFila] => {
      const email = clave(f);
      if (!email) return [f.id, { tipo: "error", mensaje: "Falta el email o usuario." }];
      if (existentes.has(email)) return [f.id, { tipo: "existe" }];
      if ((veces.get(email) ?? 0) > 1) return [f.id, { tipo: "error", mensaje: "Está repetido en la lista." }];
      const r = CrearUsuarioInputSchema.safeParse({ ...f, plantillaIds: [], marcaIds: [] });
      return [f.id, r.success ? { tipo: "ok" } : { tipo: "error", mensaje: r.error.issues[0]?.message ?? "Dato inválido." }];
    })
  );
}
