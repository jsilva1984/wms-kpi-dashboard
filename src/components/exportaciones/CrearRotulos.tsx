"use client";

import { useMemo, useState } from "react";
import { Boxes, FileSpreadsheet, Loader2, Printer, Scale, Tags, Weight } from "lucide-react";
import { Aviso } from "@/components/admin/primitivas";
import {
  BloqueCliente,
  BOTON_INDIGO,
  EncabezadoPaso,
  entero,
  ETIQUETA,
  ListaAlertas,
  nombrePais,
  NUM,
  PILL_OBLIGATORIO,
  resultadoIlegible,
  Segmentado,
  SelectorPais,
  SubirExcel,
  TARJETA,
} from "@/components/exportaciones/comunes";
import { ImprimirZebra } from "@/components/exportaciones/ImprimirZebra";
import { KpiCard } from "@/components/kpis/KpiCard";
import { useClientesExportacion } from "@/hooks/queries/useExportaciones";
import { type ResultadoPl } from "@/lib/exportaciones/pl";
import {
  armarRotulos,
  formatoKg2,
  nombreArchivoRotulos,
  ORIGENES_MERCADERIA,
  type OrigenMercaderia,
} from "@/lib/exportaciones/rotulos";
import { cn } from "@/lib/utils";
import { type PaisExportacion } from "@/schemas/exportaciones/exportaciones";

/** Filas de la vista previa antes del "…". */
const FILAS_PREVIA = 6;

const OPCIONES_ORIGEN = (Object.keys(ORIGENES_MERCADERIA) as OrigenMercaderia[]).map((o) => ({
  valor: o,
  texto: ORIGENES_MERCADERIA[o].etiqueta,
}));

/**
 * Crear rótulos: un único formato para todos los países (el de Uruguay del Panel). Un rótulo A4 por bulto (= caja del
 * Excel del PL) con sus kg brutos/netos, el importador y su ID fiscal (cliente del país) y el origen de la mercadería.
 * No guarda nada.
 */
