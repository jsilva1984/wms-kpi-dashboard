"use client";

import { Fragment, useId, useMemo, useState } from "react";
import { Check, ChevronDown, ClipboardList, X } from "lucide-react";
import {
  Aviso,
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  CheckboxTri,
  Confirmacion,
  type EstadoTri,
} from "@/components/admin/primitivas";
import { BOTON_ROSE_SUAVE, NUM } from "@/components/expedicion/comunes";
import { BusquedaFiltro, MostrarMas } from "@/components/noecom/controles";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import { FILA_CLASS, TABLA_CLASS, TablaContenedor, TdNum, Th } from "@/components/noecom/TablaMetricas";
import { PackHoldSkeleton } from "@/components/pack-hold/PackHoldSkeleton";
import { fechaHora, PILL, TONO } from "@/components/planificar/comunes";
import { resultadoIncierto } from "@/hooks/queries/useHojasRuta";
import { useActualizarAlAbrir, useCancelarPlan, useCrearPlan, usePlanesPackHold } from "@/hooks/queries/usePackHold";
import { fmtEntero } from "@/lib/format";
import {
  ETIQUETA_ESTADO_PLAN,
  filtrarGuias,
  planActivo,
  recogidasDe,
  resumirSeleccion,
} from "@/lib/pack-hold/vista";
import { cn } from "@/lib/utils";
import { MAX_GUIAS_PLAN, type EstadoPlan, type Guia, type Plan } from "@/schemas/pack-hold/packHold";

const PASO = 50;
const COLUMNAS_PLAN = 7;
const TD = "px-3 py-2.5 align-top";

const TONO_PLAN: Record<EstadoPlan, string> = {
  pendiente: TONO.amber,
  en_curso: TONO.blue,
  completo: TONO.emerald,
  cancelado: TONO.rose,
};

const Num = ({ children }: { children: number }) => (
  <span className={cn(NUM, "font-semibold")}>{fmtEntero.format(children)}</span>
);
const guiasTexto = (n: number) => (n === 1 ? "guía" : "guías");
const posicionesTexto = (n: number) => (n === 1 ? "posición" : "posiciones");

/* ---------------- Nuevo plan ---------------- */

