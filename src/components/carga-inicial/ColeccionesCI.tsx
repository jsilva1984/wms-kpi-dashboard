"use client";

import { Fragment, useMemo, useState } from "react";
import { ChevronRight, Clock, Layers, SearchX } from "lucide-react";
import { ColeccionesCISkeleton } from "@/components/carga-inicial/CargaInicialSkeletons";
import {
  compararCurvas,
  comparar,
  consolidarMarcaCurva,
  desglosePorGrupo,
  entero,
  NUM,
  opcionesDe,
  sumar,
  type FilaBase,
  type MetricasCI,
} from "@/components/carga-inicial/comunes";
import {
  CeldasCI,
  Completitud,
  DesgloseGrupo,
  ThCI,
  VacioCI,
} from "@/components/carga-inicial/PartesCI";
import { BotonLimpiar, PanelFiltros, SelectFiltro } from "@/components/noecom/controles";
import { ErrorCarga } from "@/components/noecom/Estados";
import { FILA_CLASS, TABLA_CLASS, Th } from "@/components/noecom/TablaMetricas";
import { useColeccionesCI } from "@/hooks/queries/useCargaInicial";
import { fmtFechaHora } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ColeccionesResponse, FilaColeccion } from "@/schemas/carga-inicial/carga-inicial";

/** Columnas de la tabla de una colección: Marca, Curva + 5 métricas (sin Pendientes). */
const COLUMNAS = 7;

type Coleccion = {
  nombre: string;
  filas: FilaColeccion[];
  total: MetricasCI;
  marcas: string[];
  curvas: string[];
};

function agruparColecciones(filas: readonly FilaColeccion[]): Coleccion[] {
  const mapa = new Map<string, FilaColeccion[]>();
  for (const f of filas) {
    const lista = mapa.get(f.coleccion);
    if (lista) lista.push(f);
    else mapa.set(f.coleccion, [f]);
  }
  return [...mapa.entries()]
    .map(([nombre, fs]) => ({
      nombre,
      filas: fs,
      total: sumar(fs),
      marcas: [...new Set(fs.map((f) => f.marca))].sort(comparar),
      curvas: [...new Set(fs.map((f) => f.curva))].sort(compararCurvas),
    }))
    .sort((a, b) => b.total.pedidas - a.total.pedidas || comparar(a.nombre, b.nombre));
}

/* ---------------- Componente ---------------- */

