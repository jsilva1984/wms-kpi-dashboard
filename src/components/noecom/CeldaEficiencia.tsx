import { cn } from "@/lib/utils";
import {
  claseEficiencia,
  NUM,
  pct,
  UMBRAL_ATENCION,
  UMBRAL_OPTIMO,
} from "@/components/noecom/util";

/** Valor de eficiencia con color (≥ 95 emerald, ≥ 70 amber, menor rose) y mini barra. */
export function ValorEficiencia({
  valor,
  hayUnidades = true,
  conBarra = true,
}: {
  /** Porcentaje 0–100. */
  valor: number;
  hayUnidades?: boolean;
  conBarra?: boolean;
}) {
  const barra =
    valor >= UMBRAL_OPTIMO ? "bg-emerald-500" : valor >= UMBRAL_ATENCION ? "bg-amber-500" : "bg-rose-500";
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <span className={cn(NUM,"font-semibold", claseEficiencia(valor, hayUnidades))}>
        {hayUnidades ? pct(valor) : "—"}
      </span>
      {conBarra && hayUnidades && (
        <span aria-hidden className="block h-1 w-14 overflow-hidden rounded-full bg-muted">
          <span
            className={cn("block h-full w-full origin-left rounded-full", barra)}
            style={{ transform: `scaleX(${Math.min(100, Math.max(0, valor)) / 100})` }}
          />
        </span>
      )}
    </span>
  );
}

/** `<td>` alineada a la derecha con la eficiencia coloreada. */
export function CeldaEficiencia({
  valor,
  hayUnidades = true,
  conBarra = true,
  className,
}: {
  valor: number;
  hayUnidades?: boolean;
  conBarra?: boolean;
  className?: string;
}) {
  return (
    <td className={cn("px-3 py-2 text-right align-middle", className)}>
      <ValorEficiencia valor={valor} hayUnidades={hayUnidades} conBarra={conBarra} />
    </td>
  );
}
