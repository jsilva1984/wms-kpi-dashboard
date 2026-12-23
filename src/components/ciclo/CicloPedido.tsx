"use client";

import { useDeferredValue, useId, useMemo, useState } from "react";
import {
  AlarmClock,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardList,
  FileDown,
  Loader2,
  PackageCheck,
  Route,
  Truck,
} from "lucide-react";
import { Aviso, BOTON_SECUNDARIO } from "@/components/admin/primitivas";
import { CicloSkeleton } from "@/components/ciclo/CicloSkeletons";
import { DetalleCicloDialogo } from "@/components/ciclo/DetalleCiclo";
import { resumirEtapas } from "@/components/ciclo/etapas";
import { EtapasCiclo } from "@/components/ciclo/EtapasCiclo";
import { hojasCiclo } from "@/components/ciclo/exportarCiclo";
import { ordenarMarcas, SelectorMarcasCiclo } from "@/components/ciclo/SelectorMarcasCiclo";
import {
  SelectorMercaderiaCiclo,
  type FiltroMercaderia,
} from "@/components/ciclo/SelectorMercaderiaCiclo";
import { TablaCiclo } from "@/components/ciclo/TablaCiclo";
import { KpiCard } from "@/components/kpis/KpiCard";
import {
  BotonLimpiar,
  BusquedaFiltro,
  MostrarMas,
  PanelFiltros,
  SelectFiltro,
  SelectorMultiple,
  type OpcionFiltro,
} from "@/components/noecom/controles";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import { TablaContenedor } from "@/components/noecom/TablaMetricas";
import {
  claveGrupoCliente,
  entero,
  etiquetaGrupoCliente,
  GRUPO_CLIENTE_NULO,
  NUM,
  valoresUnicos,
} from "@/components/noecom/util";
import { useCiclo } from "@/hooks/queries/useCiclo";
import { agruparPorLocal } from "@/lib/ciclo/agrupar";
import { textoHoras, tiemposDe, type TramoTiempo } from "@/lib/ciclo/reglas";
import { descargarXlsx, escribirXlsx } from "@/lib/productividad/escribirXlsx";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { cn } from "@/lib/utils";
import {
  DIAS_HABILES_SIN_DIA,
  DIAS_PERIODO,
  DIAS_PERIODO_DEFECTO,
  DiasPeriodoSchema,
  TIPOS_CICLO,
  type CicloResponse,
  type DiasPeriodo,
  type EtapaCiclo,
  type PedidoCiclo,
} from "@/schemas/ciclo/ciclo";

const PASO = 100;

const OPCIONES_DIAS: readonly OpcionFiltro[] = DIAS_PERIODO.map((d) => ({
  valor: String(d),
  etiqueta: `Últimos ${d} días`,
}));
const OPCIONES_TIPO: readonly OpcionFiltro[] = TIPOS_CICLO.map((t) => ({ valor: t, etiqueta: t }));

/** Sin leer todavía (null) cuenta como Producto. */
const mercaderiaDe = (p: PedidoCiclo) => p.mercaderia ?? "producto";

/** Minúsculas y sin acentos. */
const normalizar = (s: string): string =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

type FilaIndexada = { pedido: PedidoCiclo; texto: string };

/** Días de demora para ordenar: solo cuentan los que siguen sin despachar. */
const demoraAbierta = (p: PedidoCiclo): number => (p.demorado ? (p.diasDemora ?? 0) : 0);

/**
 * Ordena (demorados primero, con más días de demora arriba; después más viejo primero) y arma el texto de
 * búsqueda, una vez por respuesta.
 */
