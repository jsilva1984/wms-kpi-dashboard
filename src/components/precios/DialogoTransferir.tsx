"use client";

import { useId, useRef, useState } from "react";
import { ArrowRightLeft, Loader2 } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, Dialogo, INPUT_CLASS } from "@/components/admin/primitivas";
import { ETIQUETA, NUM, PILL } from "@/components/precios/comunes";
import { usePaDestino, useTransferirPrecios, type PreciosApiError } from "@/hooks/queries/usePrecios";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  normalizarContenedor,
  type PaDestinoResponse,
  type TransferirPreciosResponse,
} from "@/schemas/precios/precios";

export interface ItemTransferencia {
  sku: string;
  pt: string;
  cantidad: number;
}

const FORMATO_CONTENEDOR = /^[A-Z]{2}\d{1,12}$/;

/**
 * Diálogo "Transferir a PA". Se monta solo mientras está abierto (así el estado del input y de la mutación
 * arrancan de cero en cada apertura).
 */
export function DialogoTransferir({
  items,
  onCerrar,
  onTransferido,
}: {
  items: ItemTransferencia[];
  onCerrar: () => void;
  onTransferido: (respuesta: TransferirPreciosResponse) => void;
}) {
  const idPa = useId();
  const idEstadoPa = useId();
  const [paTexto, setPaTexto] = useState("");
  const [paNumero, setPaNumero] = useState<string | null>(null);
  const formatoInvalido = paNumero !== null && !FORMATO_CONTENEDOR.test(paNumero);
  const pa = usePaDestino(formatoInvalido ? null : paNumero);
  const transferir = useTransferirPrecios();
  // Candado síncrono contra doble click (el estado de React llega un render tarde).
  const enviando = useRef(false);

  const pendiente = transferir.isPending;
  const paLista = paNumero !== null && !formatoInvalido && pa.isSuccess && pa.data.esPa ? pa.data : null;
  const unidades = items.reduce((acc, i) => acc + i.cantidad, 0);
  const cantidadPts = new Set(items.map((i) => i.pt)).size;

  const buscar = () => {
    const n = normalizarContenedor(paTexto);
    setPaNumero(n === "" ? null : n);
  };

  const confirmar = () => {
    if (!paLista || enviando.current || pendiente) return;
    enviando.current = true;
    transferir.mutate(
      { pa: paLista.numero, items },
      {
        onSuccess: (r) => onTransferido(r),
        onSettled: () => {
          enviando.current = false;
        },
      }
    );
  };

  return (
    <Dialogo
      abierto
      onCerrar={() => {
        if (!pendiente) onCerrar();
      }}
      titulo="Transferir a PA"
      descripcion="Escaneá o escribí la PA de destino."
      acento="blue"
      ancho="3xl"
      bloqueado={pendiente}
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={idPa} className={ETIQUETA}>
            PA de destino
          </label>
          <input
            id={idPa}
            type="text"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            placeholder="PA1234567"
            value={paTexto}
            disabled={pendiente}
            aria-describedby={idEstadoPa}
            onChange={(e) => {
              setPaTexto(e.target.value);
              setPaNumero(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                buscar();
              }
            }}
            onBlur={buscar}
            className={cn(INPUT_CLASS, NUM, "max-w-xs text-base font-semibold uppercase")}
          />
          <div id={idEstadoPa} aria-live="polite" className="min-h-6">
            <EstadoPa
              paNumero={paNumero}
              formatoInvalido={formatoInvalido}
              cargando={pa.isFetching && !pa.isSuccess}
              error={pa.isError ? pa.error : null}
              data={pa.isSuccess ? pa.data : null}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2 rounded-lg border border-blue-500/30 bg-blue-500/5 p-3 text-sm text-foreground">
          <p>
            Se mueven <span className={cn(NUM, "font-semibold text-blue-700 dark:text-blue-300")}>{fmtEntero.format(unidades)}</span>{" "}
            u. de <span className={cn(NUM, "font-semibold")}>{fmtEntero.format(items.length)}</span> SKU desde{" "}
            <span className={cn(NUM, "font-semibold")}>{fmtEntero.format(cantidadPts)}</span> PT a{" "}
            <span className={cn(NUM, "font-semibold text-amber-700 dark:text-amber-300")}>{paLista?.numero ?? "la PA"}</span>.
            Usuario WMS: <span className="font-semibold">tablero</span>.
          </p>
          <ul className="max-h-48 overflow-y-auto rounded-md border border-border/60 bg-card text-xs">
            {items.map((i) => (
              <li key={i.sku} className={cn(NUM, "flex items-center gap-2 border-b border-border/40 px-2.5 py-1.5 last:border-b-0")}>
                <span className="font-semibold text-foreground">{i.sku}</span>
                <span className="text-muted-foreground">·</span>
                <span className="text-blue-700 dark:text-blue-300">{i.pt}</span>
                <span className="text-muted-foreground">·</span>
                <span className="ml-auto font-semibold text-foreground">{fmtEntero.format(i.cantidad)} u.</span>
              </li>
            ))}
          </ul>
        </div>

        {transferir.isError && (
          <Aviso tono="rose" role="alert">
            No se pudo transferir: {transferir.error.message.replace(/\.+$/, "")}. Revisá el historial antes de reintentar.
          </Aviso>
        )}

        {pendiente && (
          <div
            role="status"
            className="inline-flex w-fit items-center gap-2 rounded-lg border border-blue-500/40 bg-blue-500/10 px-3 py-2 text-sm font-semibold text-blue-700 dark:text-blue-300"
          >
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            Transfiriendo… no cierres esta pantalla
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onCerrar} disabled={pendiente} className={BOTON_SECUNDARIO}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={confirmar}
            disabled={!paLista || pendiente || transferir.isError}
            aria-busy={pendiente}
            className={BOTON_PRIMARIO}
          >
            {pendiente ? (
              <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <ArrowRightLeft aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            )}
            Confirmar transferencia
          </button>
        </div>
      </div>
    </Dialogo>
  );
}

function EstadoPa({
  paNumero,
  formatoInvalido,
  cargando,
  error,
  data,
}: {
  paNumero: string | null;
  formatoInvalido: boolean;
  cargando: boolean;
  error: PreciosApiError | null;
  data: PaDestinoResponse | null;
}) {
  if (paNumero === null) {
    return <span className="text-xs text-muted-foreground">El lector manda Enter al terminar de leer.</span>;
  }
  if (formatoInvalido) {
    return (
      <span className="text-xs font-medium text-rose-700 dark:text-rose-300">
        Número de contenedor inválido (ej. <span className={NUM}>PA1234567</span>).
      </span>
    );
  }
  if (cargando) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
        Buscando <span className={NUM}>{paNumero}</span> en el WMS…
      </span>
    );
  }
  if (error) {
    return (
      <span className="text-xs font-medium text-rose-700 dark:text-rose-300">
        {error.codigo === "NO_ENCONTRADO" ? "No existe ese contenedor en el WMS." : error.message}
      </span>
    );
  }
  if (!data) return null;
  if (!data.esPa) {
    return (
      <span className={cn(PILL, "bg-rose-500/15 text-rose-700 dark:text-rose-300")}>
        No es una PA (tipo {data.tipo ?? "desconocido"}). Solo se puede transferir a una PA.
      </span>
    );
  }
  const esPrecios = (data.cliente ?? "").toUpperCase().includes("PRECIOS");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className={cn(PILL, "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300")}>
        PA · {data.cliente ?? "sin cliente"} · <span className={NUM}>{data.ubicacion ?? "—"}</span>
      </span>
      {!esPrecios && (
        <span className={cn(PILL, "bg-amber-500/15 text-amber-700 dark:text-amber-300")}>
          Esta PA no es de Depósito Precios.
        </span>
      )}
    </div>
  );
}
