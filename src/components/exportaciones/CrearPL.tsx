"use client";

import { useState } from "react";
import { Boxes, Download, FileDown, FileSpreadsheet, Loader2, Package, Scale, Ship, Weight } from "lucide-react";
import { Aviso, BOTON_SECUNDARIO, INPUT_CLASS } from "@/components/admin/primitivas";
import {
  BloqueCliente,
  BOTON_EMERALD_SUAVE,
  BOTON_INDIGO,
  EncabezadoPaso,
  entero,
  ETIQUETA,
  ListaAlertas,
  nombrePais,
  NUM,
  PILL_OBLIGATORIO,
  resultadoIlegible,
  SelectorPais,
  SubirExcel,
  TARJETA,
} from "@/components/exportaciones/comunes";
import { KpiCard } from "@/components/kpis/KpiCard";
import { useClientesExportacion } from "@/hooks/queries/useExportaciones";
import {
  formatoCantidad,
  formatoKg,
  formatoVolumen,
  nombreArchivoPl,
  parsearVolumen,
  type ResultadoPl,
} from "@/lib/exportaciones/pl";
import { descargarXlsx } from "@/lib/productividad/escribirXlsx";
import { cn } from "@/lib/utils";
import { clienteCompleto, type PaisExportacion } from "@/schemas/exportaciones/exportaciones";

/**
 * Crear PL: el Excel se lee y se calcula en el navegador (no se guarda nada); de la base sale solo el cliente del
 * país. El PDF se arma cuando el archivo valida sin errores, el país tiene el cliente completo y están el Nro. interno
 * y el volumen total.
 */
