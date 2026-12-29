import { CheckCircle2, PackageX } from "lucide-react";

import { CodigoHoja, NombreLocal } from "@/components/expedicion/compartidos";
import { ETIQUETA, NUM } from "@/components/expedicion/comunes";
import { TACTIL_TEAL } from "@/components/expedicion/control/estilos";
import { bultosTexto, ListaBultos } from "@/components/expedicion/control/ListaBultos";
import { cn } from "@/lib/utils";
import type { BultoControl, Control, ResultadoControl } from "@/schemas/expedicion/controlBultos";

interface PasoResultadoProps {
  control: Control;
  resultado: ResultadoControl;
  faltan: readonly BultoControl[];
  onOtra: () => void;
}

/** Paso 3: cómo cerró el control. */
export function PasoResultado({ control, resultado, faltan, onOtra }: PasoResultadoProps) {
  const completo = resultado === "completo";
  const Icono = completo ? CheckCircle2 : PackageX;
  const total = control.bultos.length;
  return (
    <div className="flex flex-col gap-5">
      <div
        role="status"
        className={cn(
          "flex flex-col items-center gap-2 rounded-2xl border border-t-4 p-6 text-center",
          completo
            ? "border-emerald-500/40 border-t-emerald-500 bg-emerald-500/10"
            : "border-rose-500/40 border-t-rose-500 bg-rose-500/10"
        )}
      >
        <Icono
          aria-hidden
          className={cn(
            "h-14 w-14",
            completo ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
          )}
          strokeWidth={1.75}
        />
        <h2 className="text-2xl font-bold tracking-tight text-foreground">
          {completo ? "Control completo" : "Cerrado con faltante"}
        </h2>
        <p className="text-base text-foreground">
          <CodigoHoja id={control.hojaId} /> · <NombreLocal local={control.local} />
        </p>
        <p className={cn(NUM, "text-3xl font-bold text-foreground")}>
          {completo ? total : total - faltan.length} / {total}
        </p>
      </div>
      {!completo && faltan.length > 0 && (
        <section aria-labelledby="bultos-faltantes" className="flex flex-col gap-2">
          <h3 id="bultos-faltantes" className={ETIQUETA}>
            {faltan.length === 1 ? "Falta" : "Faltan"} <span className={NUM}>{faltan.length}</span>{" "}
            {bultosTexto(faltan.length)}
          </h3>
          <ListaBultos bultos={faltan} />
        </section>
      )}
      <button type="button" onClick={onOtra} className={TACTIL_TEAL}>
        Controlar otra hoja
      </button>
    </div>
  );
}
