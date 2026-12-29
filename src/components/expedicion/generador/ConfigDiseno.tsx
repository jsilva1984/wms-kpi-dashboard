"use client";

import { useId } from "react";
import { Ruler } from "lucide-react";
import { Switch } from "@/components/admin/primitivas";
import { TARJETA } from "@/components/expedicion/comunes";
import { CAMPO, Campo, Encabezado, Segmentado } from "@/components/expedicion/generador/piezas";
import { cn } from "@/lib/utils";
import { TAMANOS_ETIQUETA, TamanoEtiquetaSchema, type DisenoEtiqueta } from "@/schemas/expedicion/generador";

const MEDIDAS = TamanoEtiquetaSchema.options.map((valor) => ({ valor, texto: TAMANOS_ETIQUETA[valor].nombre }));
const CODIGOS = [
  { valor: "barras", texto: "Código de barras" },
  { valor: "qr", texto: "QR" },
  { valor: "ninguno", texto: "Solo texto" },
] as const;
const TEXTOS = [
  { valor: "chico", texto: "Chico" },
  { valor: "mediano", texto: "Mediano" },
  { valor: "grande", texto: "Grande" },
] as const;

const ALINEACIONES = [
  { valor: "izquierda", texto: "Izquierda" },
  { valor: "centro", texto: "Centrado" },
  { valor: "derecha", texto: "Derecha" },
] as const;

export function ConfigDiseno({ diseno, onCambiar }: { diseno: DisenoEtiqueta; onCambiar: (d: DisenoEtiqueta) => void }) {
  const idTitulo = useId();
  return (
    <section className={cn(TARJETA, "border-t-teal-500")} aria-labelledby={idTitulo}>
      <Encabezado icono={Ruler} titulo="Diseño" id={idTitulo} />
      <div className="flex flex-wrap gap-4">
        <Segmentado
          etiqueta="Medida"
          opciones={MEDIDAS}
          valor={diseno.tamano}
          onCambiar={(tamano) => onCambiar({ ...diseno, tamano })}
        />
        <Segmentado
          etiqueta="Código"
          opciones={CODIGOS}
          valor={diseno.codigo}
          onCambiar={(codigo) => onCambiar({ ...diseno, codigo })}
        />
        <Segmentado
          etiqueta="Tamaño del texto"
          opciones={TEXTOS}
          valor={diseno.texto}
          onCambiar={(texto) => onCambiar({ ...diseno, texto })}
        />
        <Segmentado
          etiqueta="Alineación"
          opciones={ALINEACIONES}
          valor={diseno.alineacion}
          onCambiar={(alineacion) => onCambiar({ ...diseno, alineacion })}
        />
      </div>
      <Campo etiqueta="Título" opcional className="max-w-md">
        {(id) => (
          <input
            id={id}
            value={diseno.titulo}
            maxLength={40}
            autoComplete="off"
            onChange={(e) => onCambiar({ ...diseno, titulo: e.target.value })}
            className={CAMPO}
          />
        )}
      </Campo>
      {diseno.tamano === "10x15" && (
        <div className="flex items-center gap-3 text-sm text-foreground">
          <Switch
            activo={diseno.dosPorEtiqueta}
            onCambiar={(dosPorEtiqueta) => onCambiar({ ...diseno, dosPorEtiqueta })}
            etiqueta="Dos por etiqueta, para cortar al medio"
          />
          <span aria-hidden>Dos por etiqueta, para cortar al medio</span>
        </div>
      )}
    </section>
  );
}
