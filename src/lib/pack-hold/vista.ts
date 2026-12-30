import { fechaHora } from "@/lib/expedicion/formHoja";
import { normalizar } from "@/lib/expedicion/formInterlocal";
import { fmtFecha } from "@/lib/format";
import type { Celda, Hoja as HojaExcel } from "@/lib/productividad/escribirXlsx";
import {
  LayoutBodySchema,
  normalizarCodigo,
  ZONA_EXCLUIDA,
  type EstadoGuia,
  type EstadoPlan,
  type Evento,
  type FilaLayout,
  type Guia,
  type Plan,
  type TipoEvento,
} from "@/schemas/pack-hold/packHold";

/** Lógica pura de las pantallas de escritorio de Pack and Hold. */

/* ---------------- Búsqueda ---------------- */

/** Busca sin tildes ni mayúsculas; los códigos también se encuentran escritos con espacios. */
function buscador(texto: string): (campos: readonly (string | number | null)[]) => boolean {
  const q = normalizar(texto);
  if (q === "") return () => true;
  const codigo = q.replace(/\s+/g, "");
  return (campos) =>
    campos.some((c) => {
      if (c === null) return false;
      const campo = normalizar(String(c));
      return campo.includes(q) || campo.includes(codigo);
    });
}

/* ---------------- Guías ---------------- */

export const ETIQUETA_ESTADO_GUIA: Record<EstadoGuia, string> = {
  sin_ubicar: "Sin ubicar",
  ubicada: "Ubicada",
  en_plan: "En plan",
};

export interface FiltrosGuias {
  /** N° de guía, cliente o posición. */
  texto: string;
  /** Un `EstadoGuia`; "" = todos. */
  estado: string;
}
export const FILTROS_GUIAS_VACIOS: FiltrosGuias = { texto: "", estado: "" };

/** Conserva el orden recibido. */
export function filtrarGuias(guias: readonly Guia[], { texto, estado }: FiltrosGuias): Guia[] {
  const coincide = buscador(texto);
  return guias.filter(
    (g) =>
      (estado === "" || g.estado === estado) && coincide([g.numero, g.cliente, ...g.posiciones.map((p) => p.posicion)])
  );
}

export interface ResumenGuias {
  guias: number;
  /** Con al menos una posición, estén o no en un plan. */
  ubicadas: number;
  enPlan: number;
  sinUbicar: number;
  posiciones: number;
  cajas: number;
  /** Cajas de las guías ubicadas. */
  cajasUbicadas: number;
}

export function resumirGuias(guias: readonly Guia[]): ResumenGuias {
  const r: ResumenGuias = { guias: guias.length, ubicadas: 0, enPlan: 0, sinUbicar: 0, posiciones: 0, cajas: 0, cajasUbicadas: 0 };
  for (const g of guias) {
    r.cajas += g.cajas;
    r.posiciones += g.posiciones.length;
    if (g.estado === "en_plan") r.enPlan += 1;
    if (g.estado === "sin_ubicar") {
      r.sinUbicar += 1;
    } else {
      r.ubicadas += 1;
      r.cajasUbicadas += g.cajas;
    }
  }
  return r;
}

/* ---------------- Planes ---------------- */

export const ETIQUETA_ESTADO_PLAN: Record<EstadoPlan, string> = {
  pendiente: "Pendiente",
  en_curso: "En curso",
  completo: "Completo",
  cancelado: "Cancelado",
};

export const planActivo = (p: Pick<Plan, "estado">): boolean => p.estado === "pendiente" || p.estado === "en_curso";

export const recogidasDe = (p: Pick<Plan, "posiciones">): number => p.posiciones.filter((x) => x.ok).length;

export interface ResumenSeleccion {
  guias: number;
  posiciones: number;
  /** Nombres de los clientes elegidos, sin repetir. Más de uno = no se puede crear el plan. */
  clientes: string[];
}

export function resumirSeleccion(guias: readonly Guia[]): ResumenSeleccion {
  const clientes = new Map<string, string>();
  let posiciones = 0;
  for (const g of guias) {
    clientes.set(g.clienteCodigo ?? g.cliente, g.cliente);
    posiciones += g.posiciones.length;
  }
  return { guias: guias.length, posiciones, clientes: [...clientes.values()] };
}

/* ---------------- Eventos ---------------- */

export const ETIQUETA_EVENTO: Record<TipoEvento, string> = {
  registrar_posicion: "Registrar posición",
  liberar_posicion: "Liberar posición",
  guia_despachada: "Guía despachada",
  crear_plan: "Crear plan",
  cancelar_plan: "Cancelar plan",
  plan_completo: "Plan completo",
  recoger_posicion: "Recoger posición",
  zona_habilitada: "Zona habilitada",
  zona_deshabilitada: "Zona deshabilitada",
  layout_importado: "Layout importado",
};

export const CATEGORIAS_EVENTO = ["rack", "planes", "picking", "configuracion"] as const;
export type CategoriaEvento = (typeof CATEGORIAS_EVENTO)[number];

