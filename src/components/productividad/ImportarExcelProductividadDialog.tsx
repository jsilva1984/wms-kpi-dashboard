"use client";

import { useState } from "react";
import { FileSpreadsheet, Loader2, Upload } from "lucide-react";
import {
  Aviso,
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  Dialogo,
  NUM_CLASS,
} from "@/components/admin/primitivas";
import { IngestaApiError } from "@/hooks/queries/useIngesta";
import {
  filasDeEjecucion,
  useEstadoProductividad,
  useImportarExcelProductividad,
} from "@/hooks/queries/useProductividad";
import { fmtEntero } from "@/lib/format";
import { esXlsx, leerLibroXlsx, XlsxError } from "@/lib/maestros/leerXlsx";
import { DIAS_EXCEL_MAX } from "@/lib/productividad/excel";
import { leerExcel, type ResultadoLecturaExcel } from "@/lib/productividad/leerExcel";
import { cn } from "@/lib/utils";
import type { HojaLeida } from "@/schemas/productividad/productividad";

/** Tope del contrato (`ImportarExcelBodySchema.filas.max`). */
const MAX_FILAS = 150_000;

/** Días inclusivos entre dos fechas ISO. */
function diasEntre(desde: string, hasta: string): number {
  const ms = (iso: string) => {
    const [a, m, d] = iso.split("-").map(Number);
    return Date.UTC(a ?? 0, (m ?? 1) - 1, d ?? 1);
  };
  return Math.round((ms(hasta) - ms(desde)) / 86_400_000) + 1;
}

