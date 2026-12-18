"use client";

import { useId, useRef, useState } from "react";
import { CheckCircle2, Loader2, Printer, RotateCw, Tags } from "lucide-react";
import { Aviso, BOTON_SECUNDARIO, Dialogo, INPUT_CLASS } from "@/components/admin/primitivas";
import { ConexionZebra } from "@/components/expedicion/ConexionZebra";
import { BOTON_TEAL, ETIQUETA, NUM, TARJETA, etiquetasTexto } from "@/components/expedicion/comunes";
import { EtiquetasSkeleton } from "@/components/expedicion/EtiquetasSkeleton";
import { HistorialLotes } from "@/components/expedicion/HistorialLotes";
import { VistaEtiqueta } from "@/components/expedicion/VistaEtiqueta";
import { etiquetaImpresora } from "@/components/exportaciones/ImprimirZebra";
import { ErrorCarga } from "@/components/noecom/Estados";
import { useEtiquetas, useReservarEtiquetas, useResultadoLote } from "@/hooks/queries/useEtiquetas";
import { useImpresoraZebra } from "@/hooks/useImpresoraZebra";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  ETIQUETAS_POR_HOJA,
  MAX_ETIQUETAS_POR_LOTE,
  ReservarEtiquetasBodySchema,
  textoEtiqueta,
  textosDeLote,
  type LoteEtiquetas,
  type ResultadoLoteBody,
} from "@/schemas/expedicion/etiquetas";

/* ---------------- Tipos locales ---------------- */

type Confirmacion =
  | { tipo: "nuevo"; cantidad: number; desde: number; hasta: number }
  | { tipo: "reimprimir"; lote: LoteEtiquetas };

interface EnvioBase {
  esReimpresion: boolean;
  /** `null` mientras se reserva (o si la reserva falló). */
  lote: LoteEtiquetas | null;
  enviados: number;
  /** Etiquetas físicas (ZPL) a enviar. */
  total: number;
  impresora: string;
}

type Envio =
  | (EnvioBase & { fase: "reservando" | "enviando" })
  | (EnvioBase & { fase: "ok"; avisoRegistro: string | null })
  | (EnvioBase & { fase: "error"; mensaje: string; avisoRegistro: string | null });

const hojas = (cantidad: number) => Math.ceil(cantidad / ETIQUETAS_POR_HOJA);
const mensajeDe = (err: unknown) => (err instanceof Error && err.message ? err.message : String(err));

/* ---------------- Encabezado teal ---------------- */

function Encabezado({ titulo, descripcion }: { titulo: string; descripcion: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-500/15 text-teal-600 dark:text-teal-400">
        <Tags aria-hidden className="h-4.5 w-4.5" strokeWidth={1.75} />
      </div>
      <div className="min-w-0">
        <h2 className="text-base font-semibold tracking-tight text-foreground">{titulo}</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">{descripcion}</p>
      </div>
    </div>
  );
}

/* ---------------- Rango "interlocal-X a interlocal-Y" ---------------- */

function Rango({ desde, hasta, className }: { desde: number; hasta: number; className?: string }) {
  return (
    <>
      <span className={cn(NUM, "font-semibold", className)}>{textoEtiqueta(desde)}</span> a{" "}
      <span className={cn(NUM, "font-semibold", className)}>{textoEtiqueta(hasta)}</span>
    </>
  );
}

/* ---------------- Progreso / resultado ---------------- */

