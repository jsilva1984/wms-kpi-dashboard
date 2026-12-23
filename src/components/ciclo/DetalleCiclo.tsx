"use client";

import { Fragment } from "react";
import {
  CircleCheck,
  CircleSlash,
  ClipboardList,
  Container,
  Inbox,
  PackageCheck,
  PackageSearch,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { Aviso, Dialogo } from "@/components/admin/primitivas";
import { diaMes } from "@/components/avance/fechas";
import { BadgeEtapa, Demora } from "@/components/ciclo/TablaCiclo";
import { ErrorCarga } from "@/components/noecom/Estados";
import { entero, NUM } from "@/components/noecom/util";
import { useDetalleCiclo } from "@/hooks/queries/useCiclo";
import { faltanDespachar, textoHoras } from "@/lib/ciclo/reglas";
import { fmtFecha, fmtFechaHora, fmtHora } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { DetalleCiclo, PedidoCiclo } from "@/schemas/ciclo/ciclo";

/* ---------------- Piezas ---------------- */

type Tono = "blue" | "violet" | "amber" | "emerald" | "rose";

const PUNTO: Record<Tono, string> = {
  blue: "border-blue-500 bg-blue-500/15 text-blue-600 dark:text-blue-400",
  violet: "border-violet-500 bg-violet-500/15 text-violet-600 dark:text-violet-400",
  amber: "border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-400",
  emerald: "border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  rose: "border-rose-500 bg-rose-500/15 text-rose-600 dark:text-rose-400",
};

type Momento = { en: string; por: string | null };

function Num({ children }: { children: React.ReactNode }) {
  return <span className={cn(NUM, "font-semibold text-foreground")}>{children}</span>;
}

function Paso({
  titulo,
  icono: Icono,
  tono,
  hecho,
  textoPendiente,
  momento,
  sinHora = "Sin hora registrada",
  children,
}: {
  titulo: React.ReactNode;
  icono: LucideIcon;
  tono: Tono;
  hecho: boolean;
  textoPendiente: string;
  momento?: Momento | null;
  /** Texto si el paso ocurrió pero no hay hora; null = no mostrar nada. */
  sinHora?: string | null;
  children?: React.ReactNode;
}) {
  return (
    <li className="relative flex gap-3 pb-5 before:absolute before:top-8 before:bottom-0 before:left-4 before:w-px before:bg-violet-500/40 last:pb-0 last:before:hidden">
      <span
        aria-hidden
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border",
          hecho ? PUNTO[tono] : "border-dashed border-border text-muted-foreground"
        )}
      >
        <Icono className="h-4 w-4" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1 pt-1 text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h3 className={cn("font-semibold", hecho ? "text-foreground" : "text-muted-foreground")}>{titulo}</h3>
          {!hecho ? (
            <span className="text-xs text-muted-foreground">{textoPendiente}</span>
          ) : momento ? (
            <span className="text-xs text-muted-foreground">
              <span className={NUM}>{fmtFechaHora.format(new Date(momento.en))}</span>
              {momento.por && <> · {momento.por}</>}
            </span>
          ) : (
            sinHora !== null && <span className="text-xs text-muted-foreground">{sinHora}</span>
          )}
        </div>
        {children && <div className="mt-1 flex flex-col gap-1.5 text-muted-foreground">{children}</div>}
      </div>
    </li>
  );
}

type Caja = { caja: string; remito: string | null; unidades: number; creadaEn?: string | null };

const sumarUnidades = (cajas: readonly Caja[]): number => cajas.reduce((s, c) => s + c.unidades, 0);

function CantidadCajas({ cajas }: { cajas: readonly Caja[] }) {
  return (
    <>
      <Num>{entero(cajas.length)}</Num> {cajas.length === 1 ? "caja" : "cajas"} ·{" "}
      <Num>{entero(sumarUnidades(cajas))}</Num> u.
    </>
  );
}