/** Status Carga Inicial · Colecciones: avance por colección (artículos master). */
export function ColeccionesCI() {
  const { data, isPending, isError, error, refetch, isFetching } = useColeccionesCI();

  if (isPending) return <ColeccionesCISkeleton />;
  if (!data) {
    return (
      <ErrorCarga
        error={error ?? new Error("No se recibieron datos.")}
        onReintentar={() => void refetch()}
        reintentando={isFetching}
        titulo="No se pudieron cargar las Colecciones"
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {isError && (
        <ErrorCarga error={error} onReintentar={() => void refetch()} reintentando={isFetching} />
      )}
      <Tablero datos={data} />
    </div>
  );
}

function Tablero({ datos }: { datos: ColeccionesResponse }) {
  const { filas, articulosPorColeccion } = datos;

  const [coleccion, setColeccion] = useState("");
  const [marca, setMarca] = useState("");
  const [temporada, setTemporada] = useState("");
  const [grupo, setGrupo] = useState("");
  /** `<colección>\0<marca>\0<curva>` expandida (una sola en toda la pantalla). */
  const [expandida, setExpandida] = useState<string | null>(null);

  const opciones = useMemo(
    () => ({
      colecciones: opcionesDe(filas.map((f) => f.coleccion)),
      marcas: opcionesDe(filas.map((f) => f.marca)),
      temporadas: opcionesDe(filas.map((f) => f.temporada)),
      grupos: opcionesDe(filas.map((f) => f.grupo)),
    }),
    [filas]
  );

  const filtradas = useMemo(
    () =>
      filas.filter(
        (f) =>
          (coleccion === "" || f.coleccion === coleccion) &&
          (marca === "" || f.marca === marca) &&
          (temporada === "" || f.temporada === temporada) &&
          (grupo === "" || f.grupo === grupo)
      ),
    [filas, coleccion, marca, temporada, grupo]
  );

  const colecciones = useMemo(() => agruparColecciones(filtradas), [filtradas]);
  const total = useMemo(() => sumar(filtradas), [filtradas]);

  const hayFiltros = coleccion !== "" || marca !== "" || temporada !== "" || grupo !== "";
  const limpiar = () => {
    setColeccion("");
    setMarca("");
    setTemporada("");
    setGrupo("");
  };

  return (
    <div className="flex flex-col gap-6">
      <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
        <Clock aria-hidden className="h-4 w-4 text-amber-500" strokeWidth={1.75} />
        Última actualización:{" "}
        <span className={cn(NUM, "font-semibold text-foreground")}>
          {datos.actualizadoEn ? fmtFechaHora.format(new Date(datos.actualizadoEn)) : "—"}
        </span>
      </p>

      <PanelFiltros>
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <SelectFiltro
            etiqueta="Colección"
            valor={coleccion}
            onCambiar={setColeccion}
            opciones={opciones.colecciones}
            textoTodos="TODAS"
          />
          <SelectFiltro
            etiqueta="Marca"
            valor={marca}
            onCambiar={setMarca}
            opciones={opciones.marcas}
            textoTodos="TODAS"
          />
          <SelectFiltro
            etiqueta="Temporada"
            valor={temporada}
            onCambiar={setTemporada}
            opciones={opciones.temporadas}
            textoTodos="TODAS"
          />
          <SelectFiltro
            etiqueta="Grupo"
            valor={grupo}
            onCambiar={setGrupo}
            opciones={opciones.grupos}
            textoTodos="TODAS"
          />
          <BotonLimpiar onClick={limpiar} disabled={!hayFiltros} />
        </div>
      </PanelFiltros>

      <SubtotalGeneral total={total} colecciones={colecciones.length} />

      {colecciones.length === 0 ? (
        <section className="rounded-xl border border-border/70 border-t-2 border-t-amber-500 bg-card">
          {hayFiltros ? (
            <VacioCI icono={SearchX} mensaje="No hay coincidencias con estos filtros" onLimpiar={limpiar} />
          ) : (
            <VacioCI
              icono={Layers}
              mensaje="Registrá artículos master en Carga Datos y actualizá la Carga Inicial."
            />
          )}
        </section>
      ) : (
        colecciones.map((c) => (
          <TarjetaColeccion
            key={c.nombre}
            coleccion={c}
            articulos={articulosPorColeccion[c.nombre] ?? 0}
            expandida={expandida}
            onAlternar={(clave) => setExpandida((prev) => (prev === clave ? null : clave))}
          />
        ))
      )}
    </div>
  );
}

/* ---------------- Subtotal general ---------------- */

function SubtotalGeneral({ total, colecciones }: { total: MetricasCI; colecciones: number }) {
  const items: { etiqueta: string; valor: string; clase: string }[] = [
    { etiqueta: "Pedidas", valor: entero(total.pedidas), clase: "text-blue-600 dark:text-blue-400" },
    {
      etiqueta: "Distribuidas",
      valor: entero(total.distribuidas),
      clase: "text-emerald-600 dark:text-emerald-400",
    },
    { etiqueta: "A Repartir", valor: entero(total.aRepartir), clase: "font-bold text-amber-600 dark:text-amber-400" },
    { etiqueta: "En Stock", valor: entero(total.stock), clase: "text-violet-600 dark:text-violet-400" },
  ];
  return (
    <section
      aria-label="Subtotal general"
      className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-xl border border-blue-500/30 border-l-4 border-l-blue-500 bg-blue-500/[0.06] px-5 py-3"
    >
      <div className="flex flex-col">
        <span className="text-xs font-bold tracking-wide text-blue-700 uppercase dark:text-blue-300">
          Subtotal general
        </span>
        <span className="text-xs text-muted-foreground">
          <span className={NUM}>{entero(colecciones)}</span>{" "}
          {colecciones === 1 ? "colección" : "colecciones"}
        </span>
      </div>
      {items.map((it) => (
        <div key={it.etiqueta} className="flex flex-col">
          <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            {it.etiqueta}
          </span>
          <span className={cn(NUM, "text-lg font-semibold", it.clase)}>{it.valor}</span>
        </div>
      ))}
      <div className="flex flex-col">
        <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
          Completitud
        </span>
        <span className="text-lg">
          <Completitud m={total} />
        </span>
      </div>
    </section>
  );
}

/* ---------------- Tarjeta por colección ---------------- */

function Chip({ children, tono }: { children: React.ReactNode; tono: "blue" | "violet" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold",
        tono === "blue"
          ? "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300"
          : "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300"
      )}
    >
      {children}
    </span>
  );
}