function ProgresoEnvio({
  envio,
  onCerrar,
  onReimprimir,
  puedeReimprimir,
}: {
  envio: Envio;
  onCerrar: () => void;
  onReimprimir: (lote: LoteEtiquetas) => void;
  puedeReimprimir: boolean;
}) {
  if (envio.fase === "reservando") {
    return (
      <div
        role="status"
        className="inline-flex w-fit items-center gap-2 rounded-lg border border-teal-500/40 bg-teal-500/10 px-3 py-2 text-sm font-semibold text-teal-700 dark:text-teal-300"
      >
        <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
        Reservando los números…
      </div>
    );
  }

  const fraccion = envio.total > 0 ? envio.enviados / envio.total : 0;
  const barra = envio.fase === "ok" ? "bg-emerald-500" : envio.fase === "error" ? "bg-rose-500" : "bg-teal-500";
  const fondo = envio.fase === "ok" ? "bg-emerald-500/15" : envio.fase === "error" ? "bg-rose-500/15" : "bg-teal-500/15";
  const { lote } = envio;

  return (
    <div className="flex flex-col gap-2" aria-live="polite">
      {lote && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              {envio.fase === "enviando" && (
                <Loader2 aria-hidden className="h-4 w-4 animate-spin text-teal-600 dark:text-teal-400" strokeWidth={1.75} />
              )}
              Enviadas <span className={cn(NUM, "font-semibold text-foreground")}>{fmtEntero.format(envio.enviados)}</span> de{" "}
              <span className={cn(NUM, "font-semibold text-foreground")}>{fmtEntero.format(envio.total)}</span> etiquetas
              físicas
            </span>
            <span className="truncate text-xs text-muted-foreground">{envio.impresora}</span>
          </div>
          <div
            role="progressbar"
            aria-label="Etiquetas enviadas a la Zebra"
            aria-valuemin={0}
            aria-valuemax={envio.total}
            aria-valuenow={envio.enviados}
            className={cn("h-2.5 overflow-hidden rounded-full", fondo)}
          >
            <div
              className={cn("h-full origin-left rounded-full transition-transform duration-150 ease-out", barra)}
              style={{ transform: `scaleX(${Math.max(fraccion, 0.02)})` }}
            />
          </div>
        </>
      )}

      {envio.fase === "ok" && lote && (
        <Aviso tono="emerald" role="status" onCerrar={onCerrar}>
          {envio.esReimpresion ? "Se reimprimieron" : "Se imprimieron"} <Rango desde={lote.desde} hasta={lote.hasta} /> (
          <span className={NUM}>{fmtEntero.format(envio.total)}</span> etiquetas físicas) en {envio.impresora}.
        </Aviso>
      )}

      {envio.fase === "error" && (
        <Aviso tono="rose" role="alert" onCerrar={onCerrar}>
          <span className="block break-words whitespace-pre-wrap">{envio.mensaje}</span>
          {lote && (
            <span className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onReimprimir(lote)}
                disabled={!puedeReimprimir}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-rose-500 px-3 text-xs font-semibold text-white shadow-sm shadow-rose-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-50"
              >
                <RotateCw aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                Reimprimir este lote
              </button>
              <span className="text-xs font-normal">
                Mismos números (<Rango desde={lote.desde} hasta={lote.hasta} />
                ): no se gastan nuevos.
              </span>
            </span>
          )}
        </Aviso>
      )}

      {(envio.fase === "ok" || envio.fase === "error") && envio.avisoRegistro && (
        <Aviso tono="amber" role="status">
          {envio.avisoRegistro}
        </Aviso>
      )}
    </div>
  );
}

/* ---------------- Pantalla ---------------- */

