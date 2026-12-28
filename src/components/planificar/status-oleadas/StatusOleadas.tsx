"use client";

import { useDeferredValue, useId, useMemo, useState } from "react";
import { ChevronsDownUp, ChevronsUpDown, PackageCheck, PackageOpen, RefreshCw, TriangleAlert, Waves } from "lucide-react";
import { Aviso, BOTON_SECUNDARIO } from "@/components/admin/primitivas";
import { KpiCard } from "@/components/kpis/KpiCard";
import { BusquedaFiltro, CAMPO_CLASS, EtiquetaFiltro, MostrarMas, PanelFiltros } from "@/components/noecom/controles";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import { TablaContenedor } from "@/components/noecom/TablaMetricas";
import { useAhora } from "@/components/planificar/CabeceraLectura";
import { entero, haceTexto, NUM, TONO } from "@/components/planificar/comunes";
import { diasEntre } from "@/components/planificar/pickers/comunes";
import { ESTILO_ESTADO_OLEADA } from "@/components/planificar/status-oleadas/comunes";
import { ResultadosOleadasSkeleton } from "@/components/planificar/status-oleadas/StatusOleadasSkeleton";
import { TablaOleadas } from "@/components/planificar/status-oleadas/TablaOleadas";
import { useStatusOleadas } from "@/hooks/queries/useStatusOleadas";
import { porcentaje, sumar } from "@/lib/planificacion/statusOleadasReglas";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { cn } from "@/lib/utils";
import {
  AYUDA_ESTADO_OLEADA,
  ESTADOS_OLEADA,
  ETIQUETA_ESTADO_OLEADA,
  ETIQUETA_TIPO_OLEADA,
  MAX_DIAS_STATUS_OLEADAS,
  TipoOleadaSchema,
  type EstadoOleada,
  type Oleada,
  type TipoOleada,
} from "@/schemas/planificacion/statusOleadas";

const PASO = 100;
const SIN_OLEADAS: readonly Oleada[] = [];

/** Minúsculas y sin acentos. */
const normalizar = (s: string): string =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

function problemaDeRango(desde: string, hasta: string): string | null {
  if (desde === "" || hasta === "") return "Elegí las dos fechas.";
  if (desde > hasta) return "La fecha desde no puede ser posterior a la fecha hasta.";
  if (diasEntre(desde, hasta) > MAX_DIAS_STATUS_OLEADAS) return `El rango puede tener hasta ${MAX_DIAS_STATUS_OLEADAS} días.`;
  return null;
}

function Chip({
  activo,
  onClick,
  claseActivo,
  punto,
  cantidad,
  title,
  children,
}: {
  activo: boolean;
  onClick: () => void;
  claseActivo: string;
  punto?: string;
  cantidad?: number;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      title={title}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-semibold whitespace-nowrap transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40",
        activo ? cn(claseActivo, "ring-1 ring-current") : "border-border bg-background text-foreground",
        !activo && cantidad === 0 && "opacity-50"
      )}
    >
      {punto && <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", punto)} />}
      {children}
      {cantidad !== undefined && <span className={cn(NUM, "text-xs")}>{entero(cantidad)}</span>}
    </button>
  );
}

function Actualizado({
  leidoEn,
  leyendo,
  deshabilitado,
  onActualizar,
}: {
  leidoEn: string | undefined;
  leyendo: boolean;
  deshabilitado: boolean;
  onActualizar: () => void;
}) {
  const ahora = useAhora(30_000);
  return (
    <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
      {leidoEn !== undefined && (
        <span className="text-xs text-muted-foreground">
          Actualizado <span className={NUM}>{haceTexto(leidoEn, ahora)}</span>
        </span>
      )}
      <button
        type="button"
        onClick={onActualizar}
        disabled={leyendo || deshabilitado}
        aria-busy={leyendo}
        className={BOTON_SECUNDARIO}
      >
        <RefreshCw aria-hidden className={cn("h-4 w-4 text-blue-500", leyendo && "animate-spin")} strokeWidth={1.75} />
        Actualizar
      </button>
    </div>
  );
}

