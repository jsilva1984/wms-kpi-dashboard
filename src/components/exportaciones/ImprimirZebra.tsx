"use client";

import { useId, useState } from "react";
import { CheckCircle2, ChevronDown, Loader2, PlugZap, Printer, RefreshCw, RotateCw, TriangleAlert } from "lucide-react";
import { Aviso, BOTON_SECUNDARIO, Dialogo, INPUT_CLASS } from "@/components/admin/primitivas";
import { BOTON_INDIGO, EncabezadoPaso, entero, ETIQUETA, NUM, TARJETA } from "@/components/exportaciones/comunes";
import { VistaRotuloZebra } from "@/components/exportaciones/VistaRotuloZebra";
import { useImpresoraZebra, type ImpresoraZebra } from "@/hooks/useImpresoraZebra";
import type { RotuloExportacion } from "@/lib/exportaciones/rotulos";
import { cn } from "@/lib/utils";
import { ETIQUETA_ZEBRA, type DispositivoZebra } from "@/schemas/exportaciones/zebra";

/** "ZD421-203dpi (10.249.0.225)": nombre + uid (la IP en las de red) si el nombre no lo trae ya. */
export function etiquetaImpresora(d: DispositivoZebra): string {
  const nombre = d.name.trim();
  if (!nombre) return d.uid;
  return nombre.includes(d.uid) ? nombre : `${nombre} (${d.uid})`;
}

type Envio =
  | { fase: "enviando"; enviados: number; total: number; impresora: string; deRotulos: readonly RotuloExportacion[] }
  | { fase: "ok"; enviados: number; total: number; impresora: string; deRotulos: readonly RotuloExportacion[] }
  | {
      fase: "error";
      enviados: number;
      total: number;
      impresora: string;
      deRotulos: readonly RotuloExportacion[];
      mensaje: string;
    };

const rotulosTexto = (n: number) => (n === 1 ? "rótulo" : "rótulos");

/* ---------------- Ayuda de conexión ---------------- */

