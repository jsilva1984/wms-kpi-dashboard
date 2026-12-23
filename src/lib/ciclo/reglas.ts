import { diasHabilesEntre, esDiaHabil } from "@/lib/avance/calcular";
import { diaDeGrupoCliente } from "@/lib/reglas/noecom";
import { DIAS_HABILES_SIN_DIA, type EtapaCiclo, type HechosCiclo, type PedidoCiclo } from "@/schemas/ciclo/ciclo";

/** Reglas puras del Ciclo del pedido: etapa actual, demora y percentiles de tiempos. */

const MS_HORA = 3_600_000;
const MS_DIA = 24 * MS_HORA;
/** Argentina: UTC-3 todo el año. */
const MS_AR = 3 * MS_HORA;

type Feriados = ReadonlySet<string>;

/* ---------------- Días hábiles y demora ---------------- */

export const fechaAr = (iso: string): string => new Date(Date.parse(iso) - MS_AR).toISOString().slice(0, 10);
const sumarDias = (fecha: string, n: number): string => new Date(Date.parse(fecha) + n * MS_DIA).toISOString().slice(0, 10);
/** 1 = lunes … 7 = domingo. */
const diaSemana = (fecha: string): number => new Date(fecha).getUTCDay() || 7;

/**
 * Franquicias: el día del grupo (martes a viernes) es el de preparación; la guía sale otro día. Medido en los
 * despachos del 17 al 23/12/2026 y confirmado por Logística: 1 jueves, 2 viernes, 3 martes y 4 miércoles siguientes.
 */
const SALIDA_FRANQUICIAS: Readonly<Record<string, { dia: number; semanaSiguiente: boolean }>> = {
  "1": { dia: 4, semanaSiguiente: false },
  "2": { dia: 5, semanaSiguiente: false },
  "3": { dia: 2, semanaSiguiente: true },
  "4": { dia: 3, semanaSiguiente: true },
};

/**
 * Día en que tiene que salir: el primer día de despacho del grupo desde el ingreso (puede ser el mismo día); si cae
 * en feriado, el hábil siguiente. Sin día de despacho (Clientes, Internos): DIAS_HABILES_SIN_DIA después del ingreso.
 */
export function previstoDe(ingresoEn: string, grupo: string | null, feriados: Feriados): string {
  const ingreso = fechaAr(ingresoEn);
  const franquicia = SALIDA_FRANQUICIAS[/^\s*franquicias?\s*(\d)\b/i.exec(grupo ?? "")?.[1] ?? ""];
  const dia = franquicia?.dia ?? (grupo === null ? null : diaDeGrupoCliente(grupo));
  let fecha = ingreso;
  if (dia === null) {
    for (let faltan = DIAS_HABILES_SIN_DIA; faltan > 0; ) {
      fecha = sumarDias(fecha, 1);
      if (esDiaHabil(fecha, feriados)) faltan--;
    }
    return fecha;
  }
  if (franquicia?.semanaSiguiente) {
    // Lunes de la semana siguiente; lo que entra el fin de semana cuenta como del lunes.
    const d = diaSemana(ingreso);
    fecha = sumarDias(ingreso, (d > 5 ? 15 : 8) - d);
  }
  fecha = sumarDias(fecha, (dia - diaSemana(fecha) + 7) % 7);
  while (!esDiaHabil(fecha, feriados)) fecha = sumarDias(fecha, 1);
  return fecha;
}

/** Horas entre dos instantes contando solo días hábiles (24 h por día). null si falta uno o están al revés. */
export function horasHabiles(desde: string | null, hasta: string | null, feriados: Feriados): number | null {
  if (desde === null || hasta === null) return null;
  const a = Date.parse(desde) - MS_AR;
  const b = Date.parse(hasta) - MS_AR;
  if (!(b >= a)) return null;
  let ms = 0;
  for (let dia = Math.floor(a / MS_DIA) * MS_DIA; dia < b; dia += MS_DIA) {
    if (esDiaHabil(new Date(dia).toISOString().slice(0, 10), feriados)) ms += Math.min(b, dia + MS_DIA) - Math.max(a, dia);
  }
  return ms / MS_HORA;
}

/* ---------------- Etapa ---------------- */

type Cantidades = Pick<
  HechosCiclo,
  "estadoWms" | "planificadas" | "pickeadas" | "separadas" | "pendientesOla" | "enPreDespacho" | "enGuia"
>;

/**
 * Etapa actual (una sola por pedido × tienda):
 *  - Si queda algo por pickear en una ola o por separar, manda eso, aunque una parte ya haya salido.
 *  - Con todo lo separado en guías → despachado; en guías + cajas con remito → pre_despacho.
 *  - OD_TERMINADO (cierre manual) no espera más nada: sigue en pre_despacho mientras tenga cajas con remito y
 *    sin guía; si algo salió en una guía → despachado; si no → cerrado_sin_guia.
 *  - Hay líneas de ola que el WMS deja abiertas con todo lo planificado ya pickeado: no cuentan como pendientes.
 * Lo pedido y nunca pickeado por falta de stock no frena la etapa.
 */