function indexar(pedidos: readonly PedidoCiclo[]): FilaIndexada[] {
  return pedidos
    .map((pedido) => ({
      pedido,
      ingreso: Date.parse(pedido.ingresoEn),
      texto: normalizar(
        [
          pedido.pedido,
          pedido.nombre ?? "",
          pedido.tienda,
          pedido.cliente,
          ...pedido.guias.map(String),
          ...pedido.olas,
          ...pedido.cajas,
        ].join("\n")
      ),
    }))
    .sort((a, b) => demoraAbierta(b.pedido) - demoraAbierta(a.pedido) || a.ingreso - b.ingreso);
}

const detalleTramo = (t: TramoTiempo): string =>
  `P90 ${textoHoras(t.p90)} · ${entero(t.casos)} ${t.casos === 1 ? "pedido" : "pedidos"}`;

function BotonExportar({ pedidos }: { pedidos: readonly PedidoCiclo[] }) {
  const [estado, setEstado] = useState<"idle" | "armando" | "error">("idle");

  const exportar = async () => {
    setEstado("armando");
    try {
      const bytes = await escribirXlsx(hojasCiclo(pedidos));
      descargarXlsx(bytes, `ciclo_pedido_${hoyArgentina()}.xlsx`);
      setEstado("idle");
    } catch (err) {
      console.error("[ciclo] Exportar a Excel:", err);
      setEstado("error");
    }
  };

  return (
    <button
      type="button"
      onClick={() => void exportar()}
      disabled={estado === "armando" || pedidos.length === 0}
      title={
        estado === "error"
          ? "No se pudo armar el Excel. Probá de nuevo."
          : "Descargar los pedidos filtrados y el resumen por etapa"
      }
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 text-sm font-semibold text-emerald-700 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 disabled:pointer-events-none disabled:opacity-60 dark:text-emerald-300"
    >
      {estado === "armando" ? (
        <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
      ) : (
        <FileDown aria-hidden className="h-4 w-4" strokeWidth={1.75} />
      )}
      {estado === "armando" ? "Armando Excel…" : estado === "error" ? "Reintentar Excel" : "Exportar Excel"}
    </button>
  );
}