export const ETIQUETA_CATEGORIA: Record<CategoriaEvento, string> = {
  rack: "Rack",
  planes: "Planes",
  picking: "Picking",
  configuracion: "Configuración",
};

export const CATEGORIA_DE: Record<TipoEvento, CategoriaEvento> = {
  registrar_posicion: "rack",
  liberar_posicion: "rack",
  guia_despachada: "rack",
  crear_plan: "planes",
  cancelar_plan: "planes",
  plan_completo: "planes",
  recoger_posicion: "picking",
  zona_habilitada: "configuracion",
  zona_deshabilitada: "configuracion",
  layout_importado: "configuracion",
};

/** Sin usuario = lo hizo una lectura del WMS. */
export const usuarioDe = (e: Pick<Evento, "usuario">): string => e.usuario ?? "WMS";

export interface FiltrosEventos {
  texto: string;
  /** Una `CategoriaEvento`; "" = todas. */
  categoria: string;
  soloRechazados: boolean;
}
export const FILTROS_EVENTOS_VACIOS: FiltrosEventos = { texto: "", categoria: "", soloRechazados: false };

/** Conserva el orden recibido. */
export function filtrarEventos(eventos: readonly Evento[], { texto, categoria, soloRechazados }: FiltrosEventos): Evento[] {
  const coincide = buscador(texto);
  return eventos.filter(
    (e) =>
      (categoria === "" || CATEGORIA_DE[e.tipo] === categoria) &&
      (!soloRechazados || !e.ok) &&
      coincide([ETIQUETA_EVENTO[e.tipo], e.guia, e.contenedor, e.posicion, e.plan, usuarioDe(e), e.mensaje])
  );
}

/* ---------------- Layout ---------------- */

export interface LayoutLeido {
  /** Una por posición, listas para mandar. */
  filas: FilaLayout[];
  /** Por nombre. */
  zonas: { zona: string; posiciones: number }[];
  /** Filas que repetían una posición: vale la última. */
  repetidas: number;
  /** Filas sin posición o sin zona: no se importan. */
  incompletas: number;
  /** Filas de `ZONA_EXCLUIDA`: no se importan. */
  excluidas: number;
}

/** El título puede venir debajo de un encabezado del reporte. */
const MAX_FILAS_ANTES_DEL_TITULO = 20;

/** Como la guarda la base: mayúsculas y un solo espacio entre palabras. */
const normalizarZona = (v: string): string => v.trim().replace(/\s+/g, " ").toUpperCase();

interface Columnas {
  fila: number;
  posicion: number;
  zona: number;
  /** -1 = el archivo no la trae. */
  nave: number;
}

function buscarColumnas(filas: readonly (readonly string[])[]): Columnas | null {
  for (const [fila, celdas] of filas.slice(0, MAX_FILAS_ANTES_DEL_TITULO).entries()) {
    // Array.from: una fila leída del Excel puede tener huecos.
    const titulos = Array.from(celdas, (c) => normalizar(c ?? ""));
    const ubicacion = titulos.indexOf("ubicacion");
    const posicion = ubicacion >= 0 ? ubicacion : titulos.indexOf("posicion");
    const zona = titulos.indexOf("zona");
    if (posicion >= 0 && zona >= 0) return { fila, posicion, zona, nave: titulos.indexOf("nave") };
  }
  return null;
}

/** Toma la primera hoja con los encabezados. Tira un Error con el motivo si no se puede importar. */
export function leerLayout(hojas: readonly { filas: readonly (readonly string[])[] }[]): LayoutLeido {
  let columnas: Columnas | null = null;
  let filas: readonly (readonly string[])[] = [];
  for (const h of hojas) {
    columnas = buscarColumnas(h.filas);
    if (columnas) {
      filas = h.filas;
      break;
    }
  }
  if (!columnas) throw new Error("No se encontraron las columnas Nave, Ubicación y Zona. Revisá los títulos del Excel.");

  const porPosicion = new Map<string, FilaLayout>();
  let repetidas = 0;
  let incompletas = 0;
  let excluidas = 0;
  for (const celdas of filas.slice(columnas.fila + 1)) {
    const posicion = normalizarCodigo(celdas[columnas.posicion] ?? "");
    const zona = normalizarZona(celdas[columnas.zona] ?? "");
    const nave = (celdas[columnas.nave] ?? "").trim();
    if (posicion === "" && zona === "") continue;
    if (posicion === "" || zona === "") incompletas += 1;
    else if (zona === ZONA_EXCLUIDA) excluidas += 1;
    else {
      if (porPosicion.has(posicion)) repetidas += 1;
      porPosicion.set(posicion, [posicion, zona, nave]);
    }
  }

  const listas = [...porPosicion.values()];
  const validacion = LayoutBodySchema.safeParse({ filas: listas });
  if (!validacion.success) {
    const problema = validacion.error.issues[0];
    const indice = problema?.path[1];
    const donde = typeof indice === "number" ? listas[indice]?.[0] : undefined;
    const motivo = problema?.message ?? "Revisá el archivo.";
    throw new Error(donde ? `Posición ${donde.slice(0, 60)}: ${motivo}` : motivo);
  }

  const cantidades = new Map<string, number>();
  for (const [, zona] of listas) cantidades.set(zona, (cantidades.get(zona) ?? 0) + 1);
  return {
    filas: listas,
    zonas: [...cantidades]
      .map(([zona, posiciones]) => ({ zona, posiciones }))
      .sort((a, b) => a.zona.localeCompare(b.zona, "es", { numeric: true })),
    repetidas,
    incompletas,
    excluidas,
  };
}

