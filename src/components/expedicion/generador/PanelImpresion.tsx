"use client";

import { useId, useState } from "react";
import { CheckCircle2, Loader2, Printer } from "lucide-react";
import { Aviso, BOTON_SECUNDARIO, Dialogo } from "@/components/admin/primitivas";
import { ConexionZebra } from "@/components/expedicion/ConexionZebra";
import { BOTON_TEAL, NUM, TARJETA, etiquetasTexto } from "@/components/expedicion/comunes";
import { CAMPO, Campo, Encabezado } from "@/components/expedicion/generador/piezas";
import {
  primerCodigo,
  ProgresoImpresion,
  RangoCodigos,
  ultimoCodigo,
} from "@/components/expedicion/generador/ProgresoImpresion";
import type { Impresion, Trabajo } from "@/components/expedicion/generador/useImpresion";
import { etiquetaImpresora } from "@/components/exportaciones/ImprimirZebra";
import type { ImpresoraZebra } from "@/hooks/useImpresoraZebra";
import { maximoDeCopias, partesDe, porHoja, type RenglonEtiqueta } from "@/lib/expedicion/generador";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MAX_FISICAS_POR_TANDA, TAMANOS_ETIQUETA, type DisenoEtiqueta } from "@/schemas/expedicion/generador";

/** La parte elegida vale solo para estos renglones y copias: si cambian, se vuelve a la primera. */
interface ParteElegida {
  renglones: readonly RenglonEtiqueta[];
  porEtiqueta: number;
  copias: number;
  indice: number;
}

function CantidadCodigos({ hojas }: { hojas: Trabajo["hojas"] }) {
  const n = hojas.reduce((s, h) => s + h.length, 0);
  return (
    <>
      <span className={cn(NUM, "font-semibold text-foreground")}>{fmtEntero.format(n)}</span> {n === 1 ? "código" : "códigos"}
    </>
  );
}