/** Ciclo del pedido: de que ingresa hasta que sale en una guía, por pedido × tienda. */
export function CicloPedido() {
  const [dias, setDias] = useState<DiasPeriodo>(DIAS_PERIODO_DEFECTO);
  const { data, isPending, isError, error, refetch, isFetching, isPlaceholderData } = useCiclo(dias);

  if (isPending) return <CicloSkeleton />;
  if (!data) {
    return (
      <div className="flex flex-col items-start gap-3">
        <ErrorCarga
          error={error ?? new Error("No se recibieron datos.")}
          onReintentar={() => void refetch()}
          reintentando={isFetching}
          titulo="No se pudo cargar el Ciclo del pedido"
          className="w-full"
        />
        {dias !== DIAS_PERIODO_DEFECTO && (
          <button type="button" onClick={() => setDias(DIAS_PERIODO_DEFECTO)} className={BOTON_SECUNDARIO}>
            Volver a los últimos <span className={NUM}>{DIAS_PERIODO_DEFECTO}</span> días
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {isError && (
        <ErrorCarga error={error} onReintentar={() => void refetch()} reintentando={isFetching} />
      )}
      <Tablero datos={data} dias={dias} onDias={setDias} cambiandoPeriodo={isPlaceholderData} />
    </div>
  );
}

function Tablero({
  datos,
  dias,
  onDias,
  cambiandoPeriodo,
}: {
  datos: CicloResponse;
  dias: DiasPeriodo;
  onDias: (d: DiasPeriodo) => void;
  cambiandoPeriodo: boolean;
}) {
  const pedidos = datos.pedidos;
  const idDemorados = useId();

  /** Es una vista, no un filtro: "Limpiar" no la cambia. */
  const [mercaderia, setMercaderia] = useState<FiltroMercaderia>("producto");
  const [marcas, setMarcas] = useState<string[]>([]);
  const [tipo, setTipo] = useState("");
  const [grupos, setGrupos] = useState<string[]>([]);
  const [busqueda, setBusqueda] = useState("");
  const [soloDemorados, setSoloDemorados] = useState(false);
  const [etapa, setEtapa] = useState<EtapaCiclo | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  /** Claves de los locales desplegados: se conservan al filtrar. */
  const [desplegados, setDesplegados] = useState<ReadonlySet<string>>(() => new Set());

  const busquedaDiferida = useDeferredValue(busqueda);

  const indice = useMemo(() => indexar(pedidos), [pedidos]);

  const opcionesMarca = useMemo(() => ordenarMarcas(pedidos.map((p) => p.marca)), [pedidos]);
  /** Ignora las elegidas que ya no están en los datos (cambió la marca del encabezado). */
  const marcasActivas = useMemo(
    () => opcionesMarca.filter((m) => marcas.includes(m)),
    [opcionesMarca, marcas]
  );

  const opcionesGrupo = useMemo(() => {
    const opciones: OpcionFiltro[] = valoresUnicos(
      pedidos.flatMap((p) => (p.grupoCliente === null ? [] : [p.grupoCliente]))
    ).map((g) => ({ valor: g, etiqueta: g }));
    if (pedidos.some((p) => p.grupoCliente === null)) {
      opciones.push({ valor: GRUPO_CLIENTE_NULO, etiqueta: etiquetaGrupoCliente(null) });
    }
    return opciones;
  }, [pedidos]);

  /** Pedidos del período por mercadería: solo respeta el filtro de marca. */
  const cantidades = useMemo<Record<FiltroMercaderia, number>>(() => {
    const deMarca =
      marcasActivas.length === 0 ? pedidos : pedidos.filter((p) => marcasActivas.includes(p.marca));
    const insumos = deMarca.filter((p) => mercaderiaDe(p) === "insumos").length;
    return { producto: deMarca.length - insumos, insumos, todos: deMarca.length };
  }, [pedidos, marcasActivas]);

  /** Mercadería y todos los filtros menos el de etapa: base de las tarjetas y los KPIs. */
  const base = useMemo(() => {
    const q = normalizar(busquedaDiferida);
    const elegidos = new Set(grupos);
    const res: PedidoCiclo[] = [];
    for (const { pedido: p, texto } of indice) {
      if (mercaderia !== "todos" && mercaderiaDe(p) !== mercaderia) continue;
      if (marcasActivas.length > 0 && !marcasActivas.includes(p.marca)) continue;
      if (tipo !== "" && p.tipo !== tipo) continue;
      if (soloDemorados && !p.demorado) continue;
      if (elegidos.size > 0 && !elegidos.has(claveGrupoCliente(p.grupoCliente))) continue;
      if (q !== "" && !texto.includes(q)) continue;
      res.push(p);
    }
    return res;
  }, [indice, mercaderia, marcasActivas, tipo, soloDemorados, grupos, busquedaDiferida]);

  const resumen = useMemo(() => resumirEtapas(base), [base]);
  const feriados = useMemo(() => new Set(datos.feriados), [datos.feriados]);
  const tiempos = useMemo(() => tiemposDe(base, feriados), [base, feriados]);
  const demorados = useMemo(() => base.filter((p) => p.demorado).length, [base]);
  const filas = useMemo(
    () => (etapa === null ? base : base.filter((p) => p.etapa === etapa)),
    [base, etapa]
  );
  const locales = useMemo(() => agruparPorLocal(filas), [filas]);
  const pedidoAbierto = useMemo(
    () => (abierto === null ? null : (pedidos.find((p) => p.tracking === abierto) ?? null)),
    [pedidos, abierto]
  );

  // Paginación por locales en el cliente: vuelve a 100 cuando cambian los filtros.
  const firma = JSON.stringify([
    dias,
    mercaderia,
    marcasActivas,
    tipo,
    grupos,
    busquedaDiferida,
    soloDemorados,
    etapa,
  ]);
  const [pagina, setPagina] = useState({ firma, n: PASO });
  const visibles = pagina.firma === firma ? pagina.n : PASO;
  const localesVisibles = locales.slice(0, visibles);
  const todosDesplegados = localesVisibles.every((l) => desplegados.has(l.clave));

  const alternarLocal = (clave: string) =>
    setDesplegados((previos) => {
      const s = new Set(previos);
      if (!s.delete(clave)) s.add(clave);
      return s;
    });

  /** Solo actúa sobre los locales visibles. */
  const alternarTodos = () => {
    const s = new Set(desplegados);
    for (const { clave } of localesVisibles) {
      if (todosDesplegados) s.delete(clave);
      else s.add(clave);
    }
    setDesplegados(s);
  };

  const hayFiltrosTabla =
    marcasActivas.length > 0 ||
    tipo !== "" ||
    grupos.length > 0 ||
    busqueda !== "" ||
    soloDemorados ||
    etapa !== null;

  const limpiar = () => {
    onDias(DIAS_PERIODO_DEFECTO);
    setMarcas([]);
    setTipo("");
    setGrupos([]);
    setBusqueda("");
    setSoloDemorados(false);
    setEtapa(null);
  };

  const cambiarDias = (v: string) => {
    const r = DiasPeriodoSchema.safeParse(v);
    if (r.success) onDias(r.data);
  };

  const sinLectura = datos.actualizadoEn === null && pedidos.length === 0;

  return (
    <div className="flex flex-col gap-6">
      {(datos.cajasPendientes > 0 || datos.pedidosPendientes > 0) && (
        <Aviso tono="amber" role="status">
          Faltan leer <span className={NUM}>{entero(datos.cajasPendientes)}</span> cajas y{" "}
          <span className={NUM}>{entero(datos.pedidosPendientes)}</span> pedidos del WMS. Hasta completarlos,
          algunos pedidos pueden figurar en una etapa anterior. Volvé a actualizar para seguir desde donde
          quedó.
        </Aviso>
      )}

      <SelectorMercaderiaCiclo valor={mercaderia} onCambiar={setMercaderia} cantidades={cantidades} />

      <PanelFiltros>
        <SelectorMarcasCiclo opciones={opcionesMarca} seleccion={marcasActivas} onCambiar={setMarcas} />
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <SelectFiltro
            etiqueta="Período (ingreso)"
            valor={String(dias)}
            onCambiar={cambiarDias}
            opciones={OPCIONES_DIAS}
            conTodos={false}
          />
          <SelectFiltro etiqueta="Tipo" valor={tipo} onCambiar={setTipo} opciones={OPCIONES_TIPO} />
          <SelectorMultiple
            etiqueta="Grupo de cliente"
            opciones={opcionesGrupo}
            seleccion={grupos}
            onCambiar={setGrupos}
            textoTodos="Todos los grupos"
          />
          <BusquedaFiltro
            etiqueta="Buscar"
            valor={busqueda}
            onCambiar={setBusqueda}
            placeholder="Pedido, tienda, cliente, guía, ola o contenedor…"
          />
          <label
            htmlFor={idDemorados}
            className={cn(
              "inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-semibold",
              soloDemorados
                ? "border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                : "border-border text-foreground"
            )}
          >
            <input
              id={idDemorados}
              type="checkbox"
              checked={soloDemorados}
              onChange={(e) => setSoloDemorados(e.target.checked)}
              className="h-4 w-4 accent-rose-500"
            />
            Solo demorados
          </label>
          <BotonLimpiar onClick={limpiar} disabled={!hayFiltrosTabla && dias === DIAS_PERIODO_DEFECTO} />
        </div>
      </PanelFiltros>

      <EtapasCiclo resumen={resumen} etapa={etapa} onEtapa={setEtapa} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
        <KpiCard
          title="Ingreso → planificación"
          value={textoHoras(tiempos.ingresoAPlanificacion.p50)}
          detalle={detalleTramo(tiempos.ingresoAPlanificacion)}
          icon={ClipboardList}
        />
        <KpiCard
          title="Planificación → separado"
          value={textoHoras(tiempos.planificacionASeparado.p50)}
          detalle={detalleTramo(tiempos.planificacionASeparado)}
          icon={PackageCheck}
          status="warning"
        />
        <KpiCard
          title="Separado → despacho"
          value={textoHoras(tiempos.separadoADespacho.p50)}
          detalle={detalleTramo(tiempos.separadoADespacho)}
          icon={Truck}
          status="optimal"
        />
        <KpiCard
          title="Ciclo total"
          value={textoHoras(tiempos.cicloTotal.p50)}
          detalle={detalleTramo(tiempos.cicloTotal)}
          icon={Route}
          status="trend"
        />
        <KpiCard
          title="Demorados"
          value={entero(demorados)}
          detalle="sin despachar, pasado su día"
          icon={AlarmClock}
          status={demorados > 0 ? "critical" : "optimal"}
        />
      </div>

      {/* -mt-4: pega la nota a los KPIs (el contenedor separa con gap-6). */}
      <p className="-mt-4 text-xs text-muted-foreground">
        Tiempos y demora en días hábiles (lunes a viernes, sin feriados). Los tiempos salen de los pedidos
        despachados con todos los pasos registrados. La demora se cuenta después del día de despacho del grupo; si no
        tiene, el plazo es de <span className={NUM}>{DIAS_HABILES_SIN_DIA}</span> días hábiles desde el ingreso.
      </p>

      <TablaContenedor
        titulo="Pedidos por local"
        descripcion={
          <>
            <span className={cn(NUM, "font-semibold text-foreground")}>{entero(locales.length)}</span>{" "}
            {locales.length === 1 ? "local" : "locales"} ·{" "}
            <span className={cn(NUM, "font-semibold text-foreground")}>{entero(filas.length)}</span>{" "}
            {filas.length === 1 ? "pedido" : "pedidos"}. Desplegá un local para ver sus pedidos y tocá un pedido
            para ver su línea de tiempo.
          </>
        }
        acento="violet"
        acciones={
          <>
            {filas.length > 0 && (
              <button type="button" onClick={alternarTodos} className={cn(BOTON_SECUNDARIO, "h-8 px-3")}>
                {todosDesplegados ? (
                  <ChevronsDownUp aria-hidden className="h-4 w-4 text-blue-500" strokeWidth={1.75} />
                ) : (
                  <ChevronsUpDown aria-hidden className="h-4 w-4 text-blue-500" strokeWidth={1.75} />
                )}
                {todosDesplegados ? "Plegar todo" : "Desplegar todo"}
              </button>
            )}
            <BotonExportar pedidos={filas} />
          </>
        }
      >
        {filas.length === 0 ? (
          <EstadoVacio
            mensaje={
              sinLectura
                ? "Todavía no se actualizó desde el WMS."
                : hayFiltrosTabla
                  ? "No hay pedidos con estos filtros."
                  : pedidos.length > 0 && mercaderia !== "todos"
                    ? `No hay pedidos de ${mercaderia} en este período.`
                    : "No ingresaron pedidos en este período."
            }
            onLimpiar={hayFiltrosTabla ? limpiar : undefined}
          />
        ) : (
          <>
            <TablaCiclo
              locales={localesVisibles}
              abiertos={desplegados}
              onAlternar={alternarLocal}
              atenuada={cambiandoPeriodo || busqueda !== busquedaDiferida}
              onAbrir={setAbierto}
            />
            <MostrarMas
              visibles={localesVisibles.length}
              total={locales.length}
              paso={PASO}
              onMostrarMas={() => setPagina({ firma, n: visibles + PASO })}
            />
          </>
        )}
      </TablaContenedor>

      <DetalleCicloDialogo pedido={pedidoAbierto} onCerrar={() => setAbierto(null)} />
    </div>
  );
}
