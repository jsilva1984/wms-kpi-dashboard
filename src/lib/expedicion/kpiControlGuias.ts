import { fechaHora } from "@/lib/expedicion/formHoja";
import { normalizar } from "@/lib/expedicion/formInterlocal";
import type { Celda, Hoja as HojaExcel } from "@/lib/productividad/escribirXlsx";
import { codigoHoja } from "@/schemas/expedicion/hojasRuta";
import { MINUTOS_LARGO, type FilaKpi, type GuiaKpi } from "@/schemas/expedicion/kpiControlGuias";

export const TODOS = "todos";
/** 'YYYY-MM' o "todos". */
export type Periodo = string;

export interface MetricasKpi {
  usuario: string;
  guias: number;
  conTiempo: number;
  incompletas: number;
  enCurso: number;
  bultos: number;
  /** Sin los controles largos, si se excluyen. */
  minutos: number;
  /** Controles largos del período, se excluyan o no. */
  largos: number;
  /** null = sin datos para calcularlo. */
  minutosPorGuia: number | null;
  bultosPorGuia: number | null;
  minutosPorBulto: number | null;
  segundosPorBulto: number | null;
}

export interface ResumenKpi {
  usuarios: MetricasKpi[];
  total: MetricasKpi;
}

/* ---------------- Meses ---------------- */

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
] as const;

/** '2026-12' → "Diciembre". */
export const nombreMes = (mes: string): string => MESES[Number(mes.slice(5)) - 1] ?? mes;
export const nombrePeriodo = (p: Periodo): string => (p === TODOS ? "Todos los meses" : `${nombreMes(p)} ${p.slice(0, 4)}`);

export function mesAnterior(mes: string): string {
  const [anio, m] = mes.split("-").map(Number) as [number, number];
  return m === 1 ? `${anio - 1}-12` : `${anio}-${String(m - 1).padStart(2, "0")}`;
}

/** Meses con controles, del más viejo al más nuevo. */
export const mesesDe = (filas: readonly FilaKpi[]): string[] => [...new Set(filas.map((f) => f.mes))].sort();

/* ---------------- Cálculo ---------------- */

/** La misma persona puede venir con y sin tildes (Panel y cuenta nueva). */
export const claveUsuario = (nombre: string): string => normalizar(nombre).replace(/\s+/g, " ").trim();

const dividir = (a: number, b: number): number | null => (b > 0 ? a / b : null);

function medir(usuario: string, filas: readonly FilaKpi[], excluirLargos: boolean): MetricasKpi {
  const s = { guias: 0, conTiempo: 0, incompletas: 0, bultos: 0, minutos: 0, largos: 0, bultosLargos: 0, minutosLargos: 0 };
  for (const f of filas) {
    s.guias += f.guias;
    s.conTiempo += f.conTiempo;
    s.incompletas += f.incompletas;
    s.bultos += f.bultos;
    s.minutos += f.minutos;
    s.largos += f.largos.guias;
    s.bultosLargos += f.largos.bultos;
    s.minutosLargos += f.largos.minutos;
  }
  // Los medidos son los que entran en el tiempo.
  const minutos = excluirLargos ? Math.max(0, s.minutos - s.minutosLargos) : s.minutos;
  const guiasMedidas = s.conTiempo - (excluirLargos ? s.largos : 0);
  const minutosPorBulto = dividir(minutos, s.bultos - (excluirLargos ? s.bultosLargos : 0));
  return {
    usuario,
    guias: s.guias,
    conTiempo: s.conTiempo,
    incompletas: s.incompletas,
    enCurso: s.guias - s.conTiempo,
    bultos: s.bultos,
    minutos,
    largos: s.largos,
    minutosPorGuia: dividir(minutos, guiasMedidas),
    bultosPorGuia: dividir(s.bultos, s.conTiempo),
    minutosPorBulto,
    segundosPorBulto: minutosPorBulto === null ? null : minutosPorBulto * 60,
  };
}

/** Por usuario (más guías primero) y total del período. */
export function resumirKpi(filas: readonly FilaKpi[], periodo: Periodo, excluirLargos: boolean): ResumenKpi {
  const nombres = nombresDe(filas);
  const delPeriodo = periodo === TODOS ? filas : filas.filter((f) => f.mes === periodo);
  const grupos = new Map<string, FilaKpi[]>();
  for (const f of delPeriodo) {
    const clave = claveUsuario(f.usuario);
    const grupo = grupos.get(clave);
    if (grupo) grupo.push(f);
    else grupos.set(clave, [f]);
  }
  return {
    usuarios: [...grupos]
      .map(([clave, g]) => medir(nombres.get(clave) ?? clave, g, excluirLargos))
      .sort((a, b) => b.guias - a.guias || a.usuario.localeCompare(b.usuario, "es")),
    total: medir("Total", delPeriodo, excluirLargos),
  };
}

/** Un solo nombre por persona en todos los meses: el más reciente y, en el mismo mes, el que lleva tildes. */
function nombresDe(filas: readonly { mes: string; usuario: string }[]): Map<string, string> {
  const orden = [...filas].sort((a, b) => a.mes.localeCompare(b.mes) || a.usuario.localeCompare(b.usuario, "es"));
  return new Map(orden.map((f) => [claveUsuario(f.usuario), f.usuario]));
}

