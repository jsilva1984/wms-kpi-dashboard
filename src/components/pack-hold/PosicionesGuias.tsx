"use client";

import { Fragment, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Boxes, ChevronDown, Clock, MapPin, MapPinCheck, MapPinOff, PackageCheck, RefreshCw, Unlock } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, Confirmacion, INPUT_CLASS } from "@/components/admin/primitivas";
import { BotonExportar } from "@/components/expedicion/compartidosHistorico";
import { BOTON_ROSE_SUAVE, ETIQUETA, NUM, TARJETA } from "@/components/expedicion/comunes";
import { KpiCard } from "@/components/kpis/KpiCard";
import {
  BotonLimpiar,
  BusquedaFiltro,
  EtiquetaFiltro,
  MostrarMas,
  PanelFiltros,
  SelectFiltro,
} from "@/components/noecom/controles";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import { FILA_CLASS, TABLA_CLASS, Th } from "@/components/noecom/TablaMetricas";
import { PackHoldSkeleton } from "@/components/pack-hold/PackHoldSkeleton";
import { fechaHora, haceTexto, PILL, TONO } from "@/components/planificar/comunes";
import { resultadoIncierto } from "@/hooks/queries/useHojasRuta";
import {
  useActualizarAlAbrir,
  useActualizarPackHold,
  useDetalleGuia,
  useGuiasPackHold,
  useLiberar,
  useUbicar,
} from "@/hooks/queries/usePackHold";
import { fmtEntero } from "@/lib/format";
import {
  diaArchivo,
  ETIQUETA_ESTADO_GUIA,
  excelGuias,
  filtrarGuias,
  FILTROS_GUIAS_VACIOS,
  resumirGuias,
  type FiltrosGuias,
} from "@/lib/pack-hold/vista";
import { cn } from "@/lib/utils";
import {
  EstadoGuiaSchema,
  UbicarBodySchema,
  type DetalleGuia,
  type Guia,
  type GuiasResponse,
} from "@/schemas/pack-hold/packHold";

const PASO = 100;
const COLUMNAS = 8;
const POSICIONES_A_LA_VISTA = 3;
const TD = "px-3 py-2.5 align-top";
const OPCIONES_ESTADO = EstadoGuiaSchema.options.map((e) => ({ valor: e, etiqueta: ETIQUETA_ESTADO_GUIA[e] }));

interface Mensaje {
  tono: "emerald" | "amber" | "rose";
  texto: string;
}

const Num = ({ children }: { children: number }) => (
  <span className={cn(NUM, "font-semibold")}>{fmtEntero.format(children)}</span>
);

/* ---------------- Lectura del WMS ---------------- */

function LecturaWms({ datos, leidoEn }: { datos: GuiasResponse; leidoEn: number }) {
  const alAbrir = useActualizarAlAbrir();
  const actualizar = useActualizarPackHold();
  const leyendo = alAbrir.actualizando || actualizar.isPending;
  const r = actualizar.data;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
          <Clock aria-hidden className="h-4 w-4 text-violet-500" strokeWidth={1.75} />
          {leyendo ? (
            "Leyendo el WMS…"
          ) : datos.actualizadoEn ? (
            <>
              WMS leído{" "}
              <span className={cn(NUM, "font-semibold text-foreground")}>{haceTexto(datos.actualizadoEn, leidoEn)}</span>
            </>
          ) : (
            "Todavía no se leyó el WMS"
          )}
        </p>
        {datos.puedeActualizar && (
          <button
            type="button"
            onClick={() => actualizar.mutate()}
            disabled={leyendo}
            aria-busy={leyendo}
            className={BOTON_PRIMARIO}
          >
            <RefreshCw aria-hidden className={cn("h-4 w-4", leyendo && "animate-spin")} strokeWidth={1.75} />
            {actualizar.isPending ? "Actualizando…" : "Actualizar"}
          </button>
        )}
      </div>
      {alAbrir.error && !actualizar.isSuccess && !actualizar.isError && (
        <Aviso tono="amber" role="status">
          No se pudo leer el WMS al abrir: ves lo último guardado. {alAbrir.error.message}
        </Aviso>
      )}
      {actualizar.isError && (
        <Aviso tono="rose" role="alert" onCerrar={() => actualizar.reset()}>
          No se pudo actualizar desde el WMS. {actualizar.error.message}
        </Aviso>
      )}
      <div aria-live="polite" className={cn("flex flex-col gap-3", !r && "sr-only")}>
        {r && !r.leido && (
          <Aviso tono="blue" onCerrar={() => actualizar.reset()}>
            No hizo falta leer de nuevo: la última lectura es reciente.
          </Aviso>
        )}
        {r?.leido && (
          <Aviso tono="emerald" onCerrar={() => actualizar.reset()}>
            Guías leídas: <Num>{r.guias}</Num> · nuevas: <Num>{r.nuevas}</Num> · despachadas: <Num>{r.despachadas}</Num>
          </Aviso>
        )}
        {r && r.sinDetalle > 0 && (
          <Aviso tono="amber">
            Faltan leer los contenedores de <Num>{r.sinDetalle}</Num> {r.sinDetalle === 1 ? "guía" : "guías"}. Se reintenta en
            la próxima lectura.
          </Aviso>
        )}
      </div>
    </div>
  );
}

