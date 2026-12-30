"use client";

import { useState } from "react";
import { LoaderCircle, PackageCheck, Truck, type LucideIcon } from "lucide-react";

import { Aviso } from "@/components/admin/primitivas";
import { usePantallaEncendida } from "@/components/expedicion/control/dispositivo";
import { Despacho } from "@/components/pack-hold/handheld/Despacho";
import { Ubicar } from "@/components/pack-hold/handheld/Ubicar";
import { useActualizarAlAbrir } from "@/hooks/queries/usePackHold";
import { cn } from "@/lib/utils";

type Pantalla = "menu" | "ubicar" | "despacho";

export function HandheldPackHold() {
  const [pantalla, setPantalla] = useState<Pantalla>("menu");
  const { actualizando, error } = useActualizarAlAbrir();
  usePantallaEncendida();

  const volver = () => setPantalla("menu");

  return (
    <div className="flex flex-1 flex-col gap-3">
      {actualizando && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle aria-hidden className="h-4 w-4 shrink-0 animate-spin text-blue-500" strokeWidth={1.75} />
          Leyendo las guías del WMS. Podés ir trabajando.
        </p>
      )}
      {error && (
        <Aviso tono="amber" role="status">
          No se pudieron leer las guías nuevas del WMS: {error.message} Podés seguir trabajando.
        </Aviso>
      )}
      {pantalla === "menu" && (
        <div className="flex flex-col gap-4">
          <BotonMenu
            icono={PackageCheck}
            titulo="Ubicar"
            detalle="Guardar una guía en el rack"
            className="bg-blue-600 shadow-blue-500/30 hover:bg-blue-700 focus-visible:ring-blue-500"
            onClick={() => setPantalla("ubicar")}
          />
          <BotonMenu
            icono={Truck}
            titulo="Despacho"
            detalle="Recoger las posiciones de un plan"
            className="bg-teal-700 shadow-teal-500/30 hover:bg-teal-800 focus-visible:ring-teal-500"
            onClick={() => setPantalla("despacho")}
          />
        </div>
      )}
      {pantalla === "ubicar" && <Ubicar onVolver={volver} />}
      {pantalla === "despacho" && <Despacho onVolver={volver} />}
    </div>
  );
}

interface BotonMenuProps {
  icono: LucideIcon;
  titulo: string;
  detalle: string;
  className: string;
  onClick: () => void;
}

function BotonMenu({ icono: Icono, titulo, detalle, className, onClick }: BotonMenuProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex min-h-32 w-full items-center gap-4 rounded-2xl px-5 text-left text-white shadow-sm transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className
      )}
    >
      <Icono aria-hidden className="h-12 w-12 shrink-0" strokeWidth={1.75} />
      <span className="min-w-0">
        <span className="block text-3xl font-bold">{titulo}</span>
        <span className="block text-base">{detalle}</span>
      </span>
    </button>
  );
}
