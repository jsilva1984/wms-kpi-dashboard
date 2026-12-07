import type {
  HourlyThroughputPoint,
  KpiStatus,
  OverviewKpi,
  OverviewResponse,
} from "@/schemas/wms/overview";

/**
 * Generador MOCK del Resumen Ejecutivo (/api/wms-proxy/overview).
 * Función pura: no lee env, no hace I/O. Toda la variación es determinista
 * a partir de `now` (día + hora), así que dentro de la misma hora solo cambia
 * el punto de la hora en curso (que escala con los minutos transcurridos).
 *
 * Nota: usa la hora LOCAL del proceso (`getHours()`); en Vercel es UTC.
 */

export const DEFAULT_WAREHOUSE_ID = "WH-MAIN";

/** Umbrales de estado basados en targetProgress (0–100). Mayor es mejor. */
export const PROGRESS_THRESHOLDS = {
  optimal: 90, // targetProgress >= 90 → optimal
  warning: 75, // targetProgress >= 75 → warning; si no → critical
} as const;

/** Umbrales para dock_to_stock (horas). MENOR es mejor. */
export const DOCK_TO_STOCK_THRESHOLDS_H = {
  optimal: 4, // value <= 4.0 h → optimal
  warning: 5.5, // value <= 5.5 h → warning; si no → critical
} as const;

/** Metas diarias usadas para calcular targetProgress. */
export const KPI_TARGETS = {
  orders_shipped: 1500, // pedidos/día
  picking_productivity: 180, // líneas/h
  inventory_accuracy: 99.5, // %
  dock_to_stock: 4, // h (meta máxima)
} as const;

const SHIFT_START_HOUR = 6;

// ---------------------------------------------------------------------------
// PRNG determinista (mulberry32) — sin dependencias.
// ---------------------------------------------------------------------------
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function between(rand: () => number, min: number, max: number): number {
  return min + rand() * (max - min);
}

/** Redondea a 1 decimal evitando -0. */
function round1(n: number): number {
  return Math.round(n * 10) / 10 + 0;
}

function clampProgress(n: number): number {
  return Math.min(100, Math.max(0, Math.round(n)));
}

function dayKey(now: Date): number {
  return now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
}

function statusFromProgress(progress: number): KpiStatus {
  if (progress >= PROGRESS_THRESHOLDS.optimal) return "optimal";
  if (progress >= PROGRESS_THRESHOLDS.warning) return "warning";
  return "critical";
}

function statusFromDockToStock(hours: number): KpiStatus {
  if (hours <= DOCK_TO_STOCK_THRESHOLDS_H.optimal) return "optimal";
  if (hours <= DOCK_TO_STOCK_THRESHOLDS_H.warning) return "warning";
  return "critical";
}

function formatHour(h: number): string {
  return `${String(h).padStart(2, "0")}:00`;
}

// ---------------------------------------------------------------------------
// KPIs
// ---------------------------------------------------------------------------
function buildKpis(now: Date): OverviewKpi[] {
  // Semilla por día + hora: estable dentro de la misma hora.
  const rand = mulberry32(dayKey(now) * 100 + now.getHours());

  const ordersValue = Math.round(between(rand, 1200, 1600));
  const ordersProgress = clampProgress((ordersValue / KPI_TARGETS.orders_shipped) * 100);

  const pickingValue = Math.round(between(rand, 140, 190));
  const pickingProgress = clampProgress(
    (pickingValue / KPI_TARGETS.picking_productivity) * 100,
  );

  const accuracyValue = round1(between(rand, 96, 99.9));
  const accuracyProgress = clampProgress(
    (accuracyValue / KPI_TARGETS.inventory_accuracy) * 100,
  );

  const dockValue = round1(between(rand, 2, 7));
  // Menor es mejor: progreso = meta / valor.
  const dockProgress = clampProgress((KPI_TARGETS.dock_to_stock / dockValue) * 100);

  return [
    {
      id: "orders_shipped",
      label: "Pedidos despachados",
      value: ordersValue,
      unit: "pedidos",
      deltaPct: round1(between(rand, -6, 9)),
      targetProgress: ordersProgress,
      status: statusFromProgress(ordersProgress),
    },
    {
      id: "picking_productivity",
      label: "Productividad picking",
      value: pickingValue,
      unit: "líneas/h",
      deltaPct: round1(between(rand, -8, 7)),
      targetProgress: pickingProgress,
      status: statusFromProgress(pickingProgress),
    },
    {
      id: "inventory_accuracy",
      label: "Exactitud inventario",
      value: accuracyValue,
      unit: "%",
      deltaPct: round1(between(rand, -1.5, 1.5)),
      targetProgress: accuracyProgress,
      status: statusFromProgress(accuracyProgress),
    },
    {
      id: "dock_to_stock",
      label: "Muelle a stock",
      value: dockValue,
      unit: "h",
      deltaPct: round1(between(rand, -12, 15)),
      targetProgress: dockProgress,
      status: statusFromDockToStock(dockValue),
    },
  ];
}

// ---------------------------------------------------------------------------
// Throughput horario
// ---------------------------------------------------------------------------
/** Curva de turno: pico a media mañana (~10:30), valle nocturno. */
function shiftCurve(hour: number): number {
  const peak = Math.exp(-((hour - 10.5) ** 2) / (2 * 2.8 ** 2));
  const afternoon = 0.45 * Math.exp(-((hour - 15.5) ** 2) / (2 * 2.2 ** 2));
  return 0.12 + peak + afternoon;
}

function buildHourlyThroughput(now: Date): HourlyThroughputPoint[] {
  const currentHour = now.getHours();
  // Antes del inicio de turno, se arranca a medianoche para garantizar >= 1 punto.
  const startHour = currentHour >= SHIFT_START_HOUR ? SHIFT_START_HOUR : 0;
  const day = dayKey(now);
  const points: HourlyThroughputPoint[] = [];

  for (let h = startHour; h <= currentHour; h++) {
    // Semilla por día + hora: las horas cerradas no cambian entre requests.
    const rand = mulberry32(day * 1000 + h * 7 + 13);
    const noise = between(rand, 0.85, 1.15);
    let picked = 210 * shiftCurve(h) * noise;
    let shipped = picked * between(rand, 0.82, 0.96);

    if (h === currentHour) {
      // Hora en curso: proporcional a los minutos transcurridos.
      const fraction = Math.max(now.getMinutes(), 1) / 60;
      picked *= fraction;
      shipped *= fraction;
    }

    points.push({
      hour: formatHour(h),
      picked: Math.max(0, Math.round(picked)),
      shipped: Math.max(0, Math.round(shipped)),
    });
  }

  return points;
}

// ---------------------------------------------------------------------------
// API pública
// ---------------------------------------------------------------------------
export function buildOverviewMock(
  now: Date,
  warehouseId: string = DEFAULT_WAREHOUSE_ID,
): OverviewResponse {
  return {
    warehouseId: warehouseId.length > 0 ? warehouseId : DEFAULT_WAREHOUSE_ID,
    generatedAt: now.toISOString(),
    kpis: buildKpis(now),
    hourlyThroughput: buildHourlyThroughput(now),
  };
}