function NuevoPlan({ disponibles }: { disponibles: readonly Guia[] }) {
  const crear = useCrearPlan();
  const [texto, setTexto] = useState("");
  const [visibles, setVisibles] = useState(PASO);
  const [marcadas, setMarcadas] = useState<ReadonlySet<number>>(new Set());

  const filas = useMemo(() => filtrarGuias(disponibles, { texto, estado: "" }), [disponibles, texto]);
  // Las que dejaron de estar disponibles salen solas de la selección.
  const elegidas = useMemo(() => disponibles.filter((g) => marcadas.has(g.cabId)), [disponibles, marcadas]);
  const resumen = resumirSeleccion(elegidas);
  const mezcla = resumen.clientes.length > 1;
  const demasiadas = resumen.guias > MAX_GUIAS_PLAN;

  const marcadasALaVista = filas.filter((g) => marcadas.has(g.cabId)).length;
  const estadoTodas: EstadoTri =
    marcadasALaVista === 0 ? "ninguno" : marcadasALaVista === filas.length ? "todos" : "algunos";

  const marcar = (guias: readonly Guia[], valor: boolean) =>
    setMarcadas((previas) => {
      const nuevas = new Set(previas);
      for (const g of guias) {
        if (valor) nuevas.add(g.cabId);
        else nuevas.delete(g.cabId);
      }
      return nuevas;
    });

  const confirmar = () => {
    if (crear.isPending || elegidas.length === 0 || mezcla || demasiadas) return;
    crear.mutate(
      elegidas.map((g) => g.cabId),
      { onSuccess: () => setMarcadas(new Set()) }
    );
  };

  return (
    <TablaContenedor
      titulo="Nuevo plan"
      descripcion="Elegí las guías ubicadas que retira un cliente."
      acento="violet"
    >
      <div className="flex flex-col gap-3 border-b border-border/70 px-5 py-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <BusquedaFiltro
            etiqueta="Buscar"
            valor={texto}
            onCambiar={(v) => {
              setTexto(v);
              setVisibles(PASO);
            }}
            placeholder="Guía, cliente o posición"
            className="w-full sm:w-80"
          />
          <div className="flex flex-wrap items-center gap-3">
            <p role="status" className="text-sm text-foreground">
              <Num>{resumen.guias}</Num> {guiasTexto(resumen.guias)} · <Num>{resumen.posiciones}</Num>{" "}
              {posicionesTexto(resumen.posiciones)}
            </p>
            <button
              type="button"
              onClick={() => setMarcadas(new Set())}
              disabled={resumen.guias === 0 || crear.isPending}
              className={BOTON_SECUNDARIO}
            >
              Desmarcar
            </button>
            <button
              type="button"
              onClick={confirmar}
              disabled={resumen.guias === 0 || mezcla || demasiadas || crear.isPending}
              aria-busy={crear.isPending}
              className={BOTON_PRIMARIO}
            >
              <ClipboardList aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              {crear.isPending ? "Creando…" : "Crear plan"}
            </button>
          </div>
        </div>
        {mezcla && (
          <Aviso tono="amber" role="alert">
            Un plan es de un solo cliente y elegiste guías de <Num>{resumen.clientes.length}</Num>:{" "}
            {resumen.clientes.slice(0, 5).join(", ")}
            {resumen.clientes.length > 5 && "…"}. Dejá las de uno solo.
          </Aviso>
        )}
        {demasiadas && (
          <Aviso tono="amber" role="alert">
            Un plan lleva hasta <Num>{MAX_GUIAS_PLAN}</Num> guías.
          </Aviso>
        )}
        {crear.isError && (
          <Aviso tono="rose" role="alert" onCerrar={() => crear.reset()}>
            {resultadoIncierto(crear.error)
              ? "No se sabe si se creó el plan. Fijate en Planes antes de intentar de nuevo."
              : "No se creó el plan."}{" "}
            {crear.error.message}
          </Aviso>
        )}
        <div aria-live="polite" className={cn(!crear.data && "sr-only")}>
          {crear.data && (
            <Aviso tono="emerald" onCerrar={() => crear.reset()}>
              Se creó el plan <span className={NUM}>{crear.data.codigo}</span>.
            </Aviso>
          )}
        </div>
      </div>

      {filas.length === 0 ? (
        <EstadoVacio
          mensaje={
            disponibles.length === 0
              ? "No hay guías ubicadas y sin plan."
              : "No hay guías que coincidan con la búsqueda."
          }
          onLimpiar={disponibles.length === 0 ? undefined : () => setTexto("")}
        />
      ) : (
        <>
          <table className={TABLA_CLASS}>
            <thead>
              <tr>
                <Th className="w-10">
                  <CheckboxTri
                    estado={estadoTodas}
                    onCambiar={(valor) => marcar(filas, valor)}
                    etiqueta={texto.trim() ? "Marcar todas las que coinciden con la búsqueda" : "Marcar todas"}
                    disabled={crear.isPending}
                    className="accent-violet-500"
                  />
                </Th>
                <Th>Guía</Th>
                <Th>Cliente</Th>
                <Th numerico>Días hábiles</Th>
                <Th numerico>Cajas</Th>
                <Th numerico>Unidades</Th>
                <Th>Posiciones</Th>
              </tr>
            </thead>
            <tbody>
              {filas.slice(0, visibles).map((g) => {
                const marcada = marcadas.has(g.cabId);
                return (
                  <tr key={g.cabId} className={cn(FILA_CLASS, marcada && "bg-violet-500/10")}>
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={marcada}
                        onChange={(e) => marcar([g], e.target.checked)}
                        disabled={crear.isPending}
                        aria-label={`Elegir la guía ${g.numero}`}
                        className="h-4 w-4 cursor-pointer accent-violet-500"
                      />
                    </td>
                    <th scope="row" className={cn(NUM, "px-3 py-2 text-left font-semibold text-foreground")}>
                      {g.numero}
                    </th>
                    <td className="px-3 py-2 text-foreground">{g.cliente}</td>
                    <TdNum valor={g.diasHabiles} />
                    <TdNum valor={g.cajas} />
                    <TdNum valor={g.unidades} />
                    <td className={cn(NUM, "px-3 py-2 text-foreground")}>
                      {g.posiciones.map((p, i) => (
                        <Fragment key={p.posicion}>
                          {i > 0 && ", "}
                          <span className="whitespace-nowrap">{p.posicion}</span>
                        </Fragment>
                      ))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <MostrarMas
            visibles={Math.min(visibles, filas.length)}
            total={filas.length}
            paso={PASO}
            onMostrarMas={() => setVisibles((v) => v + PASO)}
          />
        </>
      )}
    </TablaContenedor>
  );
}

/* ---------------- Planes ---------------- */

function Avance({ recogidas, total }: { recogidas: number; total: number }) {
  const completo = total > 0 && recogidas === total;
  return (
    <div className="min-w-32">
      <span className={cn(NUM, "text-foreground")}>
        <span className="font-semibold">{fmtEntero.format(recogidas)}</span>
        <span className="text-muted-foreground"> / {fmtEntero.format(total)}</span>
      </span>
      <div aria-hidden className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
        <div
          className={cn("h-full rounded-full", completo ? "bg-emerald-500" : "bg-violet-500")}
          style={{ width: `${total === 0 ? 0 : (recogidas / total) * 100}%` }}
        />
      </div>
    </div>
  );
}

function FilaPlan({ plan: p, onCancelar }: { plan: Plan; onCancelar: (p: Plan) => void }) {
  const idDetalle = useId();
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <tr className={FILA_CLASS}>
        <th scope="row" className={cn(TD, "text-left font-normal")}>
          <button
            type="button"
            onClick={() => setAbierto((v) => !v)}
            aria-expanded={abierto}
            aria-controls={idDetalle}
            className="inline-flex items-center gap-1.5 rounded-sm text-left font-semibold text-violet-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:text-violet-300"
          >
            <ChevronDown
              aria-hidden
              strokeWidth={1.75}
              className={cn("h-4 w-4 shrink-0 transition-transform duration-150 ease-out", !abierto && "-rotate-90")}
            />
            <span className="sr-only">Posiciones del plan </span>
            <span className={NUM}>{p.codigo}</span>
          </button>
        </th>
        <td className={cn(TD, "text-foreground")}>{p.cliente}</td>
        <td className={cn(TD, NUM, "text-right text-foreground")} title={p.guias.join(", ")}>
          {fmtEntero.format(p.guias.length)}
        </td>
        <td className={TD}>
          <Avance recogidas={recogidasDe(p)} total={p.posiciones.length} />
        </td>
        <td className={cn(TD, "whitespace-nowrap")}>
          <span className={cn(NUM, "block text-foreground")}>{fechaHora(p.creadoEn)}</span>
          <span className="block text-xs text-muted-foreground">{p.creadoPor ?? "Sin usuario"}</span>
        </td>
        <td className={TD}>
          <span className={cn(PILL, TONO_PLAN[p.estado])}>{ETIQUETA_ESTADO_PLAN[p.estado]}</span>
          {p.cerradoEn && <span className={cn(NUM, "mt-1 block text-xs text-muted-foreground")}>{fechaHora(p.cerradoEn)}</span>}
        </td>
        <td className={cn(TD, "text-right")}>
          {planActivo(p) && (
            <button type="button" onClick={() => onCancelar(p)} className={BOTON_ROSE_SUAVE}>
              <X aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
              Cancelar
              <span className="sr-only"> el plan {p.codigo}</span>
            </button>
          )}
        </td>
      </tr>
      <tr id={idDetalle} hidden={!abierto} className="border-b border-border/60 bg-violet-500/5">
        {abierto && (
          <td colSpan={COLUMNAS_PLAN} className="px-5 py-4">
            <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              {p.posiciones.map((x) => (
                <li
                  key={x.posicion}
                  className={cn("rounded-lg border px-3 py-2", x.ok ? TONO.emerald : "border-border bg-card text-muted-foreground")}
                >
                  <span className={cn(NUM, "block text-sm font-semibold break-all text-foreground")}>{x.posicion}</span>
                  <span className="flex flex-wrap items-center gap-x-2 text-xs">
                    <span>
                      Guía <span className={NUM}>{x.guia}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold">
                      {x.ok && <Check aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />}
                      {x.ok ? "Recogida" : planActivo(p) ? "Pendiente" : "Sin recoger"}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </td>
        )}
      </tr>
    </>
  );
}

function ListaPlanes({ planes }: { planes: readonly Plan[] }) {
  const cancelar = useCancelarPlan();
  const [porCancelar, setPorCancelar] = useState<Plan | null>(null);
  /** El último que se mandó a cancelar, para nombrarlo en el aviso. */
  const [codigo, setCodigo] = useState("");

  const confirmar = () => {
    if (!porCancelar || cancelar.isPending) return;
    setCodigo(porCancelar.codigo);
    cancelar.mutate(porCancelar.id, { onSettled: () => setPorCancelar(null) });
  };

  return (
    <div className="flex flex-col gap-3">
      {cancelar.isError && (
        <Aviso tono="rose" role="alert" onCerrar={() => cancelar.reset()}>
          {resultadoIncierto(cancelar.error) ? "No se sabe si se canceló" : "No se canceló"} el plan{" "}
          <span className={NUM}>{codigo}</span>. {cancelar.error.message}
        </Aviso>
      )}
      <div aria-live="polite" className={cn(!cancelar.isSuccess && "sr-only")}>
        {cancelar.isSuccess && (
          <Aviso tono="emerald" onCerrar={() => cancelar.reset()}>
            Se canceló el plan <span className={NUM}>{codigo}</span>. Sus posiciones siguen ocupadas.
          </Aviso>
        )}
      </div>
      <TablaContenedor titulo="Planes" descripcion="Los activos y los últimos cerrados." acento="blue">
        {planes.length === 0 ? (
          <EstadoVacio mensaje="Todavía no hay planes." />
        ) : (
          <table className={cn(TABLA_CLASS, "min-w-[960px]")}>
            <thead>
              <tr>
                <Th>Plan</Th>
                <Th>Cliente</Th>
                <Th numerico>Guías</Th>
                <Th>Recogidas</Th>
                <Th>Creado</Th>
                <Th>Estado</Th>
                <Th>
                  <span className="sr-only">Acciones</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {planes.map((p) => (
                <FilaPlan key={p.id} plan={p} onCancelar={setPorCancelar} />
              ))}
            </tbody>
          </table>
        )}
      </TablaContenedor>
      <Confirmacion
        abierto={porCancelar !== null}
        titulo="Cancelar plan"
        mensaje={
          porCancelar && (
            <>
              Se cancela el plan <span className={cn(NUM, "font-semibold text-foreground")}>{porCancelar.codigo}</span>. Sus
              posiciones siguen ocupadas y las guías quedan libres para otro plan.
            </>
          )
        }
        textoConfirmar={cancelar.isPending ? "Cancelando…" : "Cancelar plan"}
        pendiente={cancelar.isPending}
        onConfirmar={confirmar}
        onCancelar={() => setPorCancelar(null)}
      />
    </div>
  );
}

export function PlanesRecogida() {
  const query = usePlanesPackHold();
  const { actualizando, error } = useActualizarAlAbrir();
  if (query.isPending) return <PackHoldSkeleton />;
  return (
    <div className="flex flex-col gap-6">
      {query.isError && (
        <ErrorCarga
          error={query.error}
          onReintentar={() => void query.refetch()}
          reintentando={query.isFetching}
          titulo="No se pudieron cargar los planes"
        />
      )}
      {actualizando && (
        <p role="status" className="text-sm text-muted-foreground">
          Leyendo el WMS…
        </p>
      )}
      {error && (
        <Aviso tono="amber" role="status">
          No se pudo leer el WMS al abrir: puede haber guías que ya se despacharon. {error.message}
        </Aviso>
      )}
      {query.data && (
        <>
          <NuevoPlan disponibles={query.data.disponibles} />
          <ListaPlanes planes={query.data.planes} />
        </>
      )}
    </div>
  );
}
