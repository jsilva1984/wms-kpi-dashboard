"use client";

import { useState } from "react";
import { FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { z } from "zod";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, Dialogo } from "@/components/admin/primitivas";
import { ProgresoWms } from "@/components/seguimiento/ProgresoWms";
import { entero, NUM } from "@/components/seguimiento/comunes";
import { useImportarSeguimiento } from "@/hooks/queries/useSeguimiento";
import { esXlsx, leerLibroXlsx, XlsxError } from "@/lib/maestros/leerXlsx";
import { filasDesdeLibro } from "@/lib/seguimiento/excel";
import { cn } from "@/lib/utils";

/** Tope del contrato (`ImportarSeguimientoBodySchema.filas.max`). */
const MAX_FILAS = 5000;
/** Cuántos contenedores duplicados se listan en el resumen. */
const MAX_DUP_LISTA = 12;

type Lectura = ReturnType<typeof filasDesdeLibro> & { unidades: number };

function mensajeLectura(err: unknown): string {
  if (err instanceof XlsxError) return err.message;
  if (err instanceof z.ZodError) {
    const issue = err.issues[0];
    const campo = issue?.path.map(String).join(".") ?? "";
    return `El Excel tiene un dato inválido${campo ? ` en "${campo}"` : ""}: ${issue?.message ?? "revisá el archivo"}.`;
  }
  return "No se pudo leer el Excel.";
}

