"use client";

import { useMemo } from "react";
import { Boxes, CalendarCheck, DatabaseZap, Tags, Users } from "lucide-react";
import { KpiCard } from "@/components/kpis/KpiCard";
import { ErrorCarga } from "@/components/noecom/Estados";
import { TablaContenedor, Th } from "@/components/noecom/TablaMetricas";
import { CoberturaProductividadSkeleton } from "@/components/productividad/ProductividadSkeletons";
import { useCoberturaProductividad, useEstadoProductividad } from "@/hooks/queries/useProductividad";
import { useSesion } from "@/hooks/queries/useSesion";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { FilaCobertura } from "@/schemas/productividad/productividad";

const NUM = "font-mono tabular-nums tracking-tight";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** 'YYYY-MM' → 'nov 2026'. */
function etiquetaMes(mes: string): { mes: string; anio: string } {
  const [a, m] = mes.split("-");
  return { mes: MESES[Number(m) - 1] ?? m ?? "??", anio: a ?? "" };
}

type Origen = FilaCobertura["origen"];

const ORIGEN: Record<Origen, { texto: string; chip: string; celda: string }> = {
  wms: {
    texto: "WMS",
    chip: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
    celda: "bg-blue-500/[0.05]",
  },
  excel: {
    texto: "Excel",
    chip: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300",
    celda: "bg-violet-500/[0.06]",
  },
  mixto: {
    texto: "Mixto",
    chip: "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
    celda: "bg-amber-500/[0.06]",
  },
};

function ChipOrigen({ origen }: { origen: Origen }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded border px-1 py-px text-[10px] font-semibold leading-none tracking-wide uppercase",
        ORIGEN[origen].chip
      )}
    >
      {ORIGEN[origen].texto}
    </span>
  );
}

type FilaMarca = {
  marcaId: string;
  nombre: string;
  porMes: Map<string, FilaCobertura>;
  jornadas: number;
};

/**
 * Cobertura de los datos cargados: una fila por marca, una columna por mes
 * (jornadas = pares usuario-fecha; abajo, cantidad de procesos y origen).
 * `acciones` se muestra en el encabezado de la tabla (p. ej. "Importar Excel histórico").
 */
