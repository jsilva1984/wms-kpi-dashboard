"use client";

import { useEffect, useState } from "react";
import { DatabaseZap, Loader2, Lock } from "lucide-react";

import { TablaSkeleton } from "@/components/admin/AdminSkeletons";
import { Aviso, BOTON_PELIGRO, BOTON_PRIMARIO, BOTON_SECUNDARIO, Confirmacion, NUM_CLASS } from "@/components/admin/primitivas";
import { fechaHora, leerArchivo, SelectorArchivo, TablaCantidades, type Eleccion } from "@/components/admin/traspasoPiezas";
import {
  useCerrarTraspaso,
  useEstadoTraspaso,
  useImportarTraspaso,
  type AvanceTraspaso,
} from "@/hooks/queries/useTraspaso";
import { compararCantidades, ETIQUETA_TIPO, todoCoincide } from "@/lib/expedicion/traspaso";
import { cn } from "@/lib/utils";
import { ArchivoTraspasoSchema, type ArchivoTraspaso } from "@/schemas/expedicion/traspaso";

export function TraspasoExpedicion() {
  const estado = useEstadoTraspaso();
  const { importar, avance, importando, terminado, error: errorImportar, limpiar } = useImportarTraspaso();
  const cerrar = useCerrarTraspaso();
  const [eleccion, setEleccion] = useState<Eleccion<ArchivoTraspaso>>({ fase: "vacio" });
  const [confirmando, setConfirmando] = useState(false);

  useEffect(() => {
    if (!importando) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [importando]);

  if (!estado.data) {
    if (!estado.isError) return <TablaSkeleton filas={9} columnas={4} etiqueta="Cargando el traspaso" />;
    return (
      <div className="flex flex-col items-start gap-3">
        <Aviso tono="rose" role="alert" className="w-full">
          {estado.error.message}
        </Aviso>
        <button type="button" onClick={() => void estado.refetch()} className={BOTON_SECUNDARIO}>
          Reintentar
        </button>
      </div>
    );
  }

  const { iniciadoEn, cerradoEn, cerradoPor, cantidades } = estado.data;

  if (cerradoEn) {
    return (
      <Aviso tono="emerald" role="status">
        Traspaso cerrado el <span className={NUM_CLASS}>{fechaHora(cerradoEn)}</span>
        {cerradoPor && ` por ${cerradoPor}`}.
      </Aviso>
    );
  }

  const datos = eleccion.fase === "listo" ? eleccion.datos : null;
  const comparacion = compararCantidades(datos?.cantidades ?? null, cantidades);
  const ocupado = importando || cerrar.isPending;
  const puedeCerrar = datos !== null && !ocupado && !estado.isFetching && !estado.isError && todoCoincide(comparacion);

  const elegir = async (archivo: File) => {
    limpiar();
    cerrar.reset();
    setEleccion({ fase: "leyendo", nombre: archivo.name });
    setEleccion(await leerArchivo(archivo, ArchivoTraspasoSchema));
  };

  return (
    <div className="flex flex-col gap-4">
      <SelectorArchivo eleccion={eleccion} leidoEn={datos?.leidoEn ?? null} bloqueado={ocupado} onElegir={elegir} />

      {importando && avance && <Progreso avance={avance} />}

      {!importando && errorImportar && (
        <Aviso tono="rose" role="alert">
          <p className="break-words">La importación se detuvo. {errorImportar.message}</p>
          <p className="mt-1 font-normal">Podés volver a importar: empieza de cero.</p>
        </Aviso>
      )}
      {!importando && terminado && datos && !estado.isError && (
        <Aviso tono={todoCoincide(comparacion) ? "emerald" : "amber"} role="status">
          {todoCoincide(comparacion)
            ? "Importación terminada. Todas las cantidades coinciden."
            : "Importación terminada, pero hay cantidades que no coinciden."}
        </Aviso>
      )}
      {estado.isError && (
        <Aviso tono="rose" role="alert">
          No se pudieron actualizar las cantidades. {estado.error.message}{" "}
          <button type="button" onClick={() => void estado.refetch()} className="font-semibold underline underline-offset-2">
            Reintentar
          </button>
        </Aviso>
      )}
      {cerrar.isError && (
        <Aviso tono="rose" role="alert">
          No se pudo cerrar el traspaso. {cerrar.error.message}
        </Aviso>
      )}

      <TablaCantidades filas={comparacion} conArchivo={datos !== null} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {iniciadoEn ? (
            <>
              Última importación: <span className={NUM_CLASS}>{fechaHora(iniciadoEn)}</span>
            </>
          ) : (
            "Todavía no se importó nada."
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!datos || ocupado}
            aria-busy={importando}
            onClick={() => {
              if (!datos) return;
              cerrar.reset();
              importar(datos);
            }}
            className={BOTON_PRIMARIO}
          >
            {importando ? (
              <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <DatabaseZap aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            )}
            {importando ? "Importando…" : "Importar"}
          </button>
          <button
            type="button"
            disabled={!puedeCerrar}
            aria-busy={cerrar.isPending}
            onClick={() => setConfirmando(true)}
            className={BOTON_PELIGRO}
          >
            <Lock aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            {cerrar.isPending ? "Cerrando…" : "Cerrar traspaso"}
          </button>
        </div>
      </div>

      {datos && (
        <Confirmacion
          abierto={confirmando}
          titulo="Cerrar el traspaso"
          mensaje={
            <>
              <p>
                El próximo movimiento va a ser el{" "}
                <span className={cn(NUM_CLASS, "font-semibold text-foreground")}>{datos.ultimoMovimiento + 1}</span> y las
                hojas de ruta siguen desde la última importada.
              </p>
              <p className="mt-2">Después de cerrar no se puede volver a importar.</p>
            </>
          }
          textoConfirmar="Cerrar traspaso"
          pendiente={!puedeCerrar}
          onConfirmar={() => {
            setConfirmando(false);
            cerrar.mutate(datos.ultimoMovimiento);
          }}
          onCancelar={() => setConfirmando(false)}
        />
      )}
    </div>
  );
}

function Progreso({ avance: { tanda, hechas, total } }: { avance: AvanceTraspaso }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-blue-500/40 bg-blue-500/10 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-foreground">
        <span className="font-medium">
          {tanda ? (
            <>
              {ETIQUETA_TIPO[tanda.tipo]}: tanda <span className={NUM_CLASS}>{tanda.numero}</span> de{" "}
              <span className={NUM_CLASS}>{tanda.de}</span>
            </>
          ) : hechas === 0 ? (
            "Borrando lo importado antes…"
          ) : (
            "Comparando cantidades…"
          )}
        </span>
        <span className={cn(NUM_CLASS, "font-semibold text-blue-700 dark:text-blue-300")}>
          {hechas} / {total}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Tandas importadas"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={hechas}
        className="h-2 overflow-hidden rounded-full bg-blue-500/15"
      >
        <div
          className="h-full origin-left rounded-full bg-blue-500 transition-transform duration-150 ease-out"
          style={{ transform: `scaleX(${Math.max(hechas / Math.max(total, 1), 0.02)})` }}
        />
      </div>
    </div>
  );
}