function Kpis({ oleadas }: { oleadas: readonly Oleada[] }) {
  const total = useMemo(() => sumar(oleadas), [oleadas]);
  const abiertas = oleadas.filter((o) => o.estado !== "terminada" && o.estado !== "cerrada_con_faltante").length;
  const picking = porcentaje(total.pickeadas, total.requeridas);
  const separacion = porcentaje(total.separadas, total.pickeadas);
  const falta = Math.max(0, total.requeridas - total.pickeadas);
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard
        title="Oleadas"
        value={entero(oleadas.length)}
        detalle={`${entero(abiertas)} ${abiertas === 1 ? "abierta" : "abiertas"}`}
        icon={Waves}
      />
      <KpiCard
        title="Picking"
        value={picking ?? "—"}
        unit={picking === null ? undefined : "%"}
        detalle={`${entero(total.pickeadas)} de ${entero(total.requeridas)} u.`}
        icon={PackageOpen}
        status={picking === 100 ? "optimal" : "neutral"}
      />
      <KpiCard
        title="Separación"
        value={separacion ?? "—"}
        unit={separacion === null ? undefined : "%"}
        detalle={`${entero(total.separadas)} de ${entero(total.pickeadas)} u. pickeadas`}
        icon={PackageCheck}
        status={separacion === 100 ? "optimal" : "trend"}
      />
      <KpiCard
        title="Falta pickear"
        value={entero(falta)}
        unit="u."
        detalle={`de ${entero(total.requeridas)} u. requeridas`}
        icon={TriangleAlert}
        status={falta > 0 ? "critical" : "optimal"}
      />
    </div>
  );
}

