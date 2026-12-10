"use client";

import { useMemo, useState } from "react";
import { ClipboardPaste, FileUp, Loader2, Upload } from "lucide-react";
import type { z } from "zod";
import {
  Aviso,
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  Dialogo,
  NUM_CLASS,
} from "@/components/admin/primitivas";
import { fmtEntero } from "@/lib/format";
import { esXlsx, xlsxATexto, XlsxError } from "@/lib/maestros/leerXlsx";
import { mapearAlias, parsearTabla, tieneColumna } from "@/lib/maestros/parsearTabla";
import { cn } from "@/lib/utils";

const MAX_ERRORES_VISIBLES = 10;
const FILAS_VISTA_PREVIA = 10;

type Modo = "archivo" | "pegar";

export interface ColumnaVista<K extends string> {
  clave: K;
  etiqueta: string;
  mono?: boolean;
}

export interface ImportarTablaDialogProps<K extends string, T> {
  abierto: boolean;
  onCerrar: () => void;
  titulo: string;
  descripcion: React.ReactNode;
  acento: "blue" | "violet";
  /** Advertencia destacada (qué hace la importación con los datos existentes). */
  advertencia: React.ReactNode;
  /** Clave canónica → encabezados normalizados aceptados. */
  alias: Record<K, readonly string[]>;
  /** Claves obligatorias: tienen que existir como columna. Las demás: "" → null. */
  requeridas: readonly NoInfer<K>[];
  columnasVista: readonly ColumnaVista<NoInfer<K>>[];
  maxFilas: number;
  /** Schema de UNA fila (p. ej. `ClienteImportSchema`). */
  schema: z.ZodType<T>;
  /** Ejemplo de encabezados para el placeholder del textarea. */
  ejemplo: string;
  pendiente: boolean;
  errorServidor: string | null;
  onImportar: (filas: T[]) => void;
}

interface ErrorFila {
  linea: number;
  mensaje: string;
}

interface Analisis<K extends string, T> {
  filasMapeadas: Record<K, string>[];
  validas: T[];
  errores: ErrorFila[];
  /** Error general (sin columnas, demasiadas filas…): bloquea la importación. */
  errorGeneral: string | null;
}

function mensajeIssue(issue: {
  code: string;
  path: ReadonlyArray<PropertyKey>;
  message: string;
}): string {
  const campo = typeof issue.path[0] === "string" ? issue.path[0] : "";
  if (issue.code === "too_big" && "maximum" in issue) {
    return `"${campo}" supera ${String(issue.maximum)} caracteres.`;
  }
  return campo && !issue.message.startsWith("Falta") ? `${campo}: ${issue.message}` : issue.message;
}