export function CrearRotulos() {
  const { data, isPending, error } = useClientesExportacion();

  const [pais, setPais] = useState<PaisExportacion>("ES");
  const [pl, setPl] = useState<ResultadoPl | null>(null);
  const [archivo, setArchivo] = useState<string | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [origen, setOrigen] = useState<OrigenMercaderia | null>(null);
  const [generando, setGenerando] = useState(false);
  const [errorPdf, setErrorPdf] = useState<string | null>(null);

  const cliente = data?.clientes.find((c) => c.pais === pais) ?? null;
  const paisNombre = nombrePais(pais);
  const plConErrores = !!pl && pl.alertas.some((a) => a.nivel === "error");

  // armarRotulos acepta nulls y devuelve, en orden, todo lo que falta (Excel, cliente, origen).
  const resultado = useMemo(() => armarRotulos({ pl, cliente, origen }), [pl, cliente, origen]);
  // Un Excel subido que no sirve es un error (rosa); el resto son datos pendientes (ámbar).
  const pendiente = !plConErrores;

  const total = resultado.ok ? resultado.rotulos.length : 0;
  const previa = resultado.ok ? resultado.rotulos.slice(0, FILAS_PREVIA) : [];

  const subirArchivo = async (f: File) => {
    setLeyendo(true);
    setErrorPdf(null);
    try {
      const [{ procesarExcelPl }, buffer] = await Promise.all([import("@/lib/exportaciones/plExcel"), f.arrayBuffer()]);
      setPl(await procesarExcelPl(buffer));
    } catch (err) {
      setPl(resultadoIlegible(err));
    } finally {
      setArchivo(f.name);
      setLeyendo(false);
    }
  };

  const generar = async () => {
    if (!resultado.ok) return;
    setGenerando(true);
    setErrorPdf(null);
    try {
      // jsPDF es pesado: se carga recién al generar.
      const { generarPdfRotulos } = await import("@/lib/exportaciones/pdfRotulos");
      generarPdfRotulos(resultado.rotulos).save(nombreArchivoRotulos(paisNombre, archivo ?? ""));
    } catch (err) {
      setErrorPdf(err instanceof Error ? err.message : "No se pudo generar el PDF.");
    } finally {
      setGenerando(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* 1. Destino */}
        <section className={cn(TARJETA, "border-t-indigo-500")} aria-labelledby="rot-destino">
          <div id="rot-destino">
            <EncabezadoPaso
              numero="1"
              titulo="Destino"
              descripcion="El importador y su ID fiscal salen del cliente del país."
            />
          </div>
          <SelectorPais valor={pais} onCambiar={setPais} />
          <BloqueCliente pais={pais} cliente={cliente} cargando={isPending} error={error} />
        </section>

        {/* 2. Excel + origen */}
        <section className={cn(TARJETA, "border-t-emerald-500")} aria-labelledby="rot-excel">
          <div id="rot-excel">
            <EncabezadoPaso
              numero="2"
              tono="emerald"
              titulo="Bultos y origen"
              descripcion="El mismo Excel de Crear PL: un bulto por caja, con sus kg brutos y netos."
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className={ETIQUETA}>
              Excel del PL <span className={PILL_OBLIGATORIO}>obligatorio</span>
            </span>
            <SubirExcel
              archivo={archivo}
              leyendo={leyendo}
              onArchivo={subirArchivo}
              detalle={
                pl && pl.cajas.length > 0 ? (
                  <>
                    <span className={NUM}>{entero(pl.cajas.length)}</span>{" "}
                    {pl.cajas.length === 1 ? "caja" : "cajas"} en el Resumen
                  </>
                ) : (
                  "Hacé clic para subir un .xlsx"
                )
              }
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className={ETIQUETA}>
              Origen de la mercadería <span className={PILL_OBLIGATORIO}>obligatorio</span>
            </span>
            <Segmentado etiqueta="Origen de la mercadería" opciones={OPCIONES_ORIGEN} valor={origen} onCambiar={setOrigen} />
            <p className="text-xs text-muted-foreground">
              {origen ? (
                <>
                  El rótulo dice <span className="font-semibold text-foreground">“{ORIGENES_MERCADERIA[origen].texto}”</span>.
                </>
              ) : (
                OPCIONES_ORIGEN.map((o) => `${o.texto}: ${ORIGENES_MERCADERIA[o.valor].texto}`).join(" · ")
              )}
            </p>
          </div>
        </section>
      </div>

      {/* Alertas del Excel (las mismas que en Crear PL) */}
      {pl && pl.alertas.length > 0 && (
        <section className={cn(TARJETA, plConErrores ? "border-t-rose-500" : "border-t-amber-500")} aria-live="polite">
          <EncabezadoPaso
            icono={FileSpreadsheet}
            tono={plConErrores ? "rose" : "amber"}
            titulo={plConErrores ? "El Excel tiene errores: hay que corregirlo" : "El Excel tiene avisos"}
            descripcion={archivo ?? undefined}
          />
          <ListaAlertas alertas={pl.alertas} />
        </section>
      )}

      {/* 3. Vista previa */}
      <section
        className={cn(
          TARJETA,
          resultado.ok ? "border-t-violet-500" : pendiente ? "border-t-amber-500" : "border-t-rose-500"
        )}
        aria-labelledby="rot-previa"
        aria-live="polite"
      >
        <div id="rot-previa">
          <EncabezadoPaso
            numero="3"
            tono={resultado.ok ? "violet" : pendiente ? "amber" : "rose"}
            titulo="Vista previa"
            descripcion={
              resultado.ok
                ? `Se van a generar ${entero(total)} ${total === 1 ? "rótulo" : "rótulos"} (una página por bulto), de “1/${total}” a “${total}/${total}”.`
                : "Completá los pasos para ver los rótulos."
            }
          />
        </div>

        {!resultado.ok ? (
          resultado.errores.length > 0 && (
            <Aviso tono={pendiente ? "amber" : "rose"} role="status">
              <ul className="flex flex-col gap-0.5">
                {resultado.errores.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </Aviso>
          )
        ) : pl ? (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <KpiCard title="Bultos" value={entero(total)} icon={Boxes} status="neutral" />
              <KpiCard title="Kg brutos" value={formatoKg2(pl.totales.pesoBrutoG)} unit="kg" icon={Weight} status="warning" />
              <KpiCard title="Kg netos" value={formatoKg2(pl.totales.pesoNetoG)} unit="kg" icon={Scale} status="optimal" />
            </div>
            <div className="overflow-x-auto rounded-lg border border-border/70">
              <table className="w-full text-sm">
                <caption className="sr-only">Primeros rótulos</caption>
                <thead className="bg-muted/60 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-left">Bulto</th>
                    <th scope="col" className="px-3 py-2 text-left">Destino</th>
                    <th scope="col" className="px-3 py-2 text-right">Kg brutos</th>
                    <th scope="col" className="px-3 py-2 text-right">Kg netos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {previa.map((r) => (
                    <tr key={r.numero}>
                      <th scope="row" className={cn(NUM, "px-3 py-1.5 text-left font-semibold text-indigo-700 dark:text-indigo-300")}>
                        {r.numero}/{r.total}
                      </th>
                      <td className="px-3 py-1.5 text-foreground">{r.destino}</td>
                      <td className={cn(NUM, "px-3 py-1.5 text-right text-amber-700 dark:text-amber-300")}>{r.kgBrutos}</td>
                      <td className={cn(NUM, "px-3 py-1.5 text-right text-emerald-700 dark:text-emerald-300")}>{r.kgNetos}</td>
                    </tr>
                  ))}
                  {total > previa.length && (
                    <tr>
                      <td colSpan={4} className="px-3 py-1.5 text-center text-xs text-muted-foreground">
                        … y <span className={NUM}>{entero(total - previa.length)}</span> más hasta{" "}
                        <span className={cn(NUM, "font-semibold text-indigo-700 dark:text-indigo-300")}>
                          {total}/{total}
                        </span>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : null}

        {errorPdf && (
          <Aviso tono="rose" role="alert" onCerrar={() => setErrorPdf(null)}>
            {errorPdf}
          </Aviso>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border/60 pt-4">
          {resultado.ok && (
            <span className="inline-flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-300">
              <Tags aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              <span className={NUM}>{entero(total)}</span> {total === 1 ? "rótulo" : "rótulos"} para {paisNombre}
            </span>
          )}
          <button type="button" onClick={generar} disabled={!resultado.ok || generando} className={BOTON_INDIGO}>
            {generando ? (
              <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <Printer aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            )}
            {generando ? "Generando…" : "Descargar rótulos (PDF)"}
          </button>
        </div>
      </section>

      {/* 4. Imprimir en Zebra (alternativa al PDF, vía Zebra Browser Print) */}
      <ImprimirZebra rotulos={resultado.ok ? resultado.rotulos : null} />
    </div>
  );
}