/** Evolución mensual de un usuario; null = no controló ese mes. */
export function evolucionDe(
  filas: readonly FilaKpi[],
  usuario: string,
  excluirLargos: boolean,
): { mes: string; metricas: MetricasKpi | null }[] {
  const suyas = filas.filter((f) => claveUsuario(f.usuario) === claveUsuario(usuario));
  return mesesDe(filas).map((mes) => {
    const delMes = suyas.filter((f) => f.mes === mes);
    return { mes, metricas: delMes.length > 0 ? medir(usuario, delMes, excluirLargos) : null };
  });
}

/* ---------------- Orden de la tabla ---------------- */

export type ColumnaKpi = Exclude<keyof MetricasKpi, "largos" | "conTiempo" | "minutosPorBulto">;

/** Los que no tienen dato van al final en los dos sentidos. */
export function ordenarKpi(usuarios: readonly MetricasKpi[], columna: ColumnaKpi, ascendente: boolean): MetricasKpi[] {
  const signo = ascendente ? 1 : -1;
  return [...usuarios].sort((a, b) => {
    const x = a[columna];
    const y = b[columna];
    if (typeof x === "string" && typeof y === "string") return signo * x.localeCompare(y, "es");
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return signo * (Number(x) - Number(y)) || a.usuario.localeCompare(b.usuario, "es");
  });
}

/* ---------------- Excel: las tres hojas de la planilla original ---------------- */

const redondear = (n: number | null, decimales: number): number | null => (n === null ? null : Number(n.toFixed(decimales)));

export function minutosDeGuia(g: GuiaKpi): number | null {
  if (g.finalizadoEn === null) return null;
  return Math.max(0, (Date.parse(g.finalizadoEn) - Date.parse(g.iniciadoEn)) / 60_000);
}

const RESULTADO = { completo: "Completo", incompleto: "Incompleto" } as const;

export function excelKpi(resumen: ResumenKpi, guias: readonly GuiaKpi[], periodo: Periodo, excluirLargos: boolean): HojaExcel[] {
  const fila = (m: MetricasKpi): Celda[] => [
    m.usuario, m.guias, m.conTiempo, m.incompletas, m.enCurso, m.bultos,
    redondear(m.minutos, 1), redondear(m.minutosPorGuia, 2), redondear(m.bultosPorGuia, 2),
    redondear(m.minutosPorBulto, 3), redondear(m.segundosPorBulto, 1),
  ];
  const nombres = new Map(resumen.usuarios.map((m) => [claveUsuario(m.usuario), m.usuario]));
  const { total } = resumen;
  return [
    {
      nombre: "Resumen por usuario",
      filas: [
        [
          "Usuario", "Guías registradas", "Guías con tiempo registrado", "Guías incompletas", "Guías en curso", "Bultos escaneados",
          "Tiempo total (min)", "Promedio min/guía", "Promedio bultos/guía", "Minutos/bulto", "Segundos/bulto",
        ],
        ...resumen.usuarios.map(fila),
        fila(total),
      ],
      anchos: [26, 17, 27, 18, 15, 18, 18, 18, 20, 14, 15],
    },
    {
      nombre: "Detalle de guías",
      filas: [
        [
          "Hoja de ruta", "Código local", "Local", "Fecha de la hoja", "Usuario", "Resultado", "Bultos escaneados", "Bultos esperados",
          "Inicio", "Fin", "Tiempo (min)", "Entra en el tiempo",
        ],
        ...guias.map((g): Celda[] => {
          const min = minutosDeGuia(g);
          return [
            codigoHoja(g.hojaId), g.local.codigo, g.local.nombre, { fecha: g.hojaFecha },
            nombres.get(claveUsuario(g.usuario)) ?? g.usuario,
            g.resultado === null ? "En curso" : RESULTADO[g.resultado], g.escaneados, g.esperados,
            fechaHora(g.iniciadoEn), fechaHora(g.finalizadoEn), redondear(min, 1),
            min !== null && !(excluirLargos && min > MINUTOS_LARGO) ? "Sí" : "No",
          ];
        }),
      ],
      anchos: [13, 13, 34, 16, 24, 13, 18, 17, 18, 18, 13, 18],
      autofiltro: true,
    },
    {
      nombre: "Criterios",
      filas: [
        ["Criterio", "Detalle"],
        ["Período", `${nombrePeriodo(periodo)}, según el inicio de cada control.`],
        ["Cantidad de guías", "Cada control de una hoja de ruta cuenta como una guía."],
        ["Tiempo por guía", "Del inicio al cierre del control, con segundos. El promedio usa los controles terminados."],
        [
          `Controles de más de ${MINUTOS_LARGO} minutos`,
          `${total.largos} en el período. ` +
            (excluirLargos
              ? "Quedan fuera del tiempo y de sus promedios; sus guías y bultos se cuentan."
              : "Están incluidos en el tiempo y en los promedios."),
        ],
        ["Guías en curso", "Cuentan como guías registradas, pero no suman tiempo ni bultos."],
        ["Guías incompletas", "Se incluyen en los cálculos y además se identifican por separado."],
        ["Relación tiempo/bultos", "Minutos de control divididos por los bultos escaneados en esos controles."],
        ["Bultos utilizados", "Los escaneados, no los esperados."],
      ],
      anchos: [36, 100],
    },
  ];
}