export function etapaDe(p: Cantidades): EtapaCiclo {
  if (p.estadoWms === "OD_TERMINADO") {
    if (p.enPreDespacho > 0) return "pre_despacho";
    return p.enGuia > 0 ? "despachado" : "cerrado_sin_guia";
  }
  const abierto = p.separadas < p.pickeadas || (p.pickeadas < p.planificadas && p.pendientesOla > 0);
  if (!abierto && p.enGuia > 0 && p.enGuia >= p.separadas) return "despachado";
  if (p.pickeadas > 0 || p.separadas > 0) {
    if (abierto) return "en_picking";
    return p.enPreDespacho > 0 && p.enGuia + p.enPreDespacho >= p.separadas ? "pre_despacho" : "separado";
  }
  return p.planificadas > 0 || p.estadoWms === "OD_PLANIFICADA" ? "planificado" : "ingresado";
}

/** Unidades separadas que todavía no están en una guía; 0 si aún no toca despachar o si se cerró sin guía. */
export function faltanDespachar(p: Pick<PedidoCiclo, "etapa" | "separadas" | "enGuia">): number {
  const toca = p.etapa === "separado" || p.etapa === "pre_despacho" || p.enGuia > 0;
  return toca && p.etapa !== "cerrado_sin_guia" ? Math.max(0, p.separadas - p.enGuia) : 0;
}

export function aPedidoCiclo(h: HechosCiclo, ahora: Date, feriados: Feriados): PedidoCiclo {
  const etapa = etapaDe(h);
  /** Hasta cuándo corre el reloj: la última guía, o ahora si sigue abierto. */
  const fin = etapa === "despachado" ? h.despachadoEn : etapa === "cerrado_sin_guia" ? null : ahora.toISOString();
  const previsto = previstoDe(h.ingresoEn, h.grupoCliente, feriados);
  const diasDemora = fin === null ? null : diasHabilesEntre(sumarDias(previsto, 1), fechaAr(fin), feriados);
  return {
    ...h,
    etapa,
    parcial: etapa !== "despachado" && h.enGuia > 0,
    horas: horasHabiles(h.ingresoEn, fin, feriados),
    previsto,
    diasDemora,
    demorado: etapa !== "despachado" && (diasDemora ?? 0) > 0,
  };
}

/** Percentil: primer valor cuyo acumulado alcanza p % (misma regla del Panel). null sin datos. */
export function percentil(valores: readonly number[], p: number): number | null {
  if (valores.length === 0) return null;
  const orden = [...valores].sort((a, b) => a - b);
  return orden[Math.max(0, Math.ceil((p / 100) * orden.length) - 1)] ?? null;
}

export type TramoTiempo = { p50: number | null; p90: number | null; casos: number };
export type TiemposCiclo = {
  ingresoAPlanificacion: TramoTiempo;
  planificacionASeparado: TramoTiempo;
  separadoADespacho: TramoTiempo;
  cicloTotal: TramoTiempo;
};

/**
 * Horas hábiles por tramo. Los cuatro salen de los mismos pedidos (despachados y con todos los pasos registrados):
 * como el total de cada pedido es la suma de sus tramos, el ciclo total nunca queda por debajo de uno de ellos.
 */
export function tiemposDe(pedidos: readonly PedidoCiclo[], feriados: Feriados): TiemposCiclo {
  const filas = pedidos.flatMap((p) => {
    if (p.etapa !== "despachado") return [];
    const plan = horasHabiles(p.ingresoEn, p.planificadoEn, feriados);
    const separado = horasHabiles(p.planificadoEn, p.ultimaSeparacionEn, feriados);
    const despacho = horasHabiles(p.ultimaSeparacionEn, p.despachadoEn, feriados);
    return plan === null || separado === null || despacho === null ? [] : [{ plan, separado, despacho, total: plan + separado + despacho }];
  });
  const tramo = (k: "plan" | "separado" | "despacho" | "total"): TramoTiempo => {
    const v = filas.map((x) => x[k]);
    return { p50: percentil(v, 50), p90: percentil(v, 90), casos: v.length };
  };
  return {
    ingresoAPlanificacion: tramo("plan"),
    planificacionASeparado: tramo("separado"),
    separadoADespacho: tramo("despacho"),
    cicloTotal: tramo("total"),
  };
}

/** 5,4 → "5 h 24 min"; 50 → "2 d 2 h". null → "—". */
export function textoHoras(horas: number | null): string {
  if (horas === null) return "—";
  const min = Math.round(horas * 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 > 0 ? `${h} h ${min % 60} min` : `${h} h`;
  return h % 24 > 0 ? `${Math.floor(h / 24)} d ${h % 24} h` : `${Math.floor(h / 24)} d`;
}
