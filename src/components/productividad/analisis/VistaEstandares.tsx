"use client";

import { useMemo, useState, useSyncExternalStore } from "react";

import { useAnalisis } from "@/components/productividad/analisis/AnalisisContext";
import {
  CopiarTabla,
  NUM,
  PocasJornadas,
  Segmentado,
  SinJornadas,
  Tarjeta,
} from "@/components/productividad/analisis/comunes";
import { etiquetaMedida, etiquetaPer, fHs, fJ, fN, fP, procSort } from "@/lib/productividad/analisis";
import { group, measureOf, prod, stats, type Estadisticas, type Grupo } from "@/lib/productividad/core";
import { cn } from "@/lib/utils";

/**
 * Vista "Estándares y dotación" (port de `vEstandares` del reporte): estándar por proceso
 * (o proceso y marca) y personas necesarias para un volumen diario.
 */

type Base = "mean" | "p50" | "p75";

const CLAVE_VOLS = "prodcd.vols";
const NF = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
const NF1 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const ETIQUETA_BASE: Record<Base, string> = { mean: "Promedio", p50: "Mediana", p75: "P75 (meta exigente)" };
const OPCIONES_BASE: readonly (readonly [Base, string])[] = [
  ["mean", "Promedio"],
  ["p50", "Mediana"],
  ["p75", "P75 (exigente)"],
];
const OPCIONES_DETALLE: readonly (readonly ["0" | "1", string])[] = [
  ["0", "Por proceso"],
  ["1", "Por proceso y marca"],
];

const CAMPO =
  "h-7 w-[92px] rounded-md border border-border bg-background px-2 text-right text-sm text-foreground outline-none transition-colors duration-150 ease-out placeholder:text-muted-foreground/70 focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/30";

type Vols = Record<string, number>;

function leerVols(): Vols {
  if (typeof window === "undefined") return {};
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(CLAVE_VOLS) ?? "{}");
    if (!raw || typeof raw !== "object") return {};
    const out: Vols = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === "number" && isFinite(v) && v > 0) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}
/* Store mínimo sobre localStorage (por usuario/navegador), seguro para la hidratación. */
const VOLS_VACIO: Vols = {};
let volsCache: Vols | null = null;
const oyentesVols = new Set<() => void>();
function snapshotVols(): Vols {
  if (!volsCache) volsCache = leerVols();
  return volsCache;
}
function suscribirVols(cb: () => void): () => void {
  oyentesVols.add(cb);
  return () => {
    oyentesVols.delete(cb);
  };
}
function setVolsStore(sig: Vols): void {
  volsCache = sig;
  try {
    window.localStorage.setItem(CLAVE_VOLS, JSON.stringify(sig));
  } catch {
    /* sin almacenamiento: se usa solo en la sesión */
  }
  oyentesVols.forEach((f) => f());
}

type FilaStd = {
  k: string;
  p: string;
  b: string;
  a: Grupo;
  st: Estadisticas | null;
  mean: number | null;
  std: number | null;
  realVol: number | null;
};