/** 'YYYY-MM-DD' → 'DD/MM/AAAA'. */
function ddmmaaaa(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d ?? "??"}/${m ?? "??"}/${a ?? "????"}`;
}

const ESTADO_HOJA: Record<HojaLeida["estado"], { texto: string; clase: string }> = {
  ok: {
    texto: "OK",
    clase: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  "sin filas": {
    texto: "Sin filas",
    clase: "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  },
  ignorada: {
    texto: "Ignorada",
    clase: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  },
};

function claseArticulo(a: HojaLeida["articulo"]): string {
  switch (a) {
    case "ROPA":
      return "text-blue-600 dark:text-blue-400";
    case "SHOES":
      return "text-violet-600 dark:text-violet-400";
    case "MATERIALES":
      return "text-amber-600 dark:text-amber-400";
    case "según columna TIPO":
      return "text-emerald-600 dark:text-emerald-400";
    default:
      return "text-muted-foreground";
  }
}

const etiquetaArticulo = (a: HojaLeida["articulo"]): string =>
  a === null ? "—" : a === "según columna TIPO" ? "Según columna TIPO" : a.charAt(0) + a.slice(1).toLowerCase();

/* ---------------- Diálogo ---------------- */

/** Montar con `key` distinta en cada apertura para reiniciar el estado. */
function DialogoImportar({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const importar = useImportarExcelProductividad();
  const [archivo, setArchivo] = useState<string | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [errorLectura, setErrorLectura] = useState<string | null>(null);
  const [lectura, setLectura] = useState<ResultadoLecturaExcel | null>(null);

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
      .then((libro) => setLectura(leerExcel(libro, file.name)))
      .catch((err: unknown) =>
        setErrorLectura(err instanceof XlsxError ? err.message : "No se pudo leer el Excel.")
      )
      .finally(() => setLeyendo(false));
  }

  function cerrar() {
    if (pendiente) return;
    onCerrar();
  }

  const demasiadas = lectura !== null && lectura.filas > MAX_FILAS;
  const diasRango =
    lectura?.desde && lectura.hasta ? diasEntre(lectura.desde, lectura.hasta) : 0;
  const rangoLargo = diasRango > DIAS_EXCEL_MAX;
  const resultado = importar.data;
  const puedeImportar =
    lectura !== null &&
    lectura.body !== null &&
    !demasiadas &&
    !rangoLargo &&
    !pendiente &&
    !leyendo &&
    !resultado;

  return (
    <Dialogo
      abierto={abierto}
      onCerrar={cerrar}
      titulo="Importar Excel histórico"
      descripcion="Productividad del CD por hoja (Grupo A / B / C). El archivo se lee en tu navegador y se envía resumido."
      acento="violet"
      ancho="3xl"
    >
      <div className="flex flex-col gap-4">
        <Aviso tono="amber">
          Reemplaza los datos de cada marca + fecha + tipo de artículo que trae el archivo. Los días
          del rango quedan como cargados y el botón Actualizar no los vuelve a leer del WMS.
        </Aviso>

        <p className="text-xs text-muted-foreground">
          ¿Todavía no tenés el archivo? Generalo desde el WMS con el{" "}
          <a
            href="/herramientas/exportador-productividad.html"
            target="_blank"
            rel="noopener"
            className="font-medium text-blue-600 underline-offset-2 hover:underline dark:text-blue-400"
          >
            exportador de productividad
          </a>
          : lee los filtros de la pantalla Indicadores &gt; Productividad y baja el Excel listo para importar.
        </p>

        <label
          className={cn(
            "flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border px-4 py-6 text-center transition-colors duration-150 ease-out hover:border-violet-500/50 hover:bg-violet-500/5",
            (pendiente || leyendo) && "pointer-events-none opacity-60"
          )}
        >
          {leyendo ? (
            <Loader2 className="h-5 w-5 animate-spin text-violet-600 dark:text-violet-400" strokeWidth={1.75} />
          ) : (
            <FileSpreadsheet className="h-5 w-5 text-violet-600 dark:text-violet-400" strokeWidth={1.75} />
          )}
          <span className="text-sm font-medium text-foreground">
            {leyendo ? `Leyendo ${archivo ?? "archivo"}…` : (archivo ?? "Elegí el archivo .xlsx")}
          </span>
          <span className="text-xs text-muted-foreground">
            Columnas: usuario_nombre, fecha, marca, tipo_proceso, unidades y opcional tipo (encabezado
            en las primeras 10 filas de cada hoja).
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
              <span className={cn(NUM_CLASS, "font-semibold text-violet-600 dark:text-violet-400")}>
                {fmtEntero.format(lectura.filas)}
              </span>{" "}
              filas a importar
              {lectura.desde && lectura.hasta && (
                <>
                  <span aria-hidden>·</span>
                  del{" "}
                  <span className={cn(NUM_CLASS, "font-semibold text-foreground")}>
                    {ddmmaaaa(lectura.desde)}
                  </span>{" "}
                  al{" "}
                  <span className={cn(NUM_CLASS, "font-semibold text-foreground")}>
                    {ddmmaaaa(lectura.hasta)}
                  </span>
                </>
              )}
              <span aria-hidden>·</span>
              <span className={NUM_CLASS}>{fmtEntero.format(lectura.hojas.length)}</span>{" "}
              {lectura.hojas.length === 1 ? "hoja" : "hojas"}
            </p>

            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[640px] text-xs">
                <caption className="sr-only">Hojas leídas del archivo</caption>
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                    <th scope="col" className="px-3 py-2">Hoja</th>
                    <th scope="col" className="px-3 py-2">Artículo</th>
                    <th scope="col" className="px-3 py-2">Estado</th>
                    <th scope="col" className="px-3 py-2 text-right">Filas</th>
                    <th scope="col" className="px-3 py-2 text-right">Duplicadas</th>
                    <th scope="col" className="px-3 py-2 text-right">Inválidas</th>
                    <th scope="col" className="px-3 py-2">Rango</th>
                  </tr>
                </thead>
                <tbody>
                  {lectura.hojas.map((h, i) => (
                    <tr key={`${i}-${h.nombre}`} className="border-b border-border/60 last:border-b-0">
                      <td className="max-w-[200px] truncate px-3 py-1.5 font-medium text-foreground" title={h.nombre}>
                        {h.nombre}
                      </td>
                      <td className={cn("px-3 py-1.5 font-semibold", claseArticulo(h.articulo))}>
                        {etiquetaArticulo(h.articulo)}
                      </td>
                      <td className="px-3 py-1.5">
                        <span
                          className={cn(
                            "inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-semibold",
                            ESTADO_HOJA[h.estado].clase
                          )}
                        >
                          {ESTADO_HOJA[h.estado].texto}
                        </span>
                      </td>
                      <td className={cn(NUM_CLASS, "px-3 py-1.5 text-right font-semibold text-foreground")}>
                        {fmtEntero.format(h.filas)}
                      </td>
                      <td
                        className={cn(
                          NUM_CLASS,
                          "px-3 py-1.5 text-right",
                          h.duplicadas > 0 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"
                        )}
                      >
                        {fmtEntero.format(h.duplicadas)}
                      </td>
                      <td
                        className={cn(
                          NUM_CLASS,
                          "px-3 py-1.5 text-right",
                          h.invalidas > 0 ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground"
                        )}
                      >
                        {fmtEntero.format(h.invalidas)}
                      </td>
                      <td className={cn(NUM_CLASS, "whitespace-nowrap px-3 py-1.5 text-muted-foreground")}>
                        {h.desde && h.hasta ? `${ddmmaaaa(h.desde)} – ${ddmmaaaa(h.hasta)}` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {lectura.hojas.some((h) => h.duplicadas > 0) && (
              <p className="text-xs text-muted-foreground">
                Duplicadas: filas cuya marca + fecha + artículo ya vino en una hoja anterior del mismo
                archivo (se descartan).
              </p>
            )}

            {lectura.body === null && (
              <Aviso tono="rose" role="alert">
                El archivo no tiene filas válidas para importar. Revisá que cada hoja tenga las
                columnas usuario_nombre, fecha, marca, tipo_proceso y unidades.
              </Aviso>
            )}
            {demasiadas && (
              <Aviso tono="rose" role="alert">
                El archivo tiene <span className={NUM_CLASS}>{fmtEntero.format(lectura.filas)}</span>{" "}
                filas; el máximo por importación es{" "}
                <span className={NUM_CLASS}>{fmtEntero.format(MAX_FILAS)}</span>. Partilo en
                archivos más chicos.
              </Aviso>
            )}
            {rangoLargo && (
              <Aviso tono="rose" role="alert">
                El archivo abarca <span className={NUM_CLASS}>{fmtEntero.format(diasRango)}</span>{" "}
                días; el máximo por importación es{" "}
                <span className={NUM_CLASS}>{fmtEntero.format(DIAS_EXCEL_MAX)}</span>. Partilo en
                archivos de menos meses.
              </Aviso>
            )}
          </div>
        )}

        {importar.error && (
          <Aviso tono="rose" role="alert">
            {importar.error.message}
            {importar.error instanceof IngestaApiError && importar.error.codigo === "EN_CURSO" && (
              <> Esperá a que termine la actualización en curso y volvé a intentar.</>
            )}
          </Aviso>
        )}

        {resultado && (
          <Aviso tono="emerald" role="status">
            Importación lista:{" "}
            <span className={NUM_CLASS}>{fmtEntero.format(filasDeEjecucion(resultado))}</span> filas
            cargadas
            {lectura?.desde && lectura.hasta && (
              <>
                {" "}
                del <span className={NUM_CLASS}>{ddmmaaaa(lectura.desde)}</span> al{" "}
                <span className={NUM_CLASS}>{ddmmaaaa(lectura.hasta)}</span>
              </>
            )}
            .
          </Aviso>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={cerrar} disabled={pendiente} className={BOTON_SECUNDARIO}>
            {resultado ? "Cerrar" : "Cancelar"}
          </button>
          {!resultado && (
            <button
              type="button"
              disabled={!puedeImportar}
              aria-busy={pendiente}
              onClick={() => {
                if (lectura?.body && puedeImportar) importar.mutate(lectura.body);
              }}
              className={BOTON_PRIMARIO}
            >
              {pendiente ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
              ) : (
                <Upload className="h-4 w-4" strokeWidth={1.75} />
              )}
              {pendiente ? "Importando…" : "Importar"}
              {lectura && lectura.filas > 0 && !pendiente && (
                <span className={NUM_CLASS}>({fmtEntero.format(lectura.filas)})</span>
              )}
            </button>
          )}
        </div>
      </div>
    </Dialogo>
  );
}

/* ---------------- Botón + diálogo ---------------- */

/**
 * Botón "Importar Excel histórico" + diálogo. Solo se muestra con `puedeActualizar`;
 * deshabilitado mientras hay una actualización en curso.
 */
export function ImportarExcelProductividadDialog() {
  const estadoQ = useEstadoProductividad();
  const [abierto, setAbierto] = useState(false);
  const [apertura, setApertura] = useState(0);

  const estado = estadoQ.data;
  if (!estado || !estado.puedeActualizar) return null;

  // Con el diálogo abierto no se bloquea (su propia importación pone `enCurso`).
  const ocupado = estado.enCurso !== null && !abierto;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setApertura((n) => n + 1);
          setAbierto(true);
        }}
        disabled={ocupado}
        title={ocupado ? "Hay una actualización en curso." : undefined}
        className={cn(
          BOTON_SECUNDARIO,
          "border-violet-500/40 hover:border-violet-500 hover:bg-violet-500/10"
        )}
      >
        <FileSpreadsheet aria-hidden className="h-4 w-4 text-violet-500" strokeWidth={1.75} />
        Importar Excel histórico
      </button>
      <DialogoImportar key={apertura} abierto={abierto} onCerrar={() => setAbierto(false)} />
    </>
  );
}