/** Planeamiento › Status de oleadas: avance de picking y separación por oleada y piso, en vivo del WMS. */
export function StatusOleadas() {
  const idDesde = useId();
  const idHasta = useId();
  const idProblema = useId();
  const [rango, setRango] = useState(() => {
    const hoy = hoyArgentina();
    return { desde: hoy, hasta: hoy };
  });
  const [tipo, setTipo] = useState<TipoOleada | null>(null);
  const [estado, setEstado] = useState<EstadoOleada | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [abiertas, setAbiertas] = useState<ReadonlySet<number>>(() => new Set());
  const busquedaDiferida = useDeferredValue(busqueda);

  const { desde, hasta } = rango;
  const problema = problemaDeRango(desde, hasta);
  const { data, isError, error, refetch, isFetching, isPlaceholderData } = useStatusOleadas(desde, hasta, problema === null);

  const oleadas = data?.oleadas ?? SIN_OLEADAS;
  const conTipos = (data?.tipos.length ?? 0) > 1;
  const tipoActivo = conTipos ? tipo : null;

  /** Tipo y búsqueda: base de las cantidades por estado. */
  const base = useMemo(() => {
    const q = normalizar(busquedaDiferida);
    return oleadas.filter(
      (o) => (tipoActivo === null || o.tipo === tipoActivo) && (q === "" || normalizar(o.nombre).includes(q))
    );
  }, [oleadas, tipoActivo, busquedaDiferida]);

  const cantidades = useMemo(() => {
    const m = new Map<EstadoOleada, number>();
    for (const o of base) m.set(o.estado, (m.get(o.estado) ?? 0) + 1);
    return m;
  }, [base]);

  const filtradas = useMemo(() => (estado === null ? base : base.filter((o) => o.estado === estado)), [base, estado]);

  // Paginación en el cliente: vuelve a 100 cuando cambian los filtros.
  const firma = JSON.stringify([desde, hasta, tipoActivo, estado, busquedaDiferida]);
  const [pagina, setPagina] = useState({ firma, n: PASO });
  const visibles = pagina.firma === firma ? pagina.n : PASO;
  const enPantalla = filtradas.slice(0, visibles);
  const todasAbiertas = enPantalla.every((o) => abiertas.has(o.pickingId));

  const alternar = (pickingId: number) =>
    setAbiertas((previas) => {
      const s = new Set(previas);
      if (!s.delete(pickingId)) s.add(pickingId);
      return s;
    });

  /** Solo actúa sobre las oleadas en pantalla. */
  const alternarTodas = () => {
    const s = new Set(abiertas);
    for (const { pickingId } of enPantalla) {
      if (todasAbiertas) s.delete(pickingId);
      else s.add(pickingId);
    }
    setAbiertas(s);
  };

  const hayFiltros = tipoActivo !== null || estado !== null || busqueda !== "";
  const limpiar = () => {
    setTipo(null);
    setEstado(null);
    setBusqueda("");
  };

  const claseFecha = cn(CAMPO_CLASS, NUM, problema !== null && "border-amber-500");

  return (
    <div className="flex flex-col gap-6">
      <PanelFiltros>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <EtiquetaFiltro htmlFor={idDesde}>Desde</EtiquetaFiltro>
            <input
              id={idDesde}
              type="date"
              value={desde}
              onChange={(e) => setRango((r) => ({ ...r, desde: e.target.value }))}
              aria-invalid={problema !== null}
              aria-describedby={problema !== null ? idProblema : undefined}
              className={claseFecha}
            />
          </div>
          <div className="flex flex-col gap-1">
            <EtiquetaFiltro htmlFor={idHasta}>Hasta</EtiquetaFiltro>
            <input
              id={idHasta}
              type="date"
              value={hasta}
              onChange={(e) => setRango((r) => ({ ...r, hasta: e.target.value }))}
              aria-invalid={problema !== null}
              aria-describedby={problema !== null ? idProblema : undefined}
              className={claseFecha}
            />
          </div>
          <BusquedaFiltro
            etiqueta="Buscar"
            valor={busqueda}
            onCambiar={setBusqueda}
            placeholder="Nombre de la oleada…"
            className="w-full sm:w-64"
          />
          <Actualizado
            leidoEn={data?.leidoEn}
            leyendo={isFetching}
            deshabilitado={problema !== null}
            onActualizar={() => void refetch()}
          />
        </div>

        {problema !== null && (
          <Aviso id={idProblema} tono="amber" role="alert">
            {problema}
          </Aviso>
        )}

        {conTipos && (
          <div role="group" aria-label="Tipo de oleada" className="flex flex-wrap gap-2">
            <Chip activo={tipo === null} onClick={() => setTipo(null)} claseActivo={TONO.blue}>
              Todas
            </Chip>
            {TipoOleadaSchema.options.map((t) => (
              <Chip key={t} activo={tipo === t} onClick={() => setTipo(t)} claseActivo={t === "ecom" ? TONO.violet : TONO.emerald}>
                {ETIQUETA_TIPO_OLEADA[t]}
              </Chip>
            ))}
          </div>
        )}

        {data && (
          <div role="group" aria-label="Estado de la oleada" className="flex flex-wrap gap-2">
            <Chip activo={estado === null} onClick={() => setEstado(null)} claseActivo={TONO.blue} cantidad={base.length}>
              Todos
            </Chip>
            {ESTADOS_OLEADA.map((e) => (
              <Chip
                key={e}
                activo={estado === e}
                onClick={() => setEstado(estado === e ? null : e)}
                claseActivo={ESTILO_ESTADO_OLEADA[e].clase}
                punto={ESTILO_ESTADO_OLEADA[e].punto}
                cantidad={cantidades.get(e) ?? 0}
                title={AYUDA_ESTADO_OLEADA[e]}
              >
                {ETIQUETA_ESTADO_OLEADA[e]}
              </Chip>
            ))}
          </div>
        )}
      </PanelFiltros>

      {isError && (
        <ErrorCarga
          error={error}
          onReintentar={() => void refetch()}
          reintentando={isFetching}
          titulo={data ? "No se pudo actualizar: se muestra la última lectura" : "No se pudieron cargar las oleadas"}
        />
      )}

      {!data && !isError && problema === null && <ResultadosOleadasSkeleton />}

      {data && (
        <>
          <Kpis oleadas={filtradas} />

          <TablaContenedor
            titulo="Oleadas"
            descripcion={
              <>
                <span className={cn(NUM, "font-semibold text-foreground")}>{entero(filtradas.length)}</span>{" "}
                {filtradas.length === 1 ? "oleada" : "oleadas"}. Tocá una para ver el avance por piso.
              </>
            }
            acciones={
              filtradas.length > 0 && (
                <button type="button" onClick={alternarTodas} className={cn(BOTON_SECUNDARIO, "h-8 px-3")}>
                  {todasAbiertas ? (
                    <ChevronsDownUp aria-hidden className="h-4 w-4 text-blue-500" strokeWidth={1.75} />
                  ) : (
                    <ChevronsUpDown aria-hidden className="h-4 w-4 text-blue-500" strokeWidth={1.75} />
                  )}
                  {todasAbiertas ? "Plegar todo" : "Desplegar todo"}
                </button>
              )
            }
          >
            {filtradas.length === 0 ? (
              <EstadoVacio
                mensaje={hayFiltros ? "No hay oleadas con estos filtros." : "No hay oleadas en estas fechas."}
                onLimpiar={hayFiltros ? limpiar : undefined}
              />
            ) : (
              <>
                <TablaOleadas
                  oleadas={enPantalla}
                  abiertas={abiertas}
                  onAlternar={alternar}
                  conFecha={desde !== hasta || isPlaceholderData}
                  atenuada={isPlaceholderData || busqueda !== busquedaDiferida}
                />
                <MostrarMas
                  visibles={enPantalla.length}
                  total={filtradas.length}
                  paso={PASO}
                  onMostrarMas={() => setPagina({ firma, n: visibles + PASO })}
                />
              </>
            )}
          </TablaContenedor>
        </>
      )}
    </div>
  );
}