export function PanelImpresion({
  diseno,
  renglones,
  hojas,
  problema,
  zebra,
  impresion,
}: {
  diseno: DisenoEtiqueta;
  renglones: readonly RenglonEtiqueta[];
  hojas: Trabajo["hojas"];
  problema: string | null;
  zebra: ImpresoraZebra;
  impresion: Impresion;
}) {
  const idTitulo = useId();
  const idErrorCopias = useId();
  const [copiasTexto, setCopiasTexto] = useState("1");
  const [elegida, setElegida] = useState<ParteElegida | null>(null);
  const [confirmacion, setConfirmacion] = useState<Trabajo | null>(null);

  const { envio, imprimiendo } = impresion;
  const n = /^\d+$/.test(copiasTexto.trim()) ? Number(copiasTexto) : 0;
  const maximo = maximoDeCopias(hojas.length);
  const copias = n >= 1 && n <= maximo ? n : null;
  const porEtiqueta = porHoja(diseno);

  const partes = copias === null || problema ? [] : partesDe(hojas.length, copias);
  const indice =
    elegida && elegida.renglones === renglones && elegida.porEtiqueta === porEtiqueta && elegida.copias === copias
      ? Math.min(elegida.indice, partes.length - 1)
      : 0;
  const parte = partes[indice];
  const deLaParte = parte ? hojas.slice(parte.desde, parte.hasta) : [];
  const fisicas = deLaParte.length * (copias ?? 0);

  const impresoraLista = zebra.fase === "lista" && !!zebra.elegida && zebra.estado?.lista === true;
  const puedeMandar = impresoraLista && !imprimiendo;

  const elegirParte = (i: number) => copias !== null && setElegida({ renglones, porEtiqueta, copias, indice: i });

  const pedirConfirmacion = () => {
    if (copias === null || fisicas === 0) return;
    const siguiente = indice + 1 < partes.length ? { renglones, porEtiqueta, copias, indice: indice + 1 } : null;
    setConfirmacion({
      diseno,
      hojas: deLaParte,
      copias,
      onTerminado: () => {
        if (siguiente) setElegida(siguiente);
      },
    });
  };

  const confirmar = () => {
    if (!confirmacion) return;
    setConfirmacion(null);
    void impresion.imprimir(confirmacion);
  };

  const aConfirmar = confirmacion ? confirmacion.hojas.length * confirmacion.copias : 0;

  return (
    <section className={cn(TARJETA, "border-t-teal-500")} aria-labelledby={idTitulo}>
      <Encabezado icono={Printer} titulo="Imprimir" id={idTitulo} />

      <div className="flex flex-wrap items-start gap-4">
        <Campo etiqueta="Copias" className="w-28">
          {(id) => (
            <input
              id={id}
              inputMode="numeric"
              autoComplete="off"
              value={copiasTexto}
              onChange={(e) => setCopiasTexto(e.target.value)}
              disabled={imprimiendo}
              aria-invalid={copias === null ? true : undefined}
              aria-describedby={copias === null ? idErrorCopias : undefined}
              className={cn(CAMPO, NUM, "font-semibold", copias === null && "border-rose-500/60")}
            />
          )}
        </Campo>
        {partes.length > 1 && (
          <Campo etiqueta="Parte" className="flex-1 basis-56">
            {(id) => (
              <select
                id={id}
                value={indice}
                onChange={(e) => elegirParte(Number(e.target.value))}
                disabled={imprimiendo}
                className={cn(CAMPO, NUM)}
              >
                {partes.map((p, i) => (
                  <option key={p.desde} value={i}>
                    Parte {i + 1}: {primerCodigo(hojas.slice(p.desde, p.desde + 1))} a{" "}
                    {ultimoCodigo(hojas.slice(p.hasta - 1, p.hasta))}
                  </option>
                ))}
              </select>
            )}
          </Campo>
        )}
      </div>
      {copias === null && (
        <p id={idErrorCopias} role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">
          Poné entre <span className={NUM}>1</span> y <span className={NUM}>{maximo}</span> copias.
        </p>
      )}
      {partes.length > 1 && (
        <Aviso tono="amber" role="status">
          Son más de <span className={NUM}>{MAX_FISICAS_POR_TANDA}</span> etiquetas: se imprimen por partes.
        </Aviso>
      )}

      <div className="border-t border-border/60 pt-4">
        <ConexionZebra zebra={zebra} deshabilitado={imprimiendo} />
      </div>

      {envio && (
        <ProgresoImpresion
          envio={envio}
          puedeSeguir={puedeMandar}
          onSeguir={() => void impresion.seguir()}
          onCerrar={impresion.cerrar}
        />
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-border/60 pt-4">
        <button type="button" onClick={pedirConfirmacion} disabled={!puedeMandar || fisicas === 0} className={BOTON_TEAL}>
          {imprimiendo ? (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <Printer aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          )}
          {imprimiendo ? (
            "Imprimiendo…"
          ) : fisicas > 0 ? (
            <span>
              Imprimir <span className={NUM}>{fmtEntero.format(fisicas)}</span> {etiquetasTexto(fisicas)}
            </span>
          ) : (
            "Imprimir etiquetas"
          )}
        </button>
        {porEtiqueta === 2 && fisicas > 0 && (
          <span className="text-sm text-muted-foreground">
            <CantidadCodigos hojas={deLaParte} />, <span className={NUM}>2</span> por etiqueta
          </span>
        )}
        {!imprimiendo && (problema || !impresoraLista) && (
          <span className="min-w-0 text-xs break-words text-amber-700 dark:text-amber-300">
            {problema ?? "Conectá la Zebra y esperá a que esté lista."}
          </span>
        )}
      </div>

      <Dialogo
        abierto={confirmacion !== null}
        onCerrar={() => setConfirmacion(null)}
        titulo="Imprimir etiquetas"
        acento="amber"
      >
        {confirmacion && zebra.elegida && (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-3 rounded-lg border border-teal-500/30 bg-teal-500/5 p-3 text-sm text-foreground">
              <Printer aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" strokeWidth={1.75} />
              <div className="flex min-w-0 flex-col gap-1">
                <p>
                  <span className={cn(NUM, "font-semibold")}>{fmtEntero.format(aConfirmar)}</span> {etiquetasTexto(aConfirmar)},{" "}
                  <RangoCodigos hojas={confirmacion.hojas} className="text-teal-700 dark:text-teal-300" />, en{" "}
                  <span className="font-semibold">{etiquetaImpresora(zebra.elegida)}</span>.
                </p>
                {(confirmacion.copias > 1 || porHoja(confirmacion.diseno) === 2) && (
                  <p className="text-xs text-muted-foreground">
                    <CantidadCodigos hojas={confirmacion.hojas} />
                    {porHoja(confirmacion.diseno) === 2 && (
                      <>
                        , <span className={NUM}>2</span> por etiqueta
                      </>
                    )}
                    {confirmacion.copias > 1 && (
                      <>
                        , <span className={NUM}>{confirmacion.copias}</span> copias de cada etiqueta
                      </>
                    )}
                    .
                  </p>
                )}
              </div>
            </div>
            <Aviso tono="amber" className="text-base font-semibold">
              Fijate que la Zebra tenga cargado el rollo de{" "}
              <span className={NUM}>{TAMANOS_ETIQUETA[confirmacion.diseno.tamano].nombre}</span>.
            </Aviso>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setConfirmacion(null)} className={BOTON_SECUNDARIO}>
                Cancelar
              </button>
              <button type="button" onClick={confirmar} className={cn(BOTON_TEAL, "h-9")}>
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
