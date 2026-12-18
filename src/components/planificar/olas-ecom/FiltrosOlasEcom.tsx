"use client";

import { useId, useState } from "react";
import { INPUT_CLASS, Switch } from "@/components/admin/primitivas";
import { entero, ETIQUETA, NUM } from "@/components/planificar/comunes";
import { ETIQUETA_TOPE, etiquetaSameday, RANGO_UNIDADES } from "@/components/planificar/olas-ecom/comunes";
import { cn } from "@/lib/utils";
import {
  COURIERS_ECOM,
  DATOS_COURIER,
  ETIQUETA_TIPO_OLA,
  TIPOS_OLA_ECOM,
  type CourierEcom,
  type PropuestaOlasEcomResponse,
  type TipoOlaEcom,
} from "@/schemas/planificacion/olasEcom";

type Tono = "blue" | "violet" | "amber" | "emerald";

const ACTIVO: Record<Tono, string> = {
  blue: "bg-blue-500 text-white shadow-sm shadow-blue-500/30",
  violet: "bg-violet-600 text-white shadow-sm shadow-violet-500/30",
  amber: "bg-amber-500 text-white shadow-sm shadow-amber-500/30",
  emerald: "bg-emerald-500 text-white shadow-sm shadow-emerald-500/30",
};
const BADGE: Record<Tono, string> = {
  blue: "bg-blue-500/10 text-blue-700 dark:text-blue-300",
  violet: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  amber: "bg-amber-500/10 text-amber-800 dark:text-amber-300",
  emerald: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
};

interface Opcion<T extends string> {
  valor: T;
  texto: string;
  tono: Tono;
  /** Conteo (badge); null = no se muestra. */
  badge?: number | null;
  title?: string;
}