/** Montar con `key` distinta en cada apertura para reiniciar el estado. */
export function ImportarTablaDialog<K extends string, T>({
  abierto,
  onCerrar,
  titulo,
  descripcion,
  acento,
  advertencia,
  alias,
  requeridas,
  columnasVista,
  maxFilas,
  schema,
  ejemplo,
  pendiente,
  errorServidor,
  onImportar,
}: ImportarTablaDialogProps<K, T>) {
  const [modo, setModo] = useState<Modo>("archivo");
  const [texto, setTexto] = useState("");
  const [archivo, setArchivo] = useState<string | null>(null);
  const [errorLectura, setErrorLectura] = useState<string | null>(null);

  const analisis = useMemo<Analisis<K, T> | null>(() => {
    if (texto.trim() === "") return null;
    const { encabezados, filas } = parsearTabla(texto);

    const faltantes = requeridas.filter((k) => !tieneColumna(encabezados, alias[k]));
    if (faltantes.length > 0) {
      return {
        filasMapeadas: [],
        validas: [],
        errores: [],
        errorGeneral: `Falta la columna ${faltantes
          .map((k) => `"${k}" (acepta: ${alias[k].join(", ")})`)
          .join(" y ")}. Encabezados leídos: ${encabezados.join(", ") || "ninguno"}.`,
      };
    }
    if (filas.length === 0) {
      return { filasMapeadas: [], validas: [], errores: [], errorGeneral: "El archivo no tiene filas." };
    }
    if (filas.length > maxFilas) {
      return {
        filasMapeadas: [],
        validas: [],
        errores: [],
        errorGeneral: `El archivo tiene ${fmtEntero.format(filas.length)} filas; el máximo es ${fmtEntero.format(maxFilas)}.`,
      };
    }

    const filasMapeadas = filas.map((f) => mapearAlias(f, alias));
    const validas: T[] = [];
    const errores: ErrorFila[] = [];
    filasMapeadas.forEach((fila, idx) => {
      const entrada: Record<string, string | null> = {};
      for (const k of Object.keys(fila) as K[]) {
        const v = fila[k];
        entrada[k] = v === "" && !requeridas.includes(k) ? null : v;
      }
      const r = schema.safeParse(entrada);
      if (r.success) validas.push(r.data);
      // Línea 1 = encabezados (supone que no hay líneas vacías intermedias).
      else errores.push({ linea: idx + 2, mensaje: r.error.issues.map(mensajeIssue).join(" ") });
    });
    return { filasMapeadas, validas, errores, errorGeneral: null };
  }, [texto, alias, requeridas, maxFilas, schema]);

  function leerArchivo(file: File | undefined) {
    setErrorLectura(null);
    if (!file) return;
    if (esXlsx(file)) {
      // Excel (.xlsx): primera hoja → TSV, así pasa por el mismo análisis que el CSV.
      file
        .arrayBuffer()
        .then(xlsxATexto)
        .then((t) => {
          setArchivo(file.name);
          setTexto(t);
        })
        .catch((err: unknown) =>
          setErrorLectura(err instanceof XlsxError ? err.message : "No se pudo leer el Excel."),
        );
      return;
    }
    const lector = new FileReader();
    lector.onload = () => {
      setArchivo(file.name);
      setTexto(typeof lector.result === "string" ? lector.result : "");
    };
    lector.onerror = () => setErrorLectura("No se pudo leer el archivo.");
    lector.readAsText(file, "UTF-8");
  }

  function cambiarModo(m: Modo) {
    setModo(m);
    setTexto("");
    setArchivo(null);
    setErrorLectura(null);
  }

  function cerrar() {
    if (pendiente) return;
    onCerrar();
  }

  const puedeImportar =
    analisis !== null &&
    analisis.errorGeneral === null &&
    analisis.errores.length === 0 &&
    analisis.validas.length > 0 &&
    !pendiente;

  const tabActiva =
    acento === "violet"
      ? "border-violet-500 bg-violet-500/10 text-violet-700 dark:text-violet-300"
      : "border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300";

  return (
    <Dialogo
      abierto={abierto}
      onCerrar={cerrar}
      titulo={titulo}
      descripcion={descripcion}
      acento={acento}
      ancho="3xl"
    >
      <div className="flex flex-col gap-4">
        <Aviso tono="amber">{advertencia}</Aviso>

        <div role="tablist" aria-label="Origen de los datos" className="flex gap-2">
          {(
            [
              { id: "archivo", texto: "Subir archivo", icono: FileUp },
              { id: "pegar", texto: "Pegar desde Excel", icono: ClipboardPaste },
            ] as const
          ).map(({ id, texto: t, icono: Icono }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={modo === id}
              onClick={() => cambiarModo(id)}
              disabled={pendiente}
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-semibold transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                modo === id ? tabActiva : "border-border text-muted-foreground hover:bg-muted/50"
              )}
            >
              <Icono className="h-4 w-4" strokeWidth={1.75} />
              {t}
            </button>
          ))}
        </div>

        {modo === "archivo" ? (
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border px-4 py-6 text-center transition-colors duration-150 ease-out hover:border-blue-500/50 hover:bg-blue-500/5">
            <Upload className="h-5 w-5 text-blue-600 dark:text-blue-400" strokeWidth={1.75} />
            <span className="text-sm font-medium text-foreground">
              {archivo ?? "Elegí un archivo .xlsx, .csv o .txt (UTF-8)"}
            </span>
            <span className="text-xs text-muted-foreground">
              Excel (.xlsx) o texto separado por coma, punto y coma o tabulación. Primera fila: encabezados.
            </span>
            <input
              type="file"
              accept=".xlsx,.csv,.txt,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              disabled={pendiente}
              onChange={(e) => leerArchivo(e.target.files?.[0])}
            />
          </label>
        ) : (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="importar-pegado" className="text-sm font-medium text-foreground">
              Pegá las celdas copiadas de Excel (con la fila de encabezados)
            </label>
            <textarea
              id="importar-pegado"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              rows={7}
              spellCheck={false}
              placeholder={ejemplo}
              disabled={pendiente}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs text-foreground placeholder:text-muted-foreground/70 focus-visible:border-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30"
            />
          </div>
        )}

        {errorLectura && (
          <Aviso tono="rose" role="alert">
            {errorLectura}
          </Aviso>
        )}

        {analisis?.errorGeneral && (
          <Aviso tono="rose" role="alert">
            {analisis.errorGeneral}
          </Aviso>
        )}

        {analisis && analisis.errorGeneral === null && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              <span className={cn(NUM_CLASS, "font-semibold text-foreground")}>
                {fmtEntero.format(analisis.filasMapeadas.length)}
              </span>{" "}
              filas leídas ·{" "}
              <span className={cn(NUM_CLASS, "font-semibold text-emerald-600 dark:text-emerald-400")}>
                {fmtEntero.format(analisis.validas.length)}
              </span>{" "}
              válidas ·{" "}
              <span
                className={cn(
                  NUM_CLASS,
                  "font-semibold",
                  analisis.errores.length > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-muted-foreground"
                )}
              >
                {fmtEntero.format(analisis.errores.length)}
              </span>{" "}
              con errores
            </p>

            {analisis.errores.length > 0 && (
              <Aviso tono="rose" role="alert">
                <ul className="flex flex-col gap-0.5">
                  {analisis.errores.slice(0, MAX_ERRORES_VISIBLES).map((e) => (
                    <li key={e.linea}>
                      Línea <span className={NUM_CLASS}>{e.linea}</span>: {e.mensaje}
                    </li>
                  ))}
                </ul>
                {analisis.errores.length > MAX_ERRORES_VISIBLES && (
                  <p className="mt-1 text-xs">
                    …y{" "}
                    <span className={NUM_CLASS}>
                      {fmtEntero.format(analisis.errores.length - MAX_ERRORES_VISIBLES)}
                    </span>{" "}
                    errores más.
                  </p>
                )}
              </Aviso>
            )}

            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-xs">
                <caption className="sr-only">Vista previa de las primeras filas</caption>
                <thead>
                  <tr className="border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <th scope="col" className="px-3 py-2 text-right">#</th>
                    {columnasVista.map((c) => (
                      <th key={c.clave} scope="col" className="px-3 py-2">
                        {c.etiqueta}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {analisis.filasMapeadas.slice(0, FILAS_VISTA_PREVIA).map((f, i) => (
                    <tr key={i} className="border-b border-border/60 last:border-b-0">
                      <td className={cn(NUM_CLASS, "px-3 py-1.5 text-right text-muted-foreground")}>
                        {i + 2}
                      </td>
                      {columnasVista.map((c) => (
                        <td
                          key={c.clave}
                          className={cn(
                            "max-w-[220px] truncate px-3 py-1.5 text-foreground",
                            c.mono && NUM_CLASS
                          )}
                          title={f[c.clave]}
                        >
                          {f[c.clave] || <span className="text-muted-foreground">—</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {errorServidor && (
          <Aviso tono="rose" role="alert">
            {errorServidor}
          </Aviso>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={cerrar} disabled={pendiente} className={BOTON_SECUNDARIO}>
            Cancelar
          </button>
          <button
            type="button"
            disabled={!puedeImportar}
            aria-busy={pendiente}
            onClick={() => {
              if (analisis && puedeImportar) onImportar(analisis.validas);
            }}
            className={BOTON_PRIMARIO}
          >
            {pendiente ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <Upload className="h-4 w-4" strokeWidth={1.75} />
            )}
            Importar
            {analisis && analisis.validas.length > 0 && (
              <span className={NUM_CLASS}>({fmtEntero.format(analisis.validas.length)})</span>
            )}
          </button>
        </div>
      </div>
    </Dialogo>
  );
}