function AyudaConexion() {
  const pasos = [
    <>
      Usá una PC conectada a la red <span className="font-semibold text-foreground">WiFi-Handheld</span> (las Zebra solo se ven
      desde ahí).
    </>,
    <>
      Tené <span className="font-semibold text-foreground">Zebra Browser Print</span> instalado y abierto (ícono junto al
      reloj de Windows).
    </>,
    <>
      Permití el <span className="font-semibold text-foreground">“Acceso a la red local”</span> para este sitio: candado de
      la barra de direcciones → Configuración del sitio → Acceso a la red local → Permitir. Después, Reintentar.
    </>,
  ];
  return (
    <details className="group rounded-lg border border-indigo-500/30 bg-indigo-500/5 text-sm">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 font-semibold text-indigo-700 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-indigo-300 [&::-webkit-details-marker]:hidden">
        <ChevronDown
          aria-hidden
          className="h-4 w-4 -rotate-90 transition-transform duration-150 ease-out group-open:rotate-0"
          strokeWidth={1.75}
        />
        ¿Cómo lo soluciono?
      </summary>
      <ol className="flex flex-col gap-2 px-3 pb-3">
        {pasos.map((p, i) => (
          <li key={i} className="flex items-start gap-2 text-muted-foreground">
            <span
              className={cn(
                NUM,
                "flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-indigo-500/15 text-xs font-bold text-indigo-700 dark:text-indigo-300"
              )}
            >
              {i + 1}
            </span>
            <span>{p}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}

/* ---------------- Indicador de estado ---------------- */

function EstadoImpresora({ zebra }: { zebra: ImpresoraZebra }) {
  const { estado, leyendoEstado, error } = zebra;
  let caja: string;
  let contenido: React.ReactNode;
  if (leyendoEstado) {
    caja = "border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300";
    contenido = (
      <>
        <Loader2 aria-hidden className="h-4 w-4 shrink-0 animate-spin" strokeWidth={1.75} />
        Leyendo el estado…
      </>
    );
  } else if (estado?.lista) {
    caja = "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
    contenido = (
      <>
        <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500 shadow-sm shadow-emerald-500/50" />
        Lista
      </>
    );
  } else {
    caja = "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300";
    const texto = estado
      ? estado.problemas.length > 0
        ? `No está lista: ${estado.problemas.join(", ")}`
        : "No está lista"
      : (error ?? "Estado desconocido");
    contenido = (
      <>
        <TriangleAlert aria-hidden className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        <span className="min-w-0 break-words">{texto}</span>
      </>
    );
  }

  return (
    <div className="flex items-stretch gap-2">
      <div
        role="status"
        aria-live="polite"
        className={cn("flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-semibold", caja)}
      >
        {contenido}
      </div>
      <button
        type="button"
        onClick={() => void zebra.refrescarEstado()}
        disabled={leyendoEstado}
        aria-label="Refrescar el estado de la impresora"
        title="Refrescar el estado"
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center self-center rounded-lg border border-border bg-card text-indigo-700 transition-colors duration-150 ease-out hover:border-indigo-500/40 hover:bg-indigo-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:pointer-events-none disabled:opacity-60 dark:text-indigo-300"
      >
        <RefreshCw aria-hidden className={cn("h-4 w-4", leyendoEstado && "animate-spin")} strokeWidth={1.75} />
      </button>
    </div>
  );
}

/* ---------------- Progreso / resultado del envío ---------------- */

function ProgresoEnvio({ envio, onCerrar }: { envio: Envio; onCerrar: () => void }) {
  const fraccion = envio.total > 0 ? envio.enviados / envio.total : 0;
  const barra =
    envio.fase === "ok" ? "bg-emerald-500" : envio.fase === "error" ? "bg-rose-500" : "bg-indigo-500";
  const fondo =
    envio.fase === "ok" ? "bg-emerald-500/15" : envio.fase === "error" ? "bg-rose-500/15" : "bg-indigo-500/15";

  return (
    <div className="flex flex-col gap-2" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="inline-flex items-center gap-2 text-muted-foreground">
          {envio.fase === "enviando" && (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" strokeWidth={1.75} />
          )}
          Enviados <span className={cn(NUM, "font-semibold text-foreground")}>{entero(envio.enviados)}</span> de{" "}
          <span className={cn(NUM, "font-semibold text-foreground")}>{entero(envio.total)}</span>
        </span>
        <span className="truncate text-xs text-muted-foreground">{envio.impresora}</span>
      </div>
      <div
        role="progressbar"
        aria-label="Rótulos enviados a la Zebra"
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
      {envio.fase === "ok" && (
        <Aviso tono="emerald" role="status" onCerrar={onCerrar}>
          Se enviaron <span className={NUM}>{entero(envio.total)}</span> {rotulosTexto(envio.total)} a {envio.impresora}.
        </Aviso>
      )}
      {envio.fase === "error" && (
        <Aviso tono="rose" role="alert" onCerrar={onCerrar}>
          <span className="break-words whitespace-pre-wrap">{envio.mensaje}</span>
        </Aviso>
      )}
    </div>
  );
}

/* ---------------- Tarjeta ---------------- */

/**
 * Imprimir los rótulos en una Zebra (ZD421) vía Zebra Browser Print, desde el navegador. `rotulos` es `null` mientras
 * `armarRotulos` no dé ok (el botón de imprimir queda deshabilitado y la vista previa en blanco).
 */
export function ImprimirZebra({ rotulos }: { rotulos: readonly RotuloExportacion[] | null }) {
  const zebra = useImpresoraZebra();
  const [confirmando, setConfirmando] = useState(false);
  const [envio, setEnvio] = useState<Envio | null>(null);
  const idSelect = useId();

  const total = rotulos?.length ?? 0;
  const primero = rotulos?.[0] ?? null;
  // Un resultado viejo (de otros rótulos) no se muestra; un envío en curso, siempre.
  const envioVisible = envio && (envio.fase === "enviando" || envio.deRotulos === rotulos) ? envio : null;
  const enviando = envio?.fase === "enviando";
  const puedeImprimir = !!rotulos && total > 0 && zebra.fase === "lista" && !!zebra.elegida && zebra.estado?.lista === true && !enviando;

  const confirmar = async () => {
    if (!rotulos || !zebra.elegida) return;
    const impresora = etiquetaImpresora(zebra.elegida);
    const deRotulos = rotulos;
    const n = rotulos.length;
    setConfirmando(false);
    setEnvio({ fase: "enviando", enviados: 0, total: n, impresora, deRotulos });
    let zpls: string[];
    try {
      const { zplDeRotulos } = await import("@/lib/exportaciones/zplRotulos");
      zpls = zplDeRotulos(rotulos);
    } catch (err) {
      setEnvio({
        fase: "error",
        enviados: 0,
        total: n,
        impresora,
        deRotulos,
        mensaje: `No se pudieron armar los rótulos para la Zebra: ${err instanceof Error ? err.message : String(err)}`,
      });
      return;
    }
    const r = await zebra.imprimir(zpls, (enviados, t) =>
      setEnvio((e) => (e && e.fase === "enviando" ? { ...e, enviados, total: t } : e))
    );
    setEnvio((e) => {
      const base = { total: e?.total ?? n, impresora, deRotulos };
      if (r.ok) return { fase: "ok", enviados: base.total, ...base };
      const enviados = r.detalle?.tipo === "envio" ? r.detalle.enviados : (e?.enviados ?? 0);
      return { fase: "error", enviados, mensaje: r.mensaje, ...base };
    });
  };

  return (
    <section className={cn(TARJETA, "border-t-indigo-500")} aria-labelledby="rot-zebra">
      <div id="rot-zebra">
        <EncabezadoPaso
          icono={Printer}
          titulo="Imprimir en Zebra"
          descripcion={
            <>
              Directo a la ZD421 (etiqueta <span className={NUM}>10 × 15</span> cm), un rótulo por bulto. El PDF sigue
              disponible arriba.
            </>
          }
        />
      </div>

      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          {zebra.fase === "inactivo" && (
            <div className="flex flex-col items-start gap-3">
              <p className="text-sm text-muted-foreground">
                Desde una PC en <span className="font-semibold text-foreground">WiFi-Handheld</span> con{" "}
                <span className="font-semibold text-foreground">Zebra Browser Print</span>. La primera vez el navegador
                pide permiso de acceso a la red local: aceptalo.
              </p>
              <button type="button" onClick={() => void zebra.conectar()} className={BOTON_INDIGO}>
                <PlugZap aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                Conectar con la Zebra
              </button>
            </div>
          )}

          {zebra.fase === "buscando" && (
            <div
              role="status"
              className="inline-flex w-fit items-center gap-2 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-sm font-semibold text-indigo-700 dark:text-indigo-300"
            >
              <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
              Buscando Zebra Browser Print y las impresoras…
            </div>
          )}

          {zebra.fase === "error" && (
            <div className="flex flex-col gap-3">
              <Aviso tono="rose" role="alert">
                <span className="break-words whitespace-pre-wrap">{zebra.error ?? "No se pudo conectar con la Zebra."}</span>
              </Aviso>
              <AyudaConexion />
              <button type="button" onClick={() => void zebra.conectar()} className={cn(BOTON_SECUNDARIO, "w-fit")}>
                <RotateCw aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                Reintentar
              </button>
            </div>
          )}

          {zebra.fase === "lista" && zebra.elegida && (
            <>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={idSelect} className={ETIQUETA}>
                  Impresora
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    id={idSelect}
                    value={zebra.elegida.uid}
                    onChange={(e) => void zebra.elegir(e.target.value)}
                    disabled={enviando}
                    className={cn(INPUT_CLASS, "max-w-sm min-w-0 flex-1 focus-visible:border-indigo-500 focus-visible:ring-indigo-500/30")}
                  >
                    {zebra.impresoras.map((d) => (
                      <option key={d.uid} value={d.uid}>
                        {etiquetaImpresora(d)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void zebra.conectar()}
                    disabled={enviando}
                    className="rounded-sm text-xs font-semibold text-indigo-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-60 dark:text-indigo-300"
                  >
                    Volver a buscar
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className={ETIQUETA}>Estado</span>
                <EstadoImpresora zebra={zebra} />
              </div>

              {envioVisible && <ProgresoEnvio envio={envioVisible} onCerrar={() => setEnvio(null)} />}

              <div className="flex flex-wrap items-center gap-3 border-t border-border/60 pt-4">
                <button
                  type="button"
                  onClick={() => setConfirmando(true)}
                  disabled={!puedeImprimir}
                  className={BOTON_INDIGO}
                >
                  {enviando ? (
                    <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                  ) : (
                    <Printer aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                  )}
                  {enviando ? (
                    "Imprimiendo…"
                  ) : (
                    <>
                      Imprimir <span className={NUM}>{entero(total)}</span> {rotulosTexto(total)} en Zebra
                    </>
                  )}
                </button>
                {!rotulos && (
                  <span className="text-xs text-amber-700 dark:text-amber-300">Completá los pasos 1 a 3 para imprimir.</span>
                )}
              </div>
            </>
          )}

          {/* Si la conexión se cae a mitad de un envío, el resultado se sigue viendo. */}
          {zebra.fase !== "lista" && envioVisible && (
            <ProgresoEnvio envio={envioVisible} onCerrar={() => setEnvio(null)} />
          )}
        </div>

        {primero ? (
          <VistaRotuloZebra rotulo={primero} className="self-center sm:self-start" />
        ) : (
          <div
            className="flex w-[220px] shrink-0 items-center justify-center self-center rounded-md border-2 border-dashed border-indigo-500/30 bg-indigo-500/5 p-4 text-center text-xs text-muted-foreground sm:self-start"
            style={{ aspectRatio: `${ETIQUETA_ZEBRA.anchoDots} / ${ETIQUETA_ZEBRA.largoDots}` }}
          >
            La vista previa del rótulo aparece cuando estén completos los pasos 1 a 3.
          </div>
        )}
      </div>

      <Dialogo
        abierto={confirmando}
        onCerrar={() => setConfirmando(false)}
        titulo="Imprimir en Zebra"
        descripcion="Revisá que la impresora tenga etiquetas de 10 × 15 cargadas."
      >
        {zebra.elegida && rotulos && (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-3 rounded-lg border border-indigo-500/30 bg-indigo-500/5 p-3 text-sm">
              <Printer aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" strokeWidth={1.75} />
              <p className="text-foreground">
                Se imprimen{" "}
                <span className={cn(NUM, "font-bold text-indigo-700 dark:text-indigo-300")}>{entero(total)}</span>{" "}
                {rotulosTexto(total)} (de{" "}
                <span className={NUM}>1/{total}</span> a{" "}
                <span className={NUM}>
                  {total}/{total}
                </span>
                ) en <span className="font-semibold">{etiquetaImpresora(zebra.elegida)}</span>.
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setConfirmando(false)} className={BOTON_SECUNDARIO}>
                Cancelar
              </button>
              <button type="button" onClick={() => void confirmar()} className={cn(BOTON_INDIGO, "h-9")}>
                <CheckCircle2 aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                Imprimir
              </button>
            </div>
          </div>
        )}
      </Dialogo>
    </section>
  );
}