export function CoberturaProductividad({ acciones }: { acciones?: React.ReactNode }) {
  const cobertura = useCoberturaProductividad();
  const estadoQ = useEstadoProductividad();
  const sesion = useSesion();

  const nombres = useMemo(() => {
    const m = new Map<string, string>();
    for (const marca of sesion.data?.marcas ?? []) m.set(marca.id, marca.nombre);
    return m;
  }, [sesion.data?.marcas]);

  const datos = cobertura.data;

  const { meses, filas, totales } = useMemo(() => {
    const porMarca = new Map<string, FilaMarca>();
    const setMeses = new Set<string>();
    let jornadas = 0;
    let unidades = 0;
    for (const f of datos?.filas ?? []) {
      setMeses.add(f.mes);
      jornadas += f.jornadas;
      unidades += f.unidades;
      let fila = porMarca.get(f.marcaId);
      if (!fila) {
        fila = {
          marcaId: f.marcaId,
          nombre: nombres.get(f.marcaId) ?? `Marca ${f.marcaId.slice(0, 8)}`,
          porMes: new Map(),
          jornadas: 0,
        };
        porMarca.set(f.marcaId, fila);
      }
      fila.porMes.set(f.mes, f);
      fila.jornadas += f.jornadas;
    }
    return {
      meses: [...setMeses].sort(),
      filas: [...porMarca.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es-AR")),
      totales: { jornadas, unidades, marcas: porMarca.size },
    };
  }, [datos?.filas, nombres]);

  if (cobertura.isPending) return <CoberturaProductividadSkeleton />;
  if (!datos) {
    return (
      <ErrorCarga
        error={cobertura.error ?? new Error("Sin datos")}
        onReintentar={() => void cobertura.refetch()}
        reintentando={cobertura.isFetching}
        titulo="No se pudo cargar la cobertura de Productividad del CD"
      />
    );
  }

  const estado = estadoQ.data ?? null;
  const pendientes = estado?.pendientes.length ?? 0;
  const atenuado = cobertura.isPlaceholderData && "opacity-60";

  return (
    <div className="flex flex-col gap-6">
      {cobertura.isError && (
        <ErrorCarga
          error={cobertura.error}
          onReintentar={() => void cobertura.refetch()}
          reintentando={cobertura.isFetching}
        />
      )}

      <div
        className={cn(
          "grid grid-cols-1 gap-4 transition-opacity duration-150 ease-out sm:grid-cols-2 xl:grid-cols-4",
          atenuado
        )}
      >
        <KpiCard
          title="Días cargados"
          value={estado ? fmtEntero.format(estado.diasCargados) : "—"}
          unit="días"
          icon={CalendarCheck}
          status={estado === null ? "neutral" : pendientes === 0 ? "optimal" : pendientes <= 3 ? "warning" : "critical"}
          detalle={
            estado === null
              ? undefined
              : pendientes === 0
                ? "al día"
                : `${fmtEntero.format(pendientes)} pendientes`
          }
        />
        <KpiCard
          title="Jornadas"
          value={fmtEntero.format(totales.jornadas)}
          unit="usuario-día"
          icon={Users}
        />
        <KpiCard title="Unidades" value={fmtEntero.format(totales.unidades)} icon={Boxes} />
        <KpiCard title="Marcas con datos" value={fmtEntero.format(totales.marcas)} icon={Tags} />
      </div>

      <TablaContenedor
        titulo="Cobertura por marca y mes"
        acento="violet"
        acciones={acciones}
        descripcion={
          <>
            Jornadas (usuario-día) por mes; abajo, procesos distintos y origen:{" "}
            <ChipOrigen origen="wms" /> <ChipOrigen origen="excel" /> <ChipOrigen origen="mixto" />
          </>
        }
      >
        {filas.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
            <div className="rounded-xl bg-violet-500/10 p-3 text-violet-600 dark:text-violet-400">
              <DatabaseZap className="h-6 w-6" strokeWidth={1.75} aria-hidden />
            </div>
            <p className="max-w-md text-sm font-medium text-foreground">
              Todavía no hay productividad cargada para esta selección.
            </p>
            <p className="max-w-md text-sm text-muted-foreground">
              {estado?.puedeActualizar
                ? "Usá «Actualizar» para traer del WMS los días cerrados pendientes, o importá el Excel histórico para cargar los meses anteriores."
                : "Cuando alguien con permiso de actualización traiga los días del WMS o importe el Excel histórico, la cobertura va a aparecer acá."}
            </p>
          </div>
        ) : (
          <table
            className={cn(
              "w-full border-collapse text-sm transition-opacity duration-150 ease-out",
              atenuado
            )}
            style={{ minWidth: `${220 + meses.length * 96}px` }}
          >
            <thead>
              <tr>
                <Th className="sticky left-0 z-10 bg-card">Marca</Th>
                {meses.map((m) => {
                  const e = etiquetaMes(m);
                  return (
                    <Th key={m} numerico>
                      {e.mes} <span className={cn(NUM, "font-medium")}>{e.anio}</span>
                    </Th>
                  );
                })}
                <Th numerico>Total</Th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr
                  key={f.marcaId}
                  className="border-b border-border/60 last:border-b-0 hover:bg-violet-500/[0.03]"
                >
                  <th
                    scope="row"
                    className="sticky left-0 z-10 max-w-[220px] truncate bg-card px-3 py-2 text-left font-semibold text-foreground"
                    title={f.nombre}
                  >
                    {f.nombre}
                  </th>
                  {meses.map((m) => {
                    const c = f.porMes.get(m);
                    if (!c) {
                      return (
                        <td key={m} className="px-3 py-2 text-right align-top text-muted-foreground/50">
                          —
                        </td>
                      );
                    }
                    return (
                      <td
                        key={m}
                        className={cn("px-3 py-2 text-right align-top", ORIGEN[c.origen].celda)}
                        title={`${fmtEntero.format(c.dias)} días · ${fmtEntero.format(c.unidades)} unidades`}
                      >
                        <div className={cn(NUM, "text-base font-bold leading-tight text-foreground")}>
                          {fmtEntero.format(c.jornadas)}
                        </div>
                        <div className="mt-0.5 flex items-center justify-end gap-1">
                          <span className={cn(NUM, "text-[11px] text-muted-foreground")}>
                            {fmtEntero.format(c.procesos)} proc.
                          </span>
                          <ChipOrigen origen={c.origen} />
                        </div>
                      </td>
                    );
                  })}
                  <td
                    className={cn(
                      NUM,
                      "px-3 py-2 text-right align-top text-base font-bold text-violet-600 dark:text-violet-400"
                    )}
                  >
                    {fmtEntero.format(f.jornadas)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TablaContenedor>
    </div>
  );
}
