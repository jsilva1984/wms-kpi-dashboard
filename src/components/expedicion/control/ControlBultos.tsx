"use client";

import { useState } from "react";

import { PasoBultos } from "@/components/expedicion/control/PasoBultos";
import { PasoHoja } from "@/components/expedicion/control/PasoHoja";
import { PasoResultado } from "@/components/expedicion/control/PasoResultado";
import type { BultoControl, Control, ResultadoControl } from "@/schemas/expedicion/controlBultos";

type Paso =
  | { tipo: "hoja" }
  | { tipo: "bultos"; control: Control }
  | { tipo: "resultado"; control: Control; resultado: ResultadoControl; faltan: readonly BultoControl[] };

const INICIO: Paso = { tipo: "hoja" };

export function ControlBultos() {
  const [paso, setPaso] = useState<Paso>(INICIO);
  const volver = () => setPaso(INICIO);

  if (paso.tipo === "hoja") return <PasoHoja onIniciado={(control) => setPaso({ tipo: "bultos", control })} />;

  const { control } = paso;
  if (paso.tipo === "bultos") {
    return (
      <PasoBultos
        control={control}
        onSalir={volver}
        onTerminado={(resultado, faltan) => setPaso({ tipo: "resultado", control, resultado, faltan })}
      />
    );
  }
  return <PasoResultado control={control} resultado={paso.resultado} faltan={paso.faltan} onOtra={volver} />;
}