function ListaCajas({ cajas }: { cajas: readonly Caja[] }) {
  if (cajas.length === 0) return null;
  return (
    <details className="rounded-lg border border-border/70 bg-muted/20">
      <summary className="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-blue-400">
        Ver cajas
      </summary>
      <ul className="max-h-56 overflow-y-auto border-t border-border/70 px-3 py-1">
        {cajas.map((c) => (
          <li
            key={c.caja}
            className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-border/50 py-1.5 text-xs last:border-b-0"
          >
            <Num>{c.caja}</Num>
            <span>
              Remito <span className={NUM}>{c.remito ?? "—"}</span>
            </span>
            {c.creadaEn && (
              <span>
                Creada <span className={NUM}>{fmtFechaHora.format(new Date(c.creadaEn))}</span>
              </span>
            )}
            <span>
              <Num>{entero(c.unidades)}</Num> u.
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

/* ---------------- Guías ---------------- */

const ESTADO_GUIA: Record<string, { texto: string; clase: string }> = {
  DP_INICIADO: { texto: "Iniciada", clase: "bg-blue-500/15 text-blue-700 dark:text-blue-300" },
  DP_CARGA_CAMION: { texto: "Cargando camión", clase: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  DP_COT_OK: { texto: "COT OK", clase: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
};

/** El WMS no guarda la hora de estos estados: es cuando el tablero los vio por primera vez. */
function VistoPorTablero({ estado, en }: { estado: string; en: string | null }) {
  if (en === null) return null;
  const fecha = new Date(en);
  return (
    <p className="text-xs" title="El WMS no guarda la hora de este cambio de estado">
      {estado}: visto por el tablero a las <span className={NUM}>{fmtHora.format(fecha)}</span> del{" "}
      <span className={NUM}>{fmtFecha.format(fecha)}</span>
    </p>
  );
}

function PasoGuia({ guia: g }: { guia: DetalleCiclo["guias"][number] }) {
  const estado = ESTADO_GUIA[g.estado];
  return (
    <Paso
      titulo={
        <>
          Guía <span className={NUM}>{g.numero}</span>
        </>
      }
      icono={Truck}
      tono="emerald"
      hecho
      textoPendiente=""
      momento={{ en: g.creadaEn, por: g.por }}
    >
      <p className="flex flex-wrap items-center gap-2">
        <span
          className={cn(
            "rounded-md px-2 py-0.5 text-xs font-semibold",
            estado?.clase ?? "bg-violet-500/15 text-violet-700 dark:text-violet-300"
          )}
        >
          Guía: {estado?.texto ?? g.estado}
        </span>
        <span>{g.tipo}</span>
        <span>Transporte: {g.transporte ?? "—"}</span>
      </p>
      <VistoPorTablero estado="Cargando camión" en={g.cargaCamionVistaEn} />
      <VistoPorTablero estado="COT OK" en={g.cotOkVistaEn} />
      <p>
        <CantidadCajas cajas={g.cajas} />
      </p>
      <ListaCajas cajas={g.cajas} />
    </Paso>
  );
}

/* ---------------- Aviso ---------------- */

/** Lo separado que todavía no salió en una guía. */
function FaltaDespachar({ pedido: p, detalle: d }: { pedido: PedidoCiclo; detalle: DetalleCiclo }) {
  const faltan = faltanDespachar(p);
  if (faltan === 0) return null;
  const cajas = d.preDespacho.length;
  const sinRemito = Math.max(0, faltan - p.enPreDespacho);
  const partes: React.ReactNode[] = [];
  if (cajas > 0) {
    partes.push(
      <span key="cajas">
        <span className={NUM}>{entero(cajas)}</span> {cajas === 1 ? "caja" : "cajas"} con remito, sin guía
      </span>
    );
  }
  if (sinRemito > 0) {
    partes.push(
      <span key="sinRemito">
        <span className={NUM}>{entero(sinRemito)}</span> u. todavía sin remito
      </span>
    );
  }
  return (
    <Aviso tono="amber" role="status">
      Faltan despachar <span className={cn(NUM, "font-semibold")}>{entero(faltan)}</span> de{" "}
      <span className={NUM}>{entero(p.separadas)}</span> u.
      {partes.map((parte, i) => (
        <Fragment key={i}>
          {i === 0 ? ": " : " y "}
          {parte}
        </Fragment>
      ))}
    </Aviso>
  );
}

/* ---------------- Línea de tiempo ---------------- */

function LineaDeTiempo({ pedido: p, detalle: d }: { pedido: PedidoCiclo; detalle: DetalleCiclo }) {
  // El cierre en el WMS es habitual; solo es una alerta si no salió nada en una guía.
  const sinGuia = p.etapa === "cerrado_sin_guia";
  // Ahí ya no se espera nada: "Pendiente" sería engañoso.
  const textoPendiente = sinGuia ? "Sin registro" : "Pendiente";

  // Lo no planificado más lo planificado que quedó sin pickear con las olas ya finalizadas.
  const sinStock =
    p.planificadas > 0
      ? Math.max(0, p.unidades - p.planificadas) +
        (p.pendientesOla === 0 ? Math.max(0, p.planificadas - p.pickeadas) : 0)
      : 0;

  return (
    <ol>
      <Paso titulo="Ingresó" icono={Inbox} tono="blue" hecho textoPendiente={textoPendiente} momento={d.ingreso}>
        <p>
          <Num>{entero(p.unidades)}</Num> u. pedidas
        </p>
      </Paso>

      <Paso
        titulo="Planificado"
        icono={ClipboardList}
        tono="violet"
        hecho={d.planificado !== null || d.olas.length > 0 || p.planificadas > 0}
        textoPendiente={textoPendiente}
        momento={d.planificado}
      >
        {d.olas.length > 0 && (
          <ul className="flex flex-col gap-1">
            {d.olas.map((o, i) => (
              <li key={`${o.nombre}|${i}`} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="min-w-0 break-words">
                  Ola <span className="font-medium text-foreground">{o.nombre}</span>
                  {o.por && <> · {o.por}</>}
                </span>
                <span>
                  <Num>
                    {entero(o.pickeadas)} / {entero(o.requeridas)}
                  </Num>{" "}
                  pickeadas
                </span>
              </li>
            ))}
          </ul>
        )}
      </Paso>

      <Paso
        titulo="Primer pick"
        icono={PackageSearch}
        tono="amber"
        hecho={d.primerPick !== null || p.pickeadas > 0}
        textoPendiente={textoPendiente}
        momento={d.primerPick}
      />

      <Paso
        titulo="Última separación"
        icono={PackageCheck}
        tono="blue"
        hecho={d.ultimaSeparacion !== null || p.separadas > 0}
        textoPendiente={textoPendiente}
        momento={d.ultimaSeparacion}
      >
        {(p.separadas > 0 || sinStock > 0) && (
          <>
            {p.separadas > 0 && (
              <p>
                <Num>{entero(p.separadas)}</Num> u. separadas
              </p>
            )}
            {sinStock > 0 && (
              <p className="font-medium text-amber-700 dark:text-amber-300">
                <span className={NUM}>{entero(sinStock)}</span> u. sin stock o sin planificar
              </p>
            )}
          </>
        )}
      </Paso>

      <Paso
        titulo="Pre despacho"
        icono={Container}
        tono="violet"
        hecho={d.preDespacho.length > 0 || d.guias.length > 0}
        textoPendiente={textoPendiente}
        sinHora={null}
      >
        {d.preDespacho.length > 0 ? (
          <>
            <p>
              <CantidadCajas cajas={d.preDespacho} /> con remito, sin guía
            </p>
            <ListaCajas cajas={d.preDespacho} />
          </>
        ) : (
          d.guias.length > 0 && <p>Sin cajas esperando guía.</p>
        )}
      </Paso>

      {d.guias.length > 0 ? (
        d.guias.map((g) => <PasoGuia key={g.numero} guia={g} />)
      ) : (
        <Paso titulo="Guía" icono={Truck} tono="emerald" hecho={false} textoPendiente={textoPendiente} />
      )}

      {d.terminado && (
        <Paso
          titulo="Terminado en el WMS"
          icono={sinGuia ? CircleSlash : CircleCheck}
          tono={sinGuia ? "rose" : "blue"}
          hecho
          textoPendiente={textoPendiente}
          momento={d.terminado}
        />
      )}
    </ol>
  );
}

/* ---------------- Diálogo ---------------- */

/** Línea de tiempo del pedido × tienda. `pedido = null` = cerrado. */
export function DetalleCicloDialogo({
  pedido,
  onCerrar,
}: {
  pedido: PedidoCiclo | null;
  onCerrar: () => void;
}) {
  const { data, isError, error, refetch, isFetching } = useDetalleCiclo(pedido?.tracking ?? null);

  return (
    <Dialogo
      abierto={pedido !== null}
      onCerrar={onCerrar}
      titulo={`Pedido ${pedido?.pedido ?? ""}`}
      descripcion={pedido ? `${pedido.tienda} · ${pedido.cliente} · ${pedido.marca}` : undefined}
      acento="violet"
      ancho="3xl"
    >
      {pedido && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <BadgeEtapa etapa={pedido.etapa} parcial={pedido.parcial} />
            <span title="En días hábiles">
              Tiempo: <Num>{textoHoras(pedido.horas)}</Num>
            </span>
            <span>
              Previsto: <Num>{diaMes(pedido.previsto)}</Num>
            </span>
            <span>
              Demora: <Demora pedido={pedido} />
            </span>
          </div>
          {isError && (
            <ErrorCarga
              error={error}
              onReintentar={() => void refetch()}
              reintentando={isFetching}
              titulo="No se pudo cargar el ciclo del pedido"
            />
          )}
          {data ? (
            <>
              <FaltaDespachar pedido={pedido} detalle={data} />
              <LineaDeTiempo pedido={pedido} detalle={data} />
            </>
          ) : (
            !isError && (
              <div className="flex flex-col gap-5" aria-busy="true" aria-label="Cargando el ciclo del pedido">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className="h-8 w-8 shrink-0 animate-pulse rounded-full bg-violet-500/15" />
                    <div className="h-5 flex-1 animate-pulse rounded bg-muted" />
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      )}
    </Dialogo>
  );
}