export function EtiquetasExpedicion() {
  const query = useEtiquetas();
  const reservar = useReservarEtiquetas();
  const resultado = useResultadoLote();
  const zebra = useImpresoraZebra();

  const idCantidad = useId();
  const idErrorCantidad = useId();
  const [cantidadTexto, setCantidadTexto] = useState("");
  const [confirmacion, setConfirmacion] = useState<Confirmacion | null>(null);
  const [envio, setEnvio] = useState<Envio | null>(null);
  // Candado síncrono contra doble click (el estado de React llega un render tarde).
  const ocupado = useRef(false);

  if (query.isPending) return <EtiquetasSkeleton />;
  if (query.isError) {
    return <ErrorCarga error={query.error} onReintentar={() => void query.refetch()} reintentando={query.isFetching} />;
  }

  const { proxima, lotes, puedeImprimir } = query.data;

  const cantidadNum = cantidadTexto.trim() === "" ? Number.NaN : Number(cantidadTexto);
  const validacion = ReservarEtiquetasBodySchema.safeParse({ cantidad: cantidadNum });
  const cantidad = validacion.success ? validacion.data.cantidad : null;
  const errorCantidad =
    cantidadTexto.trim() !== "" && !validacion.success ? (validacion.error.issues[0]?.message ?? "Cantidad inválida.") : null;
  const hasta = cantidad ? proxima + cantidad - 1 : null;

  const ocupadoAhora = envio?.fase === "reservando" || envio?.fase === "enviando";
  const impresoraLista = zebra.fase === "lista" && !!zebra.elegida && zebra.estado?.lista === true;
  const puedeMandar = puedeImprimir && impresoraLista && !ocupadoAhora;
  const motivoNoMandar = !puedeImprimir
    ? "No tenés permiso para imprimir etiquetas."
    : ocupadoAhora
      ? "Hay una impresión en curso."
      : "Conectá la Zebra y esperá a que esté lista.";

  const codigosVista = textosDeLote(proxima, proxima + Math.min(cantidad ?? ETIQUETAS_POR_HOJA, ETIQUETAS_POR_HOJA) - 1);

  /** Registra el resultado en el servidor. Devuelve un aviso si no se pudo (la impresión ya pasó; no se revierte). */
  const registrar = async (id: number, body: ResultadoLoteBody): Promise<string | null> => {
    try {
      await resultado.mutateAsync({ id, body });
      return null;
    } catch (err) {
      return `No se pudo registrar el resultado en el servidor (${mensajeDe(err)}). El lote puede figurar como pendiente en el historial.`;
    }
  };

  const imprimirLote = async (lote: LoteEtiquetas, impresora: string, esReimpresion: boolean) => {
    const total = hojas(lote.cantidad);
    const base = { esReimpresion, lote, impresora, total };
    setEnvio({ ...base, fase: "enviando", enviados: 0 });
    const impresoraBody = impresora.slice(0, 120);

    let zpls: string[];
    try {
      const { zplDeEtiquetas } = await import("@/lib/expedicion/zplEtiquetas");
      zpls = zplDeEtiquetas(textosDeLote(lote.desde, lote.hasta));
    } catch (err) {
      const mensaje = `No se pudieron armar las etiquetas para la Zebra: ${mensajeDe(err)}`;
      const avisoRegistro = await registrar(lote.id, { estado: "fallo", impresora: impresoraBody, mensaje: mensaje.slice(0, 1000) });
      setEnvio({ ...base, fase: "error", enviados: 0, mensaje, avisoRegistro });
      return;
    }

    let ultimoEnviado = 0;
    const r = await zebra.imprimir(zpls, (enviados, t) => {
      ultimoEnviado = enviados;
      setEnvio((e) => (e && e.fase === "enviando" ? { ...e, enviados, total: t } : e));
    });

    if (r.ok) {
      const avisoRegistro = await registrar(lote.id, { estado: "impreso", impresora: impresoraBody });
      setEnvio({ ...base, total: zpls.length, fase: "ok", enviados: zpls.length, avisoRegistro });
    } else {
      const avisoRegistro = await registrar(lote.id, {
        estado: "fallo",
        impresora: impresoraBody,
        mensaje: r.mensaje.slice(0, 1000),
      });
      const enviados = r.detalle?.tipo === "envio" ? r.detalle.enviados : ultimoEnviado;
      setEnvio({ ...base, total: zpls.length, fase: "error", enviados, mensaje: r.mensaje, avisoRegistro });
    }
  };

  const confirmar = async () => {
    const c = confirmacion;
    if (!c || !zebra.elegida || ocupado.current) return;
    ocupado.current = true;
    const impresora = etiquetaImpresora(zebra.elegida);
    setConfirmacion(null);
    try {
      if (c.tipo === "reimprimir") {
        await imprimirLote(c.lote, impresora, true);
        return;
      }
      setEnvio({ fase: "reservando", esReimpresion: false, lote: null, enviados: 0, total: hojas(c.cantidad), impresora });
      let lote: LoteEtiquetas;
      try {
        lote = await reservar.mutateAsync({ cantidad: c.cantidad });
      } catch (err) {
        setEnvio({
          fase: "error",
          esReimpresion: false,
          lote: null,
          enviados: 0,
          total: hojas(c.cantidad),
          impresora,
          mensaje: `No se pudieron reservar los números: ${mensajeDe(err)} No se imprimió nada.`,
          avisoRegistro: null,
        });
        return;
      }
      await imprimirLote(lote, impresora, false);
    } finally {
      ocupado.current = false;
    }
  };

  const pedirReimpresion = (lote: LoteEtiquetas) => {
    if (!puedeMandar) return;
    setConfirmacion({ tipo: "reimprimir", lote });
  };

  const loteEnCurso = ocupadoAhora && envio?.lote ? envio.lote.id : null;

  return (
    <div className="flex flex-col gap-6">
      <section className={cn(TARJETA, "border-t-teal-500")} aria-labelledby="etq-imprimir">
        <div id="etq-imprimir">
          <Encabezado
            titulo="Imprimir etiquetas"
            descripcion={
              <>
                Código de barras correlativo para pegar en cada bulto; la Zebra imprime{" "}
                <span className={NUM}>{ETIQUETAS_POR_HOJA}</span> por etiqueta.
              </>
            }
          />
        </div>

        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-5">
            {/* Cantidad + próxima */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={idCantidad} className={ETIQUETA}>
                  Cantidad
                </label>
                <input
                  id={idCantidad}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_ETIQUETAS_POR_LOTE}
                  step={1}
                  placeholder={`1 a ${MAX_ETIQUETAS_POR_LOTE}`}
                  value={cantidadTexto}
                  onChange={(e) => setCantidadTexto(e.target.value)}
                  disabled={!puedeImprimir || ocupadoAhora}
                  aria-invalid={errorCantidad ? true : undefined}
                  aria-describedby={errorCantidad ? idErrorCantidad : undefined}
                  className={cn(
                    INPUT_CLASS,
                    NUM,
                    "max-w-[10rem] text-base font-semibold focus-visible:border-teal-500 focus-visible:ring-teal-500/30",
                    errorCantidad && "border-rose-500/60"
                  )}
                />
                {errorCantidad && (
                  <span id={idErrorCantidad} className="text-xs font-medium text-rose-700 dark:text-rose-300">
                    {errorCantidad}
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <span className={ETIQUETA}>Próxima</span>
                <span className={cn(NUM, "text-xl font-bold text-teal-700 dark:text-teal-300")}>{textoEtiqueta(proxima)}</span>
              </div>
            </div>

            {cantidad && hasta ? (
              <p className="rounded-lg border border-teal-500/30 bg-teal-500/5 px-3 py-2 text-sm text-foreground">
                Sale de <Rango desde={proxima} hasta={hasta} className="text-teal-700 dark:text-teal-300" /> ·{" "}
                <span className={cn(NUM, "font-semibold text-blue-700 dark:text-blue-300")}>{fmtEntero.format(hojas(cantidad))}</span>{" "}
                etiquetas físicas
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                Hasta <span className={NUM}>{MAX_ETIQUETAS_POR_LOTE}</span> etiquetas por vez. Los números se reservan al
                imprimir y no se repiten.
              </p>
            )}

            {puedeImprimir ? (
              <>
                <div className="flex flex-col gap-4 border-t border-border/60 pt-4">
                  <ConexionZebra zebra={zebra} deshabilitado={ocupadoAhora} />
                </div>

                {envio && (
                  <ProgresoEnvio
                    envio={envio}
                    onCerrar={() => setEnvio(null)}
                    onReimprimir={pedirReimpresion}
                    puedeReimprimir={puedeMandar}
                  />
                )}

                <div className="flex flex-wrap items-center gap-3 border-t border-border/60 pt-4">
                  <button
                    type="button"
                    onClick={() => cantidad && hasta && setConfirmacion({ tipo: "nuevo", cantidad, desde: proxima, hasta })}
                    disabled={!puedeMandar || !cantidad}
                    className={BOTON_TEAL}
                  >
                    {ocupadoAhora ? (
                      <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                    ) : (
                      <Printer aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                    )}
                    {ocupadoAhora ? (
                      "Imprimiendo…"
                    ) : cantidad ? (
                      <>
                        Imprimir <span className={NUM}>{fmtEntero.format(cantidad)}</span> {etiquetasTexto(cantidad)}
                      </>
                    ) : (
                      "Imprimir etiquetas"
                    )}
                  </button>
                  {!impresoraLista && !ocupadoAhora && (
                    <span className="text-xs text-amber-700 dark:text-amber-300">Conectá la Zebra y esperá a que esté lista.</span>
                  )}
                </div>
              </>
            ) : (
              <Aviso tono="amber" role="status">
                Podés ver el historial, pero tu usuario no tiene permiso para imprimir etiquetas.
              </Aviso>
            )}
          </div>

          <VistaEtiqueta codigos={codigosVista} className="self-center sm:self-start" />
        </div>
      </section>

      <HistorialLotes
        lotes={lotes}
        referenciaMs={query.dataUpdatedAt}
        puedeReimprimir={puedeMandar}
        motivoNoReimprimir={motivoNoMandar}
        loteEnCurso={loteEnCurso}
        conAcciones={puedeImprimir}
        onReimprimir={pedirReimpresion}
      />

      <Dialogo
        abierto={confirmacion !== null}
        onCerrar={() => setConfirmacion(null)}
        titulo={confirmacion?.tipo === "reimprimir" ? "Reimprimir lote" : "Imprimir etiquetas"}
        descripcion="Revisá que la Zebra tenga etiquetas de 10 × 15 cargadas."
      >
        {confirmacion && zebra.elegida && (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-3 rounded-lg border border-teal-500/30 bg-teal-500/5 p-3 text-sm">
              <Printer aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" strokeWidth={1.75} />
              {confirmacion.tipo === "nuevo" ? (
                <p className="text-foreground">
                  Se reservan los números{" "}
                  <Rango desde={confirmacion.desde} hasta={confirmacion.hasta} className="text-teal-700 dark:text-teal-300" /> y
                  se imprimen en <span className="font-semibold">{etiquetaImpresora(zebra.elegida)}</span>. Los números no se
                  pueden volver a usar.
                </p>
              ) : (
                <p className="text-foreground">
                  Se reimprimen los números{" "}
                  <Rango
                    desde={confirmacion.lote.desde}
                    hasta={confirmacion.lote.hasta}
                    className="text-teal-700 dark:text-teal-300"
                  />{" "}
                  (los mismos, no se gastan nuevos) en <span className="font-semibold">{etiquetaImpresora(zebra.elegida)}</span>.
                </p>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              <span className={cn(NUM, "font-semibold text-foreground")}>
                {fmtEntero.format(confirmacion.tipo === "nuevo" ? confirmacion.cantidad : confirmacion.lote.cantidad)}
              </span>{" "}
              códigos ·{" "}
              <span className={cn(NUM, "font-semibold text-foreground")}>
                {fmtEntero.format(hojas(confirmacion.tipo === "nuevo" ? confirmacion.cantidad : confirmacion.lote.cantidad))}
              </span>{" "}
              etiquetas físicas
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setConfirmacion(null)} className={BOTON_SECUNDARIO}>
                Cancelar
              </button>
              <button type="button" onClick={() => void confirmar()} className={cn(BOTON_TEAL, "h-9")}>
                <CheckCircle2 aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                {confirmacion.tipo === "nuevo" ? "Reservar e imprimir" : "Reimprimir"}
              </button>
            </div>
          </div>
        )}
      </Dialogo>
    </div>
  );
}
