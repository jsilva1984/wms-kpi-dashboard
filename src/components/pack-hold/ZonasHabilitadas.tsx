"use client";

import { useId, useState, type ChangeEvent } from "react";
import { FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, Confirmacion, Switch } from "@/components/admin/primitivas";
import { NUM, TARJETA } from "@/components/expedicion/comunes";
import { mensajeDe } from "@/components/expedicion/generador/formulario";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import { FILA_CLASS, TABLA_CLASS, TablaContenedor, TdNum, Th } from "@/components/noecom/TablaMetricas";
import { PackHoldSkeleton } from "@/components/pack-hold/PackHoldSkeleton";
import { fechaHora } from "@/components/planificar/comunes";
import { resultadoIncierto } from "@/hooks/queries/useHojasRuta";
import { useCambiarZona, useImportarLayout, useZonasPackHold } from "@/hooks/queries/usePackHold";
import { fmtEntero } from "@/lib/format";
import { esXlsx, leerLibroXlsx } from "@/lib/maestros/leerXlsx";
import { leerLayout, type LayoutLeido } from "@/lib/pack-hold/vista";
import { cn } from "@/lib/utils";
import { ZONA_EXCLUIDA, type LayoutResponse, type ZonasResponse } from "@/schemas/pack-hold/packHold";

const Num = ({ children }: { children: number }) => (
  <span className={cn(NUM, "font-semibold")}>{fmtEntero.format(children)}</span>
);
const posicionesTexto = (n: number) => (n === 1 ? "posición" : "posiciones");
const zonasTexto = (n: number) => (n === 1 ? "zona" : "zonas");
const filasTexto = (n: number) => (n === 1 ? "fila" : "filas");

/* ---------------- Importar el layout ---------------- */

interface ArchivoLeido extends LayoutLeido {
  archivo: string;
}

async function leerArchivo(archivo: File): Promise<ArchivoLeido> {
  if (!esXlsx(archivo)) throw new Error("Elegí un Excel .xlsx.");
  let hojas: Awaited<ReturnType<typeof leerLibroXlsx>>;
  try {
    hojas = await leerLibroXlsx(await archivo.arrayBuffer());
  } catch {
    throw new Error("No se pudo leer el Excel. Abrilo, guardalo de nuevo como .xlsx y volvé a elegirlo.");
  }
  return { archivo: archivo.name, ...leerLayout(hojas) };
}

function VistaPrevia({
  leido,
  onImportar,
  onDescartar,
}: {
  leido: ArchivoLeido;
  onImportar: () => void;
  onDescartar: () => void;
}) {
  const { repetidas, incompletas, excluidas } = leido;
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-violet-500/30 bg-violet-500/5 p-4">
      <div role="status" className="text-sm text-foreground">
        <p className="font-semibold break-all">{leido.archivo}</p>
        <p className="mt-0.5">
          <Num>{leido.filas.length}</Num> {posicionesTexto(leido.filas.length)} en <Num>{leido.zonas.length}</Num>{" "}
          {zonasTexto(leido.zonas.length)}
        </p>
      </div>
      <ul className="flex flex-wrap gap-2">
        {leido.zonas.map((z) => (
          <li key={z.zona} className="rounded-md border border-violet-500/30 bg-card px-2 py-1 text-xs text-foreground">
            {z.zona} <span className={cn(NUM, "text-violet-700 dark:text-violet-300")}>{fmtEntero.format(z.posiciones)}</span>
          </li>
        ))}
      </ul>
      {repetidas + incompletas + excluidas > 0 && (
        <Aviso tono="amber">
          <ul className="flex flex-col gap-1">
            {repetidas > 0 && (
              <li>
                <Num>{repetidas}</Num> {filasTexto(repetidas)} con la posición repetida: vale la última.
              </li>
            )}
            {incompletas > 0 && (
              <li>
                <Num>{incompletas}</Num> {filasTexto(incompletas)} sin posición o sin zona: no se importan.
              </li>
            )}
            {excluidas > 0 && (
              <li>
                <Num>{excluidas}</Num> {filasTexto(excluidas)} de la zona {ZONA_EXCLUIDA}: no se importan.
              </li>
            )}
          </ul>
        </Aviso>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onDescartar} className={BOTON_SECUNDARIO}>
          Descartar
        </button>
        <button type="button" onClick={onImportar} className={BOTON_PRIMARIO}>
          <Upload aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          Importar layout
        </button>
      </div>
    </div>
  );
}