/** Montar con `key` distinta en cada apertura para reiniciar el estado. */
function DialogoImportar({
  abierto,
  onCerrar,
  onImportado,
}: {
  abierto: boolean;
  onCerrar: () => void;
  onImportado: (id: string) => void;
}) {
  const importar = useImportarSeguimiento({ onVista: onImportado });
  const [archivo, setArchivo] = useState<string | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [errorLectura, setErrorLectura] = useState<string | null>(null);
  const [lectura, setLectura] = useState<Lectura | null>(null);

  const pendiente = importar.isPending;

  function leerArchivo(file: File | undefined) {
    setErrorLectura(null);
    setLectura(null);
    importar.reset();
    if (!file) return;
    if (!esXlsx(file)) {
      setErrorLectura("Elegí un archivo Excel (.xlsx).");
      return;
    }
    setArchivo(file.name);
    setLeyendo(true);
    file
      .arrayBuffer()
      .then(leerLibroXlsx)
      .then((libro) => {
        const r = filasDesdeLibro(libro);
        setLectura({ ...r, unidades: r.filas.reduce((s, f) => s + f.unidades, 0) });
      })
      .catch((err: unknown) => setErrorLectura(mensajeLectura(err)))
      .finally(() => setLeyendo(false));
  }

  function cerrar() {
    if (pendiente) return;
    onCerrar();
  }

  const demasiadas = lectura !== null && lectura.filas.length > MAX_FILAS;
  const vacia = lectura !== null && lectura.filas.length === 0;
  const puedeConfirmar = lectura !== null && !vacia && !demasiadas && !pendiente && !leyendo && archivo !== null;
  const hojas = lectura ? Object.entries(lectura.porHoja) : [];

  return (
    <Dialogo
      abierto={abierto}
      onCerrar={cerrar}
      titulo="Importar Excel de pedidos a locales"
      descripcion="Se leen todas las hojas con las columnas contenedor y ENVIAR A. El archivo se lee en tu navegador; después se consulta el WMS para cada contenedor."
      acento="blue"
      ancho="3xl"
    >
      <div className="flex flex-col gap-4">
        <label
          className={cn(
            "flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border px-4 py-6 text-center transition-colors duration-150 ease-out hover:border-blue-500/50 hover:bg-blue-500/5",
            (pendiente || leyendo) && "pointer-events-none opacity-60"
          )}
        >
          {leyendo ? (
            <Loader2 className="h-5 w-5 animate-spin text-blue-600 dark:text-blue-400" strokeWidth={1.75} />
          ) : (
            <FileSpreadsheet className="h-5 w-5 text-blue-600 dark:text-blue-400" strokeWidth={1.75} />
          )}
          <span className="text-sm font-medium text-foreground">
            {leyendo ? `Leyendo ${archivo ?? "archivo"}…` : (archivo ?? "Elegí el archivo .xlsx")}
          </span>
          <span className="text-xs text-muted-foreground">
            Columna A = origen, más contenedor, ENVIAR A, Total y Observacion (opcional).
          </span>
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            disabled={pendiente || leyendo}
            onChange={(e) => leerArchivo(e.target.files?.[0])}
          />
        </label>

        {errorLectura && (
          <Aviso tono="rose" role="alert">
            {errorLectura}
          </Aviso>
        )}

        {lectura && (
          <div className="flex flex-col gap-3">
            <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
              <span className={cn(NUM, "font-semibold text-blue-600 dark:text-blue-400")}>
                {entero(lectura.filas.length)}
              </span>
              contenedores
              <span aria-hidden>·</span>
              <span className={cn(NUM, "font-semibold text-foreground")}>{entero(lectura.unidades)}</span>
              unidades
            </p>

            {hojas.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-xs">
                  <caption className="sr-only">Contenedores leídos por hoja</caption>
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                      <th scope="col" className="px-3 py-2">Hoja</th>
                      <th scope="col" className="px-3 py-2 text-right">Contenedores</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hojas.map(([nombre, n]) => (
                      <tr key={nombre} className="border-b border-border/60 last:border-b-0">
                        <td className="px-3 py-1.5 font-medium text-foreground">{nombre}</td>
                        <td
                          className={cn(
                            NUM,
                            "px-3 py-1.5 text-right font-semibold",
                            n > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                          )}
                        >
                          {entero(n)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {lectura.hojasIgnoradas.length > 0 && (
              <Aviso tono="amber">
                {lectura.hojasIgnoradas.length === 1 ? "Hoja ignorada" : "Hojas ignoradas"} (sin columnas
                contenedor / ENVIAR A): <span className="font-semibold">{lectura.hojasIgnoradas.join(", ")}</span>
              </Aviso>
            )}

            {lectura.duplicados.length > 0 && (
              <Aviso tono="amber">
                <span className={NUM}>{entero(lectura.duplicados.length)}</span>{" "}
                {lectura.duplicados.length === 1 ? "contenedor duplicado descartado" : "contenedores duplicados descartados"}{" "}
                (se queda la primera aparición):{" "}
                <span className={cn(NUM, "font-semibold")}>
                  {lectura.duplicados.slice(0, MAX_DUP_LISTA).join(", ")}
                  {lectura.duplicados.length > MAX_DUP_LISTA && "…"}
                </span>
              </Aviso>
            )}

            {vacia && (
              <Aviso tono="rose" role="alert">
                El archivo no tiene contenedores para importar. Revisá que alguna hoja tenga las columnas
                contenedor y ENVIAR A.
              </Aviso>
            )}
            {demasiadas && (
              <Aviso tono="rose" role="alert">
                El archivo tiene <span className={NUM}>{entero(lectura.filas.length)}</span> contenedores; el
                máximo por importación es <span className={NUM}>{entero(MAX_FILAS)}</span>.
              </Aviso>
            )}
          </div>
        )}

        {pendiente && <ProgresoWms texto="Importando y consultando el WMS…" />}

        {importar.error && (
          <Aviso tono="rose" role="alert">
            {importar.error.message}
          </Aviso>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={cerrar} disabled={pendiente} className={BOTON_SECUNDARIO}>
            Cancelar
          </button>
          <button
            type="button"
            disabled={!puedeConfirmar}
            aria-busy={pendiente}
            onClick={() => {
              if (!lectura || !archivo || !puedeConfirmar) return;
              importar.mutate(
                { archivo: archivo.slice(0, 250), filas: lectura.filas },
                { onSuccess: () => onCerrar() }
              );
            }}
            className={BOTON_PRIMARIO}
          >
            {pendiente ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <Upload className="h-4 w-4" strokeWidth={1.75} />
            )}
            {pendiente ? "Importando…" : "Importar"}
            {lectura && lectura.filas.length > 0 && !pendiente && (
              <span className={NUM}>({entero(lectura.filas.length)})</span>
            )}
          </button>
        </div>
      </div>
    </Dialogo>
  );
}

/** Botón "Importar Excel" + diálogo con resumen previo. */
export function ImportarSeguimientoBoton({
  onImportado,
  deshabilitado,
  variante = "secundario",
}: {
  onImportado: (id: string) => void;
  deshabilitado?: boolean;
  variante?: "primario" | "secundario";
}) {
  const [abierto, setAbierto] = useState(false);
  const [apertura, setApertura] = useState(0);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setApertura((n) => n + 1);
          setAbierto(true);
        }}
        disabled={deshabilitado}
        className={
          variante === "primario"
            ? BOTON_PRIMARIO
            : cn(BOTON_SECUNDARIO, "border-blue-500/40 hover:border-blue-500 hover:bg-blue-500/10")
        }
      >
        <FileSpreadsheet
          aria-hidden
          className={cn("h-4 w-4", variante === "secundario" && "text-blue-500")}
          strokeWidth={1.75}
        />
        Importar Excel
      </button>
      <DialogoImportar
        key={apertura}
        abierto={abierto}
        onCerrar={() => setAbierto(false)}
        onImportado={onImportado}
      />
    </>
  );
}