/* ---------------- Excel ---------------- */

interface Columna<T> {
  titulo: string;
  ancho: number;
  valor: (fila: T) => Celda;
}

const hojaDe = <T>(nombre: string, columnas: readonly Columna<T>[], filas: readonly T[]): HojaExcel => ({
  nombre,
  filas: [columnas.map((c) => c.titulo), ...filas.map((f) => columnas.map((c) => c.valor(f)))],
  anchos: columnas.map((c) => c.ancho),
  autofiltro: true,
});

/** "2026-12-30" (hora AR), para el nombre del archivo. */
export const diaArchivo = (ms: number): string => fmtFecha.format(new Date(ms)).split("/").reverse().join("-");

const COLUMNAS_GUIA: readonly Columna<Guia>[] = [
  { titulo: "Guía", ancho: 12, valor: (g) => g.numero },
  { titulo: "Cliente", ancho: 34, valor: (g) => g.cliente },
];

const COLUMNAS_GUIAS: readonly Columna<Guia>[] = [
  ...COLUMNAS_GUIA,
  { titulo: "Creada", ancho: 18, valor: (g) => fechaHora(g.creadaEn) },
  { titulo: "Días hábiles", ancho: 13, valor: (g) => g.diasHabiles },
  { titulo: "Cajas", ancho: 9, valor: (g) => g.cajas },
  { titulo: "Unidades", ancho: 11, valor: (g) => g.unidades },
  { titulo: "Cantidad de posiciones", ancho: 22, valor: (g) => g.posiciones.length },
  { titulo: "Posiciones", ancho: 40, valor: (g) => g.posiciones.map((p) => p.posicion).join(", ") },
  { titulo: "Estado", ancho: 12, valor: (g) => ETIQUETA_ESTADO_GUIA[g.estado] },
  { titulo: "Plan", ancho: 28, valor: (g) => g.plan?.codigo },
];

interface FilaPosicion {
  guia: Guia;
  posicion: Guia["posiciones"][number];
}

const COLUMNAS_POSICIONES: readonly Columna<FilaPosicion>[] = [
  { titulo: "Posición", ancho: 18, valor: (f) => f.posicion.posicion },
  ...COLUMNAS_GUIA.map((c): Columna<FilaPosicion> => ({ ...c, valor: (f) => c.valor(f.guia) })),
  { titulo: "Registrada", ancho: 18, valor: (f) => fechaHora(f.posicion.registradaEn) },
  { titulo: "Registrada por", ancho: 24, valor: (f) => f.posicion.registradaPor },
  { titulo: "Plan", ancho: 28, valor: (f) => f.guia.plan?.codigo },
];

export const excelGuias = (guias: readonly Guia[]): HojaExcel[] => [
  hojaDe("Guías", COLUMNAS_GUIAS, guias),
  hojaDe(
    "Posiciones",
    COLUMNAS_POSICIONES,
    guias.flatMap((guia) => guia.posiciones.map((posicion): FilaPosicion => ({ guia, posicion })))
  ),
];

const COLUMNAS_EVENTOS: readonly Columna<Evento>[] = [
  { titulo: "Hora", ancho: 18, valor: (e) => fechaHora(e.en) },
  { titulo: "Categoría", ancho: 14, valor: (e) => ETIQUETA_CATEGORIA[CATEGORIA_DE[e.tipo]] },
  { titulo: "Evento", ancho: 22, valor: (e) => ETIQUETA_EVENTO[e.tipo] },
  { titulo: "Guía", ancho: 12, valor: (e) => e.guia },
  { titulo: "Contenedor", ancho: 24, valor: (e) => e.contenedor },
  { titulo: "Posición", ancho: 18, valor: (e) => e.posicion },
  { titulo: "Plan", ancho: 28, valor: (e) => e.plan },
  { titulo: "Usuario", ancho: 24, valor: usuarioDe },
  { titulo: "Resultado", ancho: 12, valor: (e) => (e.ok ? "OK" : "Rechazado") },
  { titulo: "Mensaje", ancho: 60, valor: (e) => e.mensaje },
];

export const excelEventos = (eventos: readonly Evento[]): HojaExcel[] => [hojaDe("Eventos", COLUMNAS_EVENTOS, eventos)];