export function VistaEstandares() {
  const { sel, base, dom, horas, filtrosCalculados: F } = useAnalisis();
  const m = F.measure;
  const per = F.per;
  const porHora = per === "h";
  const refH = horas[1] ?? 8;

  const [basis, setBasis] = useState<Base>("mean");
  const [split, setSplit] = useState(false);
  const vols = useSyncExternalStore(suscribirVols, snapshotVols, () => VOLS_VACIO);

  // Volumen diario real: todas las filas del período (sin importar dedicación) ÷ días con actividad.
  const volumen = useMemo(() => {
    const volG = new Map<string, number>();
    const volDays = new Map<string, Set<string>>();
    for (const b of base) {
      if (F.from && b.d < F.from) continue;
      if (F.to && b.d > F.to) continue;
      if (!F.brands.has(b.m) || !F.procs.has(b.p) || !F.tipos.has(b.tipo) || F.exWeeks.has(b.wk)) continue;
      const k = split ? b.p + "|" + b.m : b.p;
      volG.set(k, (volG.get(k) ?? 0) + measureOf(b, m));
      let s = volDays.get(k);
      if (!s) {
        s = new Set();
        volDays.set(k, s);
      }
      s.add(b.d);
    }
    return { volG, volDays };
  }, [base, F, split, m]);

  const filas = useMemo<FilaStd[]>(() => {
    const g = group(sel.obs, split ? (o) => o.b.p + "|" + o.b.m : (o) => o.b.p);
    const keys = [...g.keys()].sort(
      (a, b) => procSort(a.split("|")[0] ?? "", b.split("|")[0] ?? "") || a.localeCompare(b),
    );
    return keys.map((k) => {
      const a = g.get(k) as Grupo;
      const st = stats(a);
      const mean = prod(a, m);
      const std = basis === "mean" ? mean : basis === "p75" ? (st?.p75 ?? null) : (st?.p50 ?? null);
      const vg = volumen.volG.get(k);
      const nd = volumen.volDays.get(k)?.size ?? 0;
      const [p = k, b = ""] = k.split("|");
      return { k, p, b, a, st, mean, std, realVol: vg && nd ? vg / nd : null };
    });
  }, [sel.obs, split, m, basis, volumen]);

  if (!sel.obs.length) return <SinJornadas />;

  // Personas (y horas) por fila con el volumen cargado o el real.
  let totPers = 0;
  let totHoras = 0;
  const calc = new Map<string, { n: number; horas: number | null } | null>();
  for (const r of filas) {
    const raw = vols[r.k];
    const vol = raw ? raw : r.realVol;
    if (!vol || !r.std) {
      calc.set(r.k, null);
      continue;
    }
    let n = vol / r.std;
    let hs: number | null = null;
    if (porHora) {
      hs = n;
      totHoras += n;
      n = n / refH;
    }
    totPers += Math.ceil(n - 1e-9);
    calc.set(r.k, { n, horas: hs });
  }

  const cambiarVol = (k: string, valor: string) => {
    const sig: Vols = { ...snapshotVols() };
    const v = Number(valor);
    if (valor && isFinite(v) && v > 0) sig[k] = v;
    else delete sig[k];
    setVolsStore(sig);
  };

  const th = "px-2 py-2 font-medium whitespace-nowrap";
  const td = "px-2 py-1.5";

  return (
    <Tarjeta
      titulo="Estándares de productividad"
      hint={`${etiquetaMedida(m)} ${etiquetaPer(per)} · base para planificar dotación`}
      acciones={<CopiarTabla tablaId="tStd" />}
    >
      <div className="mb-3 flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">Estándar a usar</span>
          <Segmentado ariaLabel="Estándar a usar" opciones={OPCIONES_BASE} valor={basis} onChange={setBasis} />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">Detalle</span>
          <Segmentado
            ariaLabel="Detalle"
            opciones={OPCIONES_DETALLE}
            valor={split ? "1" : "0"}
            onChange={(v) => setSplit(v === "1")}
          />
        </div>
        <p className="ml-auto max-w-[520px] text-xs text-muted-foreground">
          Cargá el volumen diario que esperás procesar y la tabla calcula las personas necesarias. Si lo dejás
          vacío usa el volumen diario real del período. El promedio es el más coherente con el volumen total; la
          mediana sirve cuando hay días atípicos.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table id="tStd" className="w-full border-collapse text-sm">
          <thead className="border-b border-border text-xs text-muted-foreground">
            <tr>
              <th className={cn(th, "text-left")}>Proceso</th>
              {split && <th className={cn(th, "text-left")}>Marca</th>}
              <th className={cn(th, "text-right")}>Jornadas</th>
              <th className={cn(th, "text-right")}>Promedio</th>
              <th
                className={cn(th, "text-right")}
                title="Entre paréntesis, el 50% central de la productividad diaria (P25–P75)"
              >
                Mediana (P25–P75)
              </th>
              <th className={cn(th, "text-right text-blue-600 dark:text-blue-400")}>
                Estándar ({ETIQUETA_BASE[basis]})
              </th>
              <th className={cn(th, "text-right")}>Volumen diario real</th>
              <th className={cn(th, "text-right")}>Volumen a planificar</th>
              {porHora && <th className={cn(th, "text-right")}>Horas necesarias</th>}
              <th className={cn(th, "text-right")} title="Personas necesarias por día">
                Personas
              </th>
            </tr>
          </thead>
          <tbody>
            {filas.map((r) => {
              const c = calc.get(r.k) ?? null;
              return (
                <tr
                  key={r.k}
                  className="border-b border-border/60 transition-colors duration-150 ease-out hover:bg-blue-500/5"
                >
                  <td className={cn(td, "text-left font-medium text-foreground")}>
                    {r.p}
                    <PocasJornadas w={r.a.w} />
                  </td>
                  {split && (
                    <td className={cn(td, "text-left")}>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: dom.brandColor[r.b] ?? "#8B5CF6" }}
                        />
                        {r.b}
                      </span>
                    </td>
                  )}
                  <td className={cn(td, NUM, "text-right")}>{fJ(r.a.w)}</td>
                  <td className={cn(td, NUM, "text-right")}>{fP(r.mean, per)}</td>
                  <td className={cn(td, NUM, "text-right")}>
                    {fP(r.st?.p50, per)}{" "}
                    <span className="text-muted-foreground">
                      ({fP(r.st?.p25, per)}–{fP(r.st?.p75, per)})
                    </span>
                  </td>
                  <td className={cn(td, NUM, "text-right text-base font-semibold text-blue-600 dark:text-blue-400")}>
                    {fP(r.std, per)}
                  </td>
                  <td className={cn(td, NUM, "text-right text-muted-foreground")}>{fN(r.realVol)}</td>
                  <td className={cn(td, "text-right")} data-raw={vols[r.k] != null ? String(vols[r.k]) : ""}>
                    <input
                      type="number"
                      min={0}
                      step={10}
                      className={cn(CAMPO, NUM, vols[r.k] != null && "border-violet-500/60 bg-violet-500/5")}
                      value={vols[r.k] ?? ""}
                      placeholder={r.realVol ? String(Math.round(r.realVol)) : ""}
                      aria-label={`Volumen diario para ${r.k.replace("|", " · ")}`}
                      onChange={(e) => cambiarVol(r.k, e.target.value)}
                    />
                  </td>
                  {porHora && (
                    <td
                      className={cn(td, NUM, "text-right")}
                      data-raw={c?.horas != null ? NF1.format(c.horas) : ""}
                    >
                      {c?.horas != null ? fHs(c.horas) : "–"}
                    </td>
                  )}
                  <td
                    className={cn(td, NUM, "text-right text-base font-semibold text-emerald-600 dark:text-emerald-400")}
                    data-raw={c ? NF1.format(c.n) : ""}
                    title={c ? NF1.format(c.n) + " personas antes de redondear" : undefined}
                  >
                    {c ? NF.format(Math.ceil(c.n - 1e-9)) : "–"}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t-2 border-border">
            <tr className="bg-muted/40 font-semibold text-foreground">
              <td className={cn(td, "text-left")} colSpan={split ? 8 : 7}>
                Total por día
              </td>
              {porHora && <td className={cn(td, NUM, "text-right")}>{fHs(totHoras)}</td>}
              <td className={cn(td, NUM, "text-right text-base text-emerald-600 dark:text-emerald-400")}>
                {NF.format(totPers)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        {porHora
          ? `Horas necesarias = volumen diario ÷ estándar por hora. Personas = horas ÷ ${fHs(refH)} productivas de un día de lunes a viernes, redondeado hacia arriba.`
          : "Personas = volumen diario ÷ estándar, redondeado hacia arriba."}{" "}
        Cuenta solo tiempo productivo en cada proceso: no incluye ausentismo, tareas indirectas ni picos dentro del
        día.
      </p>
    </Tarjeta>
  );
}
