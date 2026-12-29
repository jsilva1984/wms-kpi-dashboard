"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, DatabaseZap, FileJson, Loader2, Lock, XCircle } from "lucide-react";

import { TablaSkeleton } from "@/components/admin/AdminSkeletons";
import { Aviso, BOTON_PELIGRO, BOTON_PRIMARIO, BOTON_SECUNDARIO, Confirmacion, NUM_CLASS } from "@/components/admin/primitivas";
import {
  useCerrarTraspaso,
  useEstadoTraspaso,
  useImportarTraspaso,
  type AvanceTraspaso,
} from "@/hooks/queries/useTraspaso";
import { compararCantidades, ETIQUETA_TIPO, todoCoincide, type FilaComparacion } from "@/lib/expedicion/traspaso";
import { fmtEntero, fmtFechaHora } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ArchivoTraspasoSchema, type ArchivoTraspaso } from "@/schemas/expedicion/traspaso";

const fechaHora = (iso: string) => fmtFechaHora.format(new Date(iso)).replace(",", "");

type Eleccion =
  | { fase: "vacio" }
  | { fase: "leyendo"; nombre: string }
  | { fase: "error"; nombre: string; mensaje: string }
  | { fase: "listo"; nombre: string; datos: ArchivoTraspaso };

async function leerArchivo(archivo: File): Promise<Eleccion> {
  const nombre = archivo.name;
  let json: unknown;
  try {
    json = JSON.parse(await archivo.text());
  } catch {
    return { fase: "error", nombre, mensaje: "No se pudo leer como JSON. Puede estar incompleto o ser otro archivo." };
  }
  const r = ArchivoTraspasoSchema.safeParse(json);
  if (r.success) return { fase: "listo", nombre, datos: r.data };
  const lugar = r.error.issues[0]?.path.join(".");
  return {
    fase: "error",
    nombre,
    mensaje: `No es un archivo de traspaso válido${lugar ? ` (revisá "${lugar}")` : ""}.`,
  };
}

export function TraspasoExpedicion() {
  const estado = useEstadoTraspaso();
  const { importar, avance, importando, terminado, error: errorImportar, limpiar } = useImportarTraspaso();
  const cerrar = useCerrarTraspaso();
  const [eleccion, setEleccion] = useState<Eleccion>({ fase: "vacio" });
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

  const elegir = async (archivo: File | undefined) => {
    if (!archivo) return;
    limpiar();
    cerrar.reset();
    setEleccion({ fase: "leyendo", nombre: archivo.name });
    setEleccion(await leerArchivo(archivo));
  };

  const bloquearArchivo = ocupado || eleccion.fase === "leyendo";

  return (
    <div className="flex flex-col gap-4">
      <label
        className={cn(
          "flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border bg-card px-4 py-6 text-center transition-colors duration-150 ease-out focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/30",
          bloquearArchivo ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-blue-500/50 hover:bg-blue-500/5"
        )}
      >
        <FileJson aria-hidden className="h-5 w-5 text-blue-600 dark:text-blue-400" strokeWidth={1.75} />
        <span className="text-sm font-medium text-foreground">
          {eleccion.fase === "vacio"
            ? "Elegí el archivo .json del traspaso"
            : eleccion.fase === "leyendo"
              ? `Leyendo ${eleccion.nombre}…`
              : eleccion.nombre}
        </span>
        {datos && (
          <span className="text-xs text-muted-foreground">
            Leído del Panel el <span className={NUM_CLASS}>{fechaHora(datos.leidoEn)}</span>
          </span>
        )}
        <input
          type="file"
          accept=".json,application/json"
          className="sr-only"
          disabled={bloquearArchivo}
          onChange={(e) => {
            const archivo = e.target.files?.[0];
            // Permite volver a elegir el mismo archivo ya corregido.
            e.target.value = "";
            void elegir(archivo);
          }}
        />
      </label>

      {eleccion.fase === "error" && (
        <Aviso tono="rose" role="alert">
          {eleccion.mensaje}
        </Aviso>
      )}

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

function TablaCantidades({ filas, conArchivo }: { filas: readonly FilaComparacion[]; conArchivo: boolean }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-muted-foreground">
            <th scope="col" className="px-4 py-2.5 text-left font-semibold">
              Dato
            </th>
            {conArchivo && (
              <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                En el archivo
              </th>
            )}
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">
              En el tablero
            </th>
            {conArchivo && (
              <th scope="col" className="px-4 py-2.5 text-left font-semibold">
                Resultado
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => {
            const Icono = f.coincide ? CheckCircle2 : XCircle;
            return (
              <tr key={f.clave} className="border-b border-border/60 last:border-b-0">
                <th scope="row" className="px-4 py-2.5 text-left font-medium text-foreground">
                  {f.etiqueta}
                </th>
                {conArchivo && (
                  <td className={cn(NUM_CLASS, "px-4 py-2.5 text-right text-foreground")}>
                    {f.archivo === null ? "" : fmtEntero.format(f.archivo)}
                  </td>
                )}
                <td className={cn(NUM_CLASS, "px-4 py-2.5 text-right font-semibold text-foreground")}>
                  {fmtEntero.format(f.tablero)}
                </td>
                {conArchivo && (
                  <td className="px-4 py-2.5">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 whitespace-nowrap font-medium",
                        f.coincide ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"
                      )}
                    >
                      <Icono aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                      {f.coincide ? "Coincide" : "No coincide"}
                    </span>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