export function CrearPL() {
  const { data, isPending, error } = useClientesExportacion();

  const [pais, setPais] = useState<PaisExportacion>("ES");
  const [archivo, setArchivo] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoPl | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [nroInterno, setNroInterno] = useState("");
  const [volumenTxt, setVolumenTxt] = useState("");
  const [generando, setGenerando] = useState(false);
  const [bajandoPlantilla, setBajandoPlantilla] = useState(false);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);

  const cliente = data?.clientes.find((c) => c.pais === pais) ?? null;
  const clienteOk = clienteCompleto(cliente);
  const paisNombre = nombrePais(pais);

  const errores = resultado?.alertas.filter((a) => a.nivel === "error") ?? [];
  const avisos = resultado?.alertas.filter((a) => a.nivel === "aviso") ?? [];
  const valido = resultado !== null && errores.length === 0 && resultado.cajas.length > 0;
  const nro = nroInterno.trim();
  const volumen = parsearVolumen(volumenTxt);

  const motivoBloqueo = !resultado
    ? "Subí el Excel del PL."
    : !valido
      ? "Corregí los errores del Excel para generar el PDF."
      : !clienteOk
        ? `Falta completar el cliente de ${paisNombre}.`
        : !nro
          ? "Falta el Nro. interno (pedido del ERP)."
          : volumen === null
            ? volumenTxt.trim()
              ? "El volumen total tiene que ser un número mayor a 0 (ej. 3,45)."
              : "Falta el volumen total (m³)."
            : null;

  const subirArchivo = async (f: File) => {
    setLeyendo(true);
    setErrorAccion(null);
    try {
      const [{ procesarExcelPl }, buffer] = await Promise.all([import("@/lib/exportaciones/plExcel"), f.arrayBuffer()]);
      setResultado(await procesarExcelPl(buffer));
    } catch (err) {
      setResultado(resultadoIlegible(err));
    } finally {
      setArchivo(f.name);
      setLeyendo(false);
    }
  };

  const bajarPlantilla = async () => {
    setBajandoPlantilla(true);
    setErrorAccion(null);
    try {
      const { armarPlantillaPl } = await import("@/lib/exportaciones/plExcel");
      descargarXlsx(await armarPlantillaPl(), "Plantilla_PL.xlsx");
    } catch (err) {
      setErrorAccion(err instanceof Error ? err.message : "No se pudo generar la plantilla.");
    } finally {
      setBajandoPlantilla(false);
    }
  };

  const generarPdf = async () => {
    if (motivoBloqueo || !resultado || !clienteCompleto(cliente) || volumen === null) return;
    setGenerando(true);
    setErrorAccion(null);
    try {
      // jsPDF es pesado: se carga recién al generar.
      const { generarPdfPl } = await import("@/lib/exportaciones/pdfPl");
      generarPdfPl({ resultado, cliente, nroInterno: nro, volumenM3: volumen }).save(nombreArchivoPl(paisNombre, nro));
    } catch (err) {
      setErrorAccion(err instanceof Error ? err.message : "No se pudo generar el PDF.");
    } finally {
      setGenerando(false);
    }
  };

  const tonoValidacion = errores.length > 0 ? "rose" : avisos.length > 0 ? "amber" : "emerald";
  const tituloValidacion =
    errores.length > 0
      ? `${errores.length} ${errores.length === 1 ? "error" : "errores"}${avisos.length ? ` y ${avisos.length} ${avisos.length === 1 ? "aviso" : "avisos"}` : ""}: hay que corregir el Excel`
      : avisos.length > 0
        ? `Archivo listo, con ${avisos.length} ${avisos.length === 1 ? "aviso" : "avisos"}`
        : "Archivo listo";

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* 1. Destino */}
        <section className={cn(TARJETA, "border-t-indigo-500")} aria-labelledby="pl-destino">
          <div id="pl-destino">
            <EncabezadoPaso numero="1" titulo="Destino" descripcion="País y cliente (destinatario) del PL." />
          </div>
          <SelectorPais valor={pais} onCambiar={setPais} />
          <BloqueCliente pais={pais} cliente={cliente} cargando={isPending} error={error} />
        </section>

        {/* 2. Excel */}
        <section className={cn(TARJETA, "border-t-emerald-500")} aria-labelledby="pl-excel">
          <div id="pl-excel">
            <EncabezadoPaso
              numero="2"
              titulo="Excel del PL"
              tono="emerald"
              descripcion="Hojas Resumen (una fila por caja) y Detalle (renglones de cada caja)."
            />
          </div>
          <SubirExcel
            archivo={archivo}
            leyendo={leyendo}
            onArchivo={subirArchivo}
            detalle={
              valido ? (
                <>
                  Resumen: <span className={NUM}>{entero(resultado.cajas.length)}</span> cajas · Detalle:{" "}
                  <span className={NUM}>{entero(resultado.renglonesDetalle)}</span> renglones
                </>
              ) : (
                "Hacé clic para subir un .xlsx"
              )
            }
          />
          <div>
            <button type="button" onClick={bajarPlantilla} disabled={bajandoPlantilla} className={BOTON_EMERALD_SUAVE}>
              {bajandoPlantilla ? (
                <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
              ) : (
                <Download aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              )}
              Descargar plantilla de ejemplo
            </button>
          </div>
        </section>
      </div>

      {/* Validación */}
      {resultado && (
        <section
          className={cn(
            TARJETA,
            tonoValidacion === "rose" ? "border-t-rose-500" : tonoValidacion === "amber" ? "border-t-amber-500" : "border-t-emerald-500"
          )}
          aria-live="polite"
        >
          <EncabezadoPaso
            icono={FileSpreadsheet}
            tono={tonoValidacion}
            titulo={`Validación: ${tituloValidacion}`}
            descripcion={archivo ?? undefined}
          />
          {valido && errores.length === 0 && avisos.length === 0 && (
            <Aviso tono="emerald" role="status">
              Hojas Resumen y Detalle completas: <span className={NUM}>{entero(resultado.cajas.length)}</span> contenedores con su peso bruto.
            </Aviso>
          )}
          <ListaAlertas alertas={resultado.alertas} />
        </section>
      )}

      {/* 3. Vista previa */}
      {valido && (
        <section className={cn(TARJETA, "border-t-violet-500")} aria-labelledby="pl-previa">
          <div id="pl-previa">
            <EncabezadoPaso
              numero="3"
              tono="violet"
              titulo="Vista previa"
              descripcion="Peso neto = bruto − 1 kg, repartido por unidades entre los renglones de cada caja."
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard title="Cajas" value={entero(resultado.totales.cajas)} icon={Boxes} status="neutral" />
            <KpiCard title="Unidades" value={formatoCantidad(resultado.totales.unidades)} icon={Package} status="trend" />
            <KpiCard title="Peso neto" value={formatoKg(resultado.totales.pesoNetoG)} unit="kg" icon={Scale} status="optimal" />
            <KpiCard title="Peso bruto" value={formatoKg(resultado.totales.pesoBrutoG)} unit="kg" icon={Weight} status="warning" />
          </div>
          <div className="max-h-[28rem] overflow-auto rounded-lg border border-border/70">
            <table className="w-full text-sm">
              <caption className="sr-only">Cajas del PL</caption>
              <thead className="sticky top-0 bg-muted text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left">Caja</th>
                  <th scope="col" className="px-3 py-2 text-left">Contenedor</th>
                  <th scope="col" className="px-3 py-2 text-right">Unidades</th>
                  <th scope="col" className="px-3 py-2 text-left">UM</th>
                  <th scope="col" className="px-3 py-2 text-right">Bruto (kg)</th>
                  <th scope="col" className="px-3 py-2 text-right">Neto (kg)</th>
                  <th scope="col" className="px-3 py-2 text-right">Ajuste</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {resultado.cajas.map((c) => (
                  <tr key={`${c.numero}-${c.contenedor}`} className="transition-colors duration-150 ease-out hover:bg-indigo-500/5">
                    <th scope="row" className={cn(NUM, "px-3 py-1.5 text-left font-semibold text-indigo-700 dark:text-indigo-300")}>
                      {c.numero}
                    </th>
                    <td className={cn(NUM, "px-3 py-1.5 text-foreground")}>{c.contenedor}</td>
                    <td className={cn(NUM, "px-3 py-1.5 text-right font-semibold text-blue-700 dark:text-blue-300")}>
                      {formatoCantidad(c.unidades)}
                    </td>
                    <td className="px-3 py-1.5 text-muted-foreground">{c.unidadMedida ?? "—"}</td>
                    <td className={cn(NUM, "px-3 py-1.5 text-right text-amber-700 dark:text-amber-300")}>{formatoKg(c.pesoBrutoG)}</td>
                    <td className={cn(NUM, "px-3 py-1.5 text-right text-emerald-700 dark:text-emerald-300")}>{formatoKg(c.pesoNetoG)}</td>
                    <td className="px-3 py-1.5 text-right">
                      {c.gramosRepartidos > 0 ? (
                        <span className="inline-flex items-center rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-amber-800 dark:text-amber-300">
                          +1 g en <span className={cn(NUM, "mx-1")}>{c.gramosRepartidos}</span> renglones
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-emerald-700 dark:text-emerald-300">
                          sin ajuste
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="sticky bottom-0 border-t-2 border-border bg-muted font-semibold">
                <tr>
                  <th scope="row" colSpan={2} className="px-3 py-2 text-left text-xs tracking-wide text-muted-foreground uppercase">
                    Total
                  </th>
                  <td className={cn(NUM, "px-3 py-2 text-right text-blue-700 dark:text-blue-300")}>
                    {formatoCantidad(resultado.totales.unidades)}
                  </td>
                  <td />
                  <td className={cn(NUM, "px-3 py-2 text-right text-amber-700 dark:text-amber-300")}>
                    {formatoKg(resultado.totales.pesoBrutoG)}
                  </td>
                  <td className={cn(NUM, "px-3 py-2 text-right text-emerald-700 dark:text-emerald-300")}>
                    {formatoKg(resultado.totales.pesoNetoG)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {/* 4. Datos del documento + generar */}
      <section className={cn(TARJETA, "border-t-indigo-500")} aria-labelledby="pl-documento">
        <div id="pl-documento">
          <EncabezadoPaso numero={valido ? "4" : "3"} titulo="Datos del documento" descripcion="Van impresos en el PL." />
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="pl-nro-interno" className={ETIQUETA}>
              Nro. interno <span className={PILL_OBLIGATORIO}>obligatorio</span>
            </label>
            <input
              id="pl-nro-interno"
              value={nroInterno}
              onChange={(e) => setNroInterno(e.target.value)}
              placeholder="ej. 239128 / 1"
              autoComplete="off"
              maxLength={40}
              aria-invalid={!nro}
              aria-describedby="pl-nro-ayuda"
              className={cn(INPUT_CLASS, NUM, "max-w-xs", !nro && "border-rose-500/60")}
            />
            <p id="pl-nro-ayuda" className="text-xs text-muted-foreground">
              Número de pedido que asigna el ERP al facturar. Copialo de la factura.
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="pl-volumen" className={ETIQUETA}>
              Volumen total (m³) <span className={PILL_OBLIGATORIO}>obligatorio</span>
            </label>
            <input
              id="pl-volumen"
              value={volumenTxt}
              onChange={(e) => setVolumenTxt(e.target.value)}
              placeholder="ej. 3,45"
              inputMode="decimal"
              autoComplete="off"
              maxLength={12}
              aria-invalid={volumen === null}
              aria-describedby="pl-volumen-ayuda"
              className={cn(INPUT_CLASS, NUM, "max-w-xs", volumen === null && "border-rose-500/60")}
            />
            <p id="pl-volumen-ayuda" className="text-xs text-muted-foreground">
              {volumen !== null ? (
                <>
                  Va al pie del PL: VOLUMEN TOTAL:{" "}
                  <span className={cn(NUM, "font-semibold text-indigo-700 dark:text-indigo-300")}>{formatoVolumen(volumen)}</span> m3.
                </>
              ) : volumenTxt.trim() ? (
                <span className="text-rose-700 dark:text-rose-300">Tiene que ser un número mayor a 0, con coma o punto decimal.</span>
              ) : (
                "Número mayor a 0, con coma o punto decimal. Va al pie del PL."
              )}
            </p>
          </div>
        </div>

        {errorAccion && (
          <Aviso tono="rose" role="alert" onCerrar={() => setErrorAccion(null)}>
            {errorAccion}
          </Aviso>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border/60 pt-4">
          {motivoBloqueo && <span className="text-sm text-muted-foreground">{motivoBloqueo}</span>}
          {!motivoBloqueo && (
            <span className="inline-flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-300">
              <Ship aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              Listo para {paisNombre}
            </span>
          )}
          <button type="button" onClick={generarPdf} disabled={!!motivoBloqueo || generando} className={BOTON_INDIGO}>
            {generando ? (
              <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <FileDown aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            )}
            {generando ? "Generando…" : "Descargar PL (PDF)"}
          </button>
        </div>
      </section>

      {/* Atajo para volver a empezar con otro archivo. */}
      {resultado && (
        <div className="flex justify-end">
          <button
            type="button"
            className={BOTON_SECUNDARIO}
            onClick={() => {
              setResultado(null);
              setArchivo(null);
              setErrorAccion(null);
            }}
          >
            Limpiar archivo
          </button>
        </div>
      )}
    </div>
  );
}
