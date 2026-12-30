"use client";

import { useState } from "react";
import { DatabaseZap, Loader2 } from "lucide-react";

import { Aviso, BOTON_PRIMARIO } from "@/components/admin/primitivas";
import { leerArchivo, SelectorArchivo, TablaCantidades, type Eleccion } from "@/components/admin/traspasoPiezas";
import { useTraspasoPackHold } from "@/hooks/queries/useTraspaso";
import { compararPackHold, todoCoincide } from "@/lib/expedicion/traspaso";
import { ArchivoPackHoldSchema, type ArchivoPackHold } from "@/schemas/pack-hold/traspaso";

export function TraspasoPackHold() {
  const importar = useTraspasoPackHold();
  const [eleccion, setEleccion] = useState<Eleccion<ArchivoPackHold>>({ fase: "vacio" });
  const datos = eleccion.fase === "listo" ? eleccion.datos : null;
  const comparacion = compararPackHold(datos?.cantidades ?? null, importar.data ?? null);

  const elegir = async (archivo: File) => {
    importar.reset();
    setEleccion({ fase: "leyendo", nombre: archivo.name });
    setEleccion(await leerArchivo(archivo, ArchivoPackHoldSchema));
  };

  return (
    <section aria-labelledby="traspaso-pack-hold" className="flex flex-col gap-4">
      <div>
        <h2 id="traspaso-pack-hold" className="text-lg font-semibold tracking-tight text-foreground">
          Pack and Hold
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Layout, posiciones ocupadas, planes, eventos y guías. Se puede repetir hasta que alguien cargue algo en el tablero.
        </p>
      </div>

      <SelectorArchivo eleccion={eleccion} leidoEn={datos?.leidoEn ?? null} bloqueado={importar.isPending} onElegir={elegir} />

      {importar.isError && (
        <Aviso tono="rose" role="alert">
          No se importó nada. {importar.error.message}
        </Aviso>
      )}
      {importar.isSuccess && (
        <Aviso tono={todoCoincide(comparacion) ? "emerald" : "amber"} role="status">
          {todoCoincide(comparacion)
            ? "Importación terminada. Todas las cantidades coinciden."
            : "Importación terminada, pero hay cantidades que no coinciden."}
        </Aviso>
      )}

      {datos && <TablaCantidades filas={comparacion} conArchivo conTablero={importar.isSuccess} />}

      <div className="flex justify-end">
        <button
          type="button"
          disabled={!datos || importar.isPending}
          aria-busy={importar.isPending}
          onClick={() => datos && importar.mutate(datos)}
          className={BOTON_PRIMARIO}
        >
          {importar.isPending ? (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <DatabaseZap aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          )}
          {importar.isPending ? "Importando…" : "Importar Pack and Hold"}
        </button>
      </div>
    </section>
  );
}