function Segmentado<T extends string>({
  etiqueta,
  valor,
  opciones,
  onCambiar,
}: {
  etiqueta: string;
  valor: T;
  opciones: readonly Opcion<T>[];
  onCambiar: (v: T) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <span id={id} className={ETIQUETA}>
        {etiqueta}
      </span>
      <div role="radiogroup" aria-labelledby={id} className="inline-flex flex-wrap rounded-lg border border-border bg-muted/40 p-0.5">
        {opciones.map((o) => {
          const activo = o.valor === valor;
          return (
            <button
              key={o.valor}
              type="button"
              role="radio"
              aria-checked={activo}
              title={o.title}
              onClick={() => onCambiar(o.valor)}
              className={cn(
                "inline-flex h-8 items-center gap-2 rounded-md px-3 text-sm font-semibold transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500",
                activo ? ACTIVO[o.tono] : "text-muted-foreground hover:bg-blue-500/10 hover:text-foreground"
              )}
            >
              {o.texto}
              {o.badge !== undefined && o.badge !== null && (
                <span className={cn(NUM, "rounded px-1 text-xs", activo ? "bg-white/20" : BADGE[o.tono])}>{entero(o.badge)}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Tope de unidades editable: se aplica al salir del campo (o con Enter). Fuera de rango se ajusta al límite. */
function TopeUnidades({ tipo, valor, onAplicar }: { tipo: TipoOlaEcom; valor: number; onAplicar: (n: number) => void }) {
  const id = useId();
  const idAyuda = useId();
  const rango = RANGO_UNIDADES[tipo];
  const [borrador, setBorrador] = useState(String(valor));

  const aplicar = () => {
    const n = Number(borrador);
    if (borrador.trim() === "" || !Number.isFinite(n)) {
      setBorrador(String(valor));
      return;
    }
    const ajustado = Math.min(rango.max, Math.max(rango.min, Math.round(n)));
    setBorrador(String(ajustado));
    if (ajustado !== valor) onAplicar(ajustado);
  };

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={ETIQUETA}>
        {ETIQUETA_TOPE[tipo]}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={rango.min}
        max={rango.max}
        step={1}
        value={borrador}
        onChange={(e) => setBorrador(e.target.value)}
        onBlur={aplicar}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        aria-describedby={idAyuda}
        className={cn(INPUT_CLASS, NUM, "w-32")}
      />
      <span id={idAyuda} className="text-[11px] text-muted-foreground">
        <span className={NUM}>
          {entero(rango.min)}–{entero(rango.max)}
        </span>{" "}
        · por defecto <span className={NUM}>{entero(rango.defecto)}</span>
      </span>
    </div>
  );
}

function Interruptor({
  etiqueta,
  ayuda,
  activo,
  onCambiar,
  tono,
  disabled,
}: {
  etiqueta: string;
  ayuda: string;
  activo: boolean;
  onCambiar: (v: boolean) => void;
  tono: "violet" | "emerald";
  disabled?: boolean;
}) {
  return (
    <div className={cn("flex max-w-xs items-start gap-2.5", disabled && "opacity-60")}>
      <Switch activo={activo} onCambiar={onCambiar} etiqueta={etiqueta} tono={tono} disabled={disabled} />
      <div className="text-sm">
        <p className="font-semibold text-foreground">{etiqueta}</p>
        <p className="text-xs text-muted-foreground">{ayuda}</p>
      </div>
    </div>
  );
}

export interface FiltrosOlasEcomProps {
  courier: CourierEcom;
  onCourier: (c: CourierEcom) => void;
  sameday: boolean;
  onSameday: (v: boolean) => void;
  tipo: TipoOlaEcom;
  onTipo: (t: TipoOlaEcom) => void;
  /** Tope vigente del tipo elegido. */
  unidades: number;
  onUnidades: (n: number) => void;
  incluirSu: boolean;
  onIncluirSu: (v: boolean) => void;
  incompleta: boolean;
  onIncompleta: (v: boolean) => void;
  /** Conteos del courier elegido (null mientras no llegan). */
  conteos: PropuestaOlasEcomResponse["conteos"] | null;
}

/** Courier, entrega, tipo de ola (con pendientes), tope de unidades y opciones de armado. */
export function FiltrosOlasEcom(p: FiltrosOlasEcomProps) {
  const pendientes = (sameday: boolean, tipo?: TipoOlaEcom): number | null => {
    if (!p.conteos) return null;
    return p.conteos.filter((c) => c.sameday === sameday && (tipo === undefined || c.tipo === tipo)).reduce((s, c) => s + c.pedidos, 0);
  };

  return (
    <section
      aria-label="Filtros de la propuesta"
      className="flex flex-col gap-4 rounded-xl border border-border/70 border-l-4 border-l-violet-500 bg-card p-4 shadow-xs"
    >
      <div className="flex flex-wrap items-end gap-4">
        <Segmentado<CourierEcom>
          etiqueta="Courier"
          valor={p.courier}
          onCambiar={p.onCourier}
          opciones={COURIERS_ECOM.map((c) => ({ valor: c, texto: DATOS_COURIER[c].etiqueta, tono: "blue" as const }))}
        />
        <Segmentado<"normal" | "sameday">
          etiqueta="Entrega"
          valor={p.sameday ? "sameday" : "normal"}
          onCambiar={(v) => p.onSameday(v === "sameday")}
          opciones={[
            { valor: "normal", texto: "Normal", tono: "blue", badge: pendientes(false) },
            {
              valor: "sameday",
              texto: etiquetaSameday(p.courier),
              tono: "amber",
              badge: pendientes(true),
              title: `En el WMS figura como ${DATOS_COURIER[p.courier].sameday}`,
            },
          ]}
        />
        <Segmentado<TipoOlaEcom>
          etiqueta="Tipo de ola · pedidos pendientes"
          valor={p.tipo}
          onCambiar={p.onTipo}
          opciones={TIPOS_OLA_ECOM.map((t) => ({
            valor: t,
            texto: ETIQUETA_TIPO_OLA[t],
            tono: t === "awada" ? ("amber" as const) : ("violet" as const),
            badge: pendientes(p.sameday, t),
          }))}
        />
      </div>
      <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
        <TopeUnidades key={`${p.tipo}-${p.unidades}`} tipo={p.tipo} valor={p.unidades} onAplicar={p.onUnidades} />
        <div className="flex flex-wrap items-start gap-x-6 gap-y-3 pt-5">
          {p.tipo === "multi" && (
            <Interruptor
              etiqueta="Completar con SU"
              ayuda="Rellena las olas Multi con los pedidos SU más viejos."
              activo={p.incluirSu}
              onCambiar={p.onIncluirSu}
              tono="violet"
            />
          )}
          <Interruptor
            etiqueta="Incluir ola incompleta"
            ayuda="Arma también la última ola aunque no llegue al tope."
            activo={p.incompleta}
            onCambiar={p.onIncompleta}
            tono="emerald"
          />
        </div>
      </div>
    </section>
  );
}