function TarjetaColeccion({
  coleccion: c,
  articulos,
  expandida,
  onAlternar,
}: {
  coleccion: Coleccion;
  articulos: number;
  expandida: string | null;
  onAlternar: (clave: string) => void;
}) {
  const filasBase: readonly FilaBase[] = c.filas;
  const consolidado = useMemo(() => consolidarMarcaCurva(filasBase), [filasBase]);

  return (
    <section className="rounded-xl border border-border/70 border-t-2 border-t-amber-500 bg-card shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="text-base font-semibold tracking-tight text-foreground">{c.nombre}</h2>
            <span className="text-xs text-muted-foreground">
              <span className={cn(NUM, "font-semibold text-amber-600 dark:text-amber-400")}>
                {entero(articulos)}
              </span>{" "}
              {articulos === 1 ? "artículo master" : "artículos master"}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {c.marcas.map((m) => (
              <Chip key={`m-${m}`} tono="blue">
                {m}
              </Chip>
            ))}
            {c.curvas.map((cv) => (
              <Chip key={`c-${cv}`} tono="violet">
                {cv}
              </Chip>
            ))}
          </div>
        </div>
      </div>
      <div className="overflow-x-auto border-t border-border/70">
        <table className={TABLA_CLASS}>
          <thead>
            <tr>
              <Th className="w-40">Marca</Th>
              <Th>Curva</Th>
              <ThCI conPendientes={false} />
            </tr>
          </thead>
          <tbody>
            {consolidado.map((mc) => {
              const clave = `${c.nombre}\u0000${mc.clave}`;
              const abierta = expandida === clave;
              return (
                <Fragment key={mc.clave}>
                  <tr className={cn(FILA_CLASS, abierta && "bg-violet-500/[0.06] hover:bg-violet-500/[0.08]")}>
                    <td className="whitespace-nowrap px-3 py-2 text-foreground">{mc.marca}</td>
                    <th scope="row" className="px-3 py-2 text-left font-normal">
                      <button
                        type="button"
                        aria-expanded={abierta}
                        onClick={() => onAlternar(clave)}
                        className="inline-flex items-center gap-1.5 rounded-md py-0.5 pr-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                      >
                        <ChevronRight
                          aria-hidden
                          strokeWidth={1.75}
                          className={cn(
                            "h-4 w-4 shrink-0 text-violet-500 transition-transform duration-150 ease-out",
                            abierta && "rotate-90"
                          )}
                        />
                        <span className={cn("text-foreground", abierta && "font-semibold")}>{mc.curva}</span>
                      </button>
                    </th>
                    <CeldasCI m={mc} conPendientes={false} />
                  </tr>
                  {abierta && (
                    <tr className="border-b border-border/60">
                      <td colSpan={COLUMNAS} className="bg-muted/20 px-3 py-3">
                        <DesgloseGrupo
                          grupos={desglosePorGrupo(filasBase, mc.marca, mc.curva)}
                          conPendientes={false}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-amber-500/40 bg-amber-500/[0.06] font-semibold">
              <th scope="row" colSpan={2} className="px-3 py-2.5 text-left">
                <span className="text-xs font-bold tracking-wide text-amber-700 uppercase dark:text-amber-300">
                  Total {c.nombre}
                </span>
              </th>
              <CeldasCI m={c.total} conPendientes={false} conBarra={false} className="py-2.5" />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