function ResultadoImportacion({ resultado, onCerrar }: { resultado: LayoutResponse; onCerrar: () => void }) {
  const { posiciones, zonas, ocupadasSinLayout } = resultado;
  return (
    <>
      <Aviso tono="emerald" onCerrar={onCerrar}>
        Se importó el layout: <Num>{posiciones}</Num> {posicionesTexto(posiciones)} en <Num>{zonas}</Num> {zonasTexto(zonas)}.
        Las zonas nuevas quedan apagadas.
      </Aviso>
      {ocupadasSinLayout.length > 0 && (
        <Aviso tono="amber">
          <p>
            <Num>{ocupadasSinLayout.length}</Num> {posicionesTexto(ocupadasSinLayout.length)} con guías no{" "}
            {ocupadasSinLayout.length === 1 ? "está" : "están"} en el layout nuevo. Siguen ocupadas hasta que las liberes:
          </p>
          <p className={cn(NUM, "mt-1 font-normal break-words")}>{ocupadasSinLayout.join(", ")}</p>
        </Aviso>
      )}
    </>
  );
}

function TarjetaLayout({ datos }: { datos: ZonasResponse }) {
  const id = useId();
  const importar = useImportarLayout();
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leido, setLeido] = useState<ArchivoLeido | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const ocupado = leyendo || importar.isPending;

  const elegir = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    setLeyendo(true);
    setError(null);
    setLeido(null);
    importar.reset();
    try {
      setLeido(await leerArchivo(archivo));
    } catch (err) {
      setError(mensajeDe(err));
    }
    setLeyendo(false);
  };

  const confirmar = () => {
    if (!leido || importar.isPending) return;
    setError(null);
    importar.mutate(leido.filas, {
      onSuccess: () => setLeido(null),
      onError: (e) =>
        setError(
          `${resultadoIncierto(e) ? "No se sabe si se importó: fijate en la fecha de la última importación." : "No se importó el layout."} ${e.message}`
        ),
      onSettled: () => setConfirmando(false),
    });
  };

  return (
    <section aria-label="Layout de posiciones" className={cn(TARJETA, "border-t-violet-500")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-600 dark:text-violet-400">
            <FileSpreadsheet aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-foreground">Layout de posiciones</h2>
            <p className="text-sm text-muted-foreground">
              {datos.layoutEn ? (
                <>
                  Última importación: <span className={cn(NUM, "text-foreground")}>{fechaHora(datos.layoutEn)}</span>
                  {datos.layoutPor && <> · {datos.layoutPor}</>}
                </>
              ) : (
                "Todavía no se importó. Sin layout no se puede ubicar ninguna guía."
              )}
            </p>
          </div>
        </div>
        <label
          htmlFor={id}
          className={cn(
            BOTON_SECUNDARIO,
            "cursor-pointer has-focus-visible:ring-2 has-focus-visible:ring-violet-500",
            ocupado && "pointer-events-none opacity-60"
          )}
        >
          {leyendo ? (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <Upload aria-hidden className="h-4 w-4 text-violet-600 dark:text-violet-400" strokeWidth={1.75} />
          )}
          {leyendo ? "Leyendo…" : "Elegir Excel"}
          <input
            id={id}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            onChange={(e) => void elegir(e)}
            disabled={ocupado}
          />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">Un .xlsx con las columnas Nave, Ubicación y Zona.</p>

      {error && (
        <Aviso tono="rose" role="alert" onCerrar={() => setError(null)}>
          {error}
        </Aviso>
      )}
      {leido && (
        <VistaPrevia leido={leido} onImportar={() => setConfirmando(true)} onDescartar={() => setLeido(null)} />
      )}
      <div aria-live="polite" className={cn("flex flex-col gap-3", !importar.data && "sr-only")}>
        {importar.data && <ResultadoImportacion resultado={importar.data} onCerrar={() => importar.reset()} />}
      </div>

      <Confirmacion
        abierto={confirmando}
        titulo="Importar layout"
        mensaje={
          leido && (
            <>
              Se reemplaza el layout completo por <Num>{leido.filas.length}</Num> {posicionesTexto(leido.filas.length)} en{" "}
              <Num>{leido.zonas.length}</Num> {zonasTexto(leido.zonas.length)}. Lo que no esté en el archivo deja de existir.
            </>
          )
        }
        textoConfirmar={importar.isPending ? "Importando…" : "Reemplazar layout"}
        pendiente={importar.isPending}
        onConfirmar={confirmar}
        onCancelar={() => setConfirmando(false)}
      />
    </section>
  );
}