/* ---------------- Registrar a mano ---------------- */

function RegistrarAMano({ hayLayout }: { hayLayout: boolean }) {
  const idContenedor = useId();
  const idPosicion = useId();
  const refContenedor = useRef<HTMLInputElement>(null);
  const ubicar = useUbicar();
  const [contenedor, setContenedor] = useState("");
  const [posicion, setPosicion] = useState("");
  const [mensaje, setMensaje] = useState<Mensaje | null>(null);

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (ubicar.isPending) return;
    const validacion = UbicarBodySchema.safeParse({ contenedor, posicion });
    if (!validacion.success) {
      setMensaje({ tono: "amber", texto: validacion.error.issues[0]?.message ?? "Revisá los datos." });
      return;
    }
    setMensaje(null);
    ubicar.mutate(validacion.data, {
      onSuccess: (r) => {
        setMensaje({ tono: r.ok ? "emerald" : "amber", texto: r.mensaje });
        if (!r.ok) return;
        setContenedor("");
        setPosicion("");
        refContenedor.current?.focus();
      },
      onError: (err) =>
        setMensaje({
          tono: "rose",
          texto: `${resultadoIncierto(err) ? "No se sabe si se registró. Buscá la posición antes de intentar de nuevo." : "No se registró."} ${err.message}`,
        }),
    });
  };

  return (
    <section aria-label="Registrar a mano" className={cn(TARJETA, "border-t-violet-500")}>
      <div>
        <h2 className="text-base font-semibold tracking-tight text-foreground">Registrar a mano</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">Un contenedor de la guía y la posición donde quedó.</p>
      </div>
      <form onSubmit={enviar} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <div className="flex flex-col gap-1">
          <EtiquetaFiltro htmlFor={idContenedor}>Contenedor</EtiquetaFiltro>
          <input
            ref={refContenedor}
            id={idContenedor}
            value={contenedor}
            onChange={(e) => setContenedor(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            className={cn(INPUT_CLASS, NUM)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <EtiquetaFiltro htmlFor={idPosicion}>Posición</EtiquetaFiltro>
          <input
            id={idPosicion}
            value={posicion}
            onChange={(e) => setPosicion(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            className={cn(INPUT_CLASS, NUM)}
          />
        </div>
        <button
          type="submit"
          disabled={!hayLayout || ubicar.isPending}
          aria-busy={ubicar.isPending}
          className={cn(BOTON_PRIMARIO, "h-10")}
        >
          <MapPin aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          {ubicar.isPending ? "Registrando…" : "Registrar"}
        </button>
      </form>
      <div aria-live="polite" className={cn(!mensaje && "sr-only")}>
        {mensaje && (
          <Aviso tono={mensaje.tono} onCerrar={() => setMensaje(null)}>
            {mensaje.texto}
          </Aviso>
        )}
      </div>
    </section>
  );
}

/* ---------------- Detalle de una guía ---------------- */

function Contenedores({ detalle }: { detalle: DetalleGuia }) {
  if (detalle.contenedores.length === 0) {
    return <p className="text-sm text-muted-foreground">Todavía no se leyeron los contenedores de esta guía.</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {detalle.contenedores.map((c) => (
        <li key={c.contenedor} className="rounded-lg border border-border bg-card px-3 py-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
            <span className={cn(NUM, "font-semibold break-all text-foreground")}>{c.contenedor}</span>
            <span className="text-xs text-muted-foreground">
              Remito <span className={cn(NUM, "text-foreground")}>{c.remito ?? "—"}</span> ·{" "}
              <span className={cn(NUM, "text-foreground")}>{fmtEntero.format(c.unidades)}</span>{" "}
              {c.unidades === 1 ? "unidad" : "unidades"}
            </span>
          </div>
          {c.skus.length > 0 && (
            <ul className="mt-1.5 flex flex-wrap gap-1.5">
              {c.skus.map((s, i) => (
                <li key={`${i}-${s.sku}`} className={cn(NUM, "rounded-md border px-1.5 py-0.5 text-xs", TONO.violet)}>
                  {s.sku} × {fmtEntero.format(s.cantidad)}
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

function Detalle({
  guia,
  puedeCorregir,
  onLiberar,
}: {
  guia: Guia;
  puedeCorregir: boolean;
  onLiberar: (posicion: string) => void;
}) {
  const query = useDetalleGuia(guia.cabId);
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <section className="flex min-w-0 flex-col gap-2">
        <h3 className={ETIQUETA}>Posiciones</h3>
        {guia.posiciones.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no está ubicada.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {guia.posiciones.map((p) => (
              <li
                key={p.posicion}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2"
              >
                <div className="min-w-0">
                  <span className={cn(NUM, "block text-sm font-semibold break-all text-foreground")}>{p.posicion}</span>
                  <span className="block text-xs text-muted-foreground">
                    {p.registradaPor ?? "Sin usuario"} · <span className={NUM}>{fechaHora(p.registradaEn)}</span>
                  </span>
                </div>
                {puedeCorregir && !guia.plan && (
                  <button type="button" onClick={() => onLiberar(p.posicion)} className={BOTON_ROSE_SUAVE}>
                    <Unlock aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Liberar
                    <span className="sr-only"> la posición {p.posicion}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {puedeCorregir && guia.plan && (
          <p className="text-xs font-medium text-blue-700 dark:text-blue-300">Para liberar, primero cancelá el plan.</p>
        )}
      </section>

      <section className="flex min-w-0 flex-col gap-2">
        <h3 className={ETIQUETA}>Contenedores</h3>
        {query.isPending && (
          <div aria-busy="true" aria-label="Cargando contenedores" className="flex flex-col gap-2">
            <div className="h-14 animate-pulse rounded-lg bg-violet-500/10" />
            <div className="h-14 animate-pulse rounded-lg bg-violet-500/10" />
          </div>
        )}
        {query.isError && (
          <ErrorCarga
            error={query.error}
            onReintentar={() => void query.refetch()}
            reintentando={query.isFetching}
            titulo="No se pudieron cargar los contenedores"
          />
        )}
        {query.data && (
          <>
            {!query.data.packingLeido && (
              <Aviso tono="amber" role="status">
                El WMS no devolvió el packing list: faltan los SKU.
              </Aviso>
            )}
            <Contenedores detalle={query.data} />
          </>
        )}
      </section>
    </div>
  );
}

/* ---------------- Tabla ---------------- */

function ChipEstado({ guia: g }: { guia: Guia }) {
  if (g.estado === "sin_ubicar") return <span className={cn(PILL, TONO.rose)}>{ETIQUETA_ESTADO_GUIA.sin_ubicar}</span>;
  if (g.estado === "ubicada") return <span className={cn(PILL, TONO.emerald)}>{ETIQUETA_ESTADO_GUIA.ubicada}</span>;
  return (
    <span className={cn(PILL, TONO.blue)}>
      {ETIQUETA_ESTADO_GUIA.en_plan}
      {g.plan && <span className={NUM}>{g.plan.codigo}</span>}
    </span>
  );
}

function Fila({
  guia: g,
  puedeCorregir,
  onLiberar,
}: {
  guia: Guia;
  puedeCorregir: boolean;
  onLiberar: (posicion: string) => void;
}) {
  const idDetalle = useId();
  const [abierto, setAbierto] = useState(false);
  const ocultas = g.posiciones.length - POSICIONES_A_LA_VISTA;
  const numerica = cn(TD, NUM, "text-right whitespace-nowrap text-foreground");

  return (
    <>
      <tr className={FILA_CLASS}>
        <th scope="row" className={cn(TD, "text-left font-normal whitespace-nowrap")}>
          <button
            type="button"
            onClick={() => setAbierto((v) => !v)}
            aria-expanded={abierto}
            aria-controls={idDetalle}
            className="inline-flex items-center gap-1.5 rounded-sm font-semibold text-violet-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:text-violet-300"
          >
            <ChevronDown
              aria-hidden
              strokeWidth={1.75}
              className={cn("h-4 w-4 shrink-0 transition-transform duration-150 ease-out", !abierto && "-rotate-90")}
            />
            <span className="sr-only">Detalle de la guía </span>
            <span className={NUM}>{g.numero}</span>
          </button>
        </th>
        <td className={cn(TD, "min-w-52 text-foreground")}>{g.cliente}</td>
        <td className={cn(TD, NUM, "whitespace-nowrap text-foreground")}>{fechaHora(g.creadaEn)}</td>
        <td className={numerica}>{fmtEntero.format(g.diasHabiles)}</td>
        <td className={numerica}>{fmtEntero.format(g.cajas)}</td>
        <td className={numerica}>{fmtEntero.format(g.unidades)}</td>
        <td className={cn(TD, NUM, "text-foreground")}>
          {g.posiciones.length === 0 ? (
            <span className="text-muted-foreground">—</span>
          ) : (
            <>
              {g.posiciones
                .slice(0, POSICIONES_A_LA_VISTA)
                .map((p, i) => (
                  <Fragment key={p.posicion}>
                    {i > 0 && ", "}
                    <span className="whitespace-nowrap">{p.posicion}</span>
                  </Fragment>
                ))}
              {ocultas > 0 && <span className="text-muted-foreground"> y {fmtEntero.format(ocultas)} más</span>}
            </>
          )}
        </td>
        <td className={TD}>
          <ChipEstado guia={g} />
        </td>
      </tr>
      <tr id={idDetalle} hidden={!abierto} className="border-b border-border/60 bg-violet-500/5">
        {abierto && (
          <td colSpan={COLUMNAS} className="px-5 py-4">
            <Detalle guia={g} puedeCorregir={puedeCorregir} onLiberar={onLiberar} />
          </td>
        )}
      </tr>
    </>
  );
}

function TablaGuias({ datos, leidoEn }: { datos: GuiasResponse; leidoEn: number }) {
  const { guias, puedeCorregir } = datos;
  const liberar = useLiberar();
  const refMensaje = useRef<HTMLDivElement>(null);
  const [filtros, setFiltros] = useState<FiltrosGuias>(FILTROS_GUIAS_VACIOS);
  const [visibles, setVisibles] = useState(PASO);
  const [porLiberar, setPorLiberar] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<Mensaje | null>(null);

  const filas = useMemo(() => filtrarGuias(guias, filtros), [guias, filtros]);
  const hayFiltros = filtros.texto !== "" || filtros.estado !== "";
  const filtrar = (cambio: Partial<FiltrosGuias>) => {
    setFiltros((f) => ({ ...f, ...cambio }));
    setVisibles(PASO);
  };
  const limpiar = () => filtrar(FILTROS_GUIAS_VACIOS);

  /** El aviso está arriba de la tabla: si la fila estaba lejos, se lo trae a la vista. */
  const avisar = (m: Mensaje) => {
    setMensaje(m);
    requestAnimationFrame(() => refMensaje.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  };

  const confirmarLiberar = () => {
    if (porLiberar === null || liberar.isPending) return;
    setMensaje(null);
    liberar.mutate(porLiberar, {
      onSuccess: (r) => avisar({ tono: r.ok ? "emerald" : "amber", texto: r.mensaje }),
      onError: (e) =>
        avisar({
          tono: "rose",
          texto: `${resultadoIncierto(e) ? "No se sabe si se liberó" : "No se liberó"} la posición ${porLiberar}. ${e.message}`,
        }),
      onSettled: () => setPorLiberar(null),
    });
  };

  return (
    <>
      <PanelFiltros>
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <BusquedaFiltro
            etiqueta="Buscar"
            valor={filtros.texto}
            onCambiar={(texto) => filtrar({ texto })}
            placeholder="Guía, cliente o posición"
            className="lg:col-span-2"
          />
          <SelectFiltro
            etiqueta="Estado"
            valor={filtros.estado}
            onCambiar={(estado) => filtrar({ estado })}
            opciones={OPCIONES_ESTADO}
          />
          <div>
            <BotonLimpiar onClick={limpiar} disabled={!hayFiltros} />
          </div>
        </div>
      </PanelFiltros>

      <div ref={refMensaje} aria-live="polite" className={cn("scroll-mt-20", !mensaje && "sr-only")}>
        {mensaje && (
          <Aviso tono={mensaje.tono} onCerrar={() => setMensaje(null)}>
            {mensaje.texto}
          </Aviso>
        )}
      </div>

      <section
        aria-label="Guías pendientes"
        className="overflow-hidden rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-3">
          <p role="status" className="text-sm text-muted-foreground">
            <span className={cn(NUM, "font-semibold text-foreground")}>{fmtEntero.format(filas.length)}</span>{" "}
            {filas.length === 1 ? "guía" : "guías"}
            {hayFiltros && (
              <>
                {" "}
                de <span className={NUM}>{fmtEntero.format(guias.length)}</span>
              </>
            )}
          </p>
          <BotonExportar
            armar={() => excelGuias(filas)}
            archivo={`pack_hold_guias_${diaArchivo(leidoEn)}.xlsx`}
            deshabilitado={filas.length === 0}
          />
        </div>
        {filas.length === 0 ? (
          <EstadoVacio
            mensaje={
              hayFiltros
                ? "No hay guías que coincidan con los filtros."
                : datos.actualizadoEn
                  ? "No hay guías de franquicia sin despachar."
                  : "Todavía no se leyeron las guías del WMS."
            }
            onLimpiar={hayFiltros ? limpiar : undefined}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className={cn(TABLA_CLASS, "min-w-[1040px]")}>
                <thead>
                  <tr>
                    <Th>Guía</Th>
                    <Th>Cliente</Th>
                    <Th>Creada</Th>
                    <Th numerico>Días hábiles</Th>
                    <Th numerico>Cajas</Th>
                    <Th numerico>Unidades</Th>
                    <Th>Posiciones</Th>
                    <Th>Estado</Th>
                  </tr>
                </thead>
                <tbody>
                  {filas.slice(0, visibles).map((g) => (
                    <Fila key={g.cabId} guia={g} puedeCorregir={puedeCorregir} onLiberar={setPorLiberar} />
                  ))}
                </tbody>
              </table>
            </div>
            <MostrarMas
              visibles={Math.min(visibles, filas.length)}
              total={filas.length}
              paso={PASO}
              onMostrarMas={() => setVisibles((v) => v + PASO)}
            />
          </>
        )}
      </section>

      <Confirmacion
        abierto={porLiberar !== null}
        titulo="Liberar posición"
        mensaje={
          porLiberar !== null && (
            <>
              La posición <span className={cn(NUM, "font-semibold text-foreground")}>{porLiberar}</span> queda libre para otra
              guía. Hacelo solo si ya no hay nada guardado ahí.
            </>
          )
        }
        textoConfirmar={liberar.isPending ? "Liberando…" : "Liberar"}
        pendiente={liberar.isPending}
        onConfirmar={confirmarLiberar}
        onCancelar={() => setPorLiberar(null)}
      />
    </>
  );
}

/* ---------------- Pantalla ---------------- */

function Indicadores({ guias }: { guias: readonly Guia[] }) {
  const r = useMemo(() => resumirGuias(guias), [guias]);
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      <KpiCard title="Guías pendientes" value={fmtEntero.format(r.guias)} icon={Boxes} />
      <KpiCard
        title="Ubicadas"
        value={fmtEntero.format(r.ubicadas)}
        detalle={r.enPlan > 0 ? `${fmtEntero.format(r.enPlan)} en plan` : undefined}
        icon={MapPinCheck}
        status="optimal"
      />
      <KpiCard
        title="Sin ubicar"
        value={fmtEntero.format(r.sinUbicar)}
        icon={MapPinOff}
        status={r.sinUbicar > 0 ? "critical" : "optimal"}
      />
      <KpiCard title="Posiciones ocupadas" value={fmtEntero.format(r.posiciones)} icon={MapPin} status="trend" />
      <KpiCard
        title="Cajas ubicadas"
        value={fmtEntero.format(r.cajasUbicadas)}
        detalle={`de ${fmtEntero.format(r.cajas)} en total`}
        icon={PackageCheck}
        status="trend"
      />
    </div>
  );
}

export function PosicionesGuias() {
  const query = useGuiasPackHold();
  if (query.isPending) return <PackHoldSkeleton kpis />;
  const { data } = query;
  return (
    <div className="flex flex-col gap-6">
      {query.isError && (
        <ErrorCarga
          error={query.error}
          onReintentar={() => void query.refetch()}
          reintentando={query.isFetching}
          titulo="No se pudieron cargar las guías"
        />
      )}
      {data && (
        <>
          <LecturaWms datos={data} leidoEn={query.dataUpdatedAt} />
          {!data.hayLayout && (
            <Aviso tono="amber" role="status">
              Falta importar el layout de posiciones: hasta entonces no se puede ubicar ninguna guía. Se importa desde Zonas
              Habilitadas.
            </Aviso>
          )}
          <Indicadores guias={data.guias} />
          {data.puedeCorregir && <RegistrarAMano hayLayout={data.hayLayout} />}
          <TablaGuias datos={data} leidoEn={query.dataUpdatedAt} />
        </>
      )}
    </div>
  );
}