/* ---------------- Zonas ---------------- */

function TablaZonas({ datos, actualizando }: { datos: ZonasResponse; actualizando: boolean }) {
  const cambiar = useCambiarZona();
  // Hasta que llega la lista nueva se muestra lo recién elegido: si no, el switch vuelve atrás un instante.
  const elegido = cambiar.isPending || (cambiar.isSuccess && actualizando) ? cambiar.variables : undefined;

  return (
    <div className="flex flex-col gap-3">
      {cambiar.isError && (
        <Aviso tono="rose" role="alert" onCerrar={() => cambiar.reset()}>
          {resultadoIncierto(cambiar.error) ? "No se sabe si cambió" : "No se cambió"} la zona {cambiar.variables?.zona}.{" "}
          {cambiar.error.message}
        </Aviso>
      )}
      <TablaContenedor
        titulo="Zonas"
        descripcion="Apagar una zona no mueve ni libera lo que ya está guardado."
        acento="violet"
      >
        {datos.zonas.length === 0 ? (
          <EstadoVacio mensaje="No hay zonas. Importá el layout para verlas." />
        ) : (
          <table className={cn(TABLA_CLASS, "min-w-[520px]")}>
            <thead>
              <tr>
                <Th>Zona</Th>
                <Th numerico>Posiciones</Th>
                <Th numerico>Ocupadas</Th>
                <Th className="text-right">Habilitada</Th>
              </tr>
            </thead>
            <tbody>
              {datos.zonas.map((z) => {
                const activa = elegido?.zona === z.zona ? elegido.habilitada : z.habilitada;
                return (
                  <tr key={z.zona} className={FILA_CLASS}>
                    <th scope="row" className="px-3 py-2 text-left font-medium text-foreground">
                      {z.zona}
                    </th>
                    <TdNum valor={z.posiciones} />
                    <TdNum
                      valor={z.ocupadas}
                      className={z.ocupadas > 0 ? "font-semibold text-violet-700 dark:text-violet-300" : "text-muted-foreground"}
                    />
                    <td className="px-3 py-2">
                      <div className="flex justify-end">
                        <Switch
                          activo={activa}
                          onCambiar={(habilitada) => cambiar.mutate({ zona: z.zona, habilitada })}
                          etiqueta={`Habilitar la zona ${z.zona}`}
                          disabled={cambiar.isPending}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </TablaContenedor>
    </div>
  );
}

export function ZonasHabilitadas() {
  const query = useZonasPackHold();
  if (query.isPending) return <PackHoldSkeleton />;
  return (
    <div className="flex flex-col gap-6">
      {query.isError && (
        <ErrorCarga
          error={query.error}
          onReintentar={() => void query.refetch()}
          reintentando={query.isFetching}
          titulo="No se pudieron cargar las zonas"
        />
      )}
      {query.data && (
        <>
          <TarjetaLayout datos={query.data} />
          <TablaZonas datos={query.data} actualizando={query.isFetching} />
        </>
      )}
    </div>
  );
}
