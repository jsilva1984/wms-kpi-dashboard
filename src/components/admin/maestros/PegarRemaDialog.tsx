"use client";

import { useMemo, useState } from "react";
import { ClipboardPaste, Loader2 } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, Dialogo, INPUT_CLASS, NUM_CLASS } from "@/components/admin/primitivas";
import { useRemaLote } from "@/hooks/queries/useMaestrosLote";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MAX_PEDIDOS_POR_LOTE, pedidosDeTexto, RemaLoteBodySchema, type RemaLoteResponse } from "@/schemas/maestros/lote";

export const TEXTAREA_PEDIDOS =
  "w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs text-foreground placeholder:text-muted-foreground/70 focus-visible:border-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-60";

/** Contador "N pedidos detectados" (rosa si pasa del máximo). */
export function ContadorPedidos({ n }: { n: number }) {
  const demasiados = n > MAX_PEDIDOS_POR_LOTE;
  return (
    <p className="text-xs text-muted-foreground">
      <span
        className={cn(
          NUM_CLASS,
          "font-semibold",
          demasiados ? "text-rose-600 dark:text-rose-400" : n > 0 ? "text-blue-700 dark:text-blue-300" : "text-foreground"
        )}
      >
        {fmtEntero.format(n)}
      </span>{" "}
      {n === 1 ? "pedido detectado" : "pedidos detectados"} · máximo{" "}
      <span className={NUM_CLASS}>{fmtEntero.format(MAX_PEDIDOS_POR_LOTE)}</span> por vez. Se separan por renglón, coma,
      punto y coma o espacio; los repetidos cuentan una vez.
    </p>
  );
}

/**
 * "Pegar lista" de pedidos REMA manuales. Montar con `key` distinta en cada apertura para reiniciar el estado.
 * Al guardar cierra y devuelve la respuesta (la pantalla muestra "N marcados · M ya estaban" y el recálculo).
 */
export function PegarRemaDialog({
  abierto,
  onCerrar,
  onListo,
}: {
  abierto: boolean;
  onCerrar: () => void;
  onListo: (r: RemaLoteResponse) => void;
}) {
  const guardar = useRemaLote();
  const [texto, setTexto] = useState("");
  const [nota, setNota] = useState("");
  const [errorLocal, setErrorLocal] = useState<string | null>(null);

  const pedidos = useMemo(() => pedidosDeTexto(texto), [texto]);
  const pendiente = guardar.isPending;

  function cerrar() {
    if (!pendiente) onCerrar();
  }

  function enviar() {
    guardar.reset();
    const v = RemaLoteBodySchema.safeParse({ pedidos, nota: nota.trim() === "" ? null : nota });
    if (!v.success) {
      setErrorLocal(v.error.issues[0]?.message ?? "Revisá la lista.");
      return;
    }
    setErrorLocal(null);
    guardar.mutate(v.data, { onSuccess: onListo });
  }

  const error = errorLocal ?? guardar.error?.message ?? null;

  return (
    <Dialogo
      abierto={abierto}
      onCerrar={cerrar}
      titulo="Pegar lista de pedidos REMA"
      descripcion="Se marcan como REMA los que todavía no lo estaban; los que ya estaban no se tocan."
      acento="amber"
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="rema-lote-pedidos" className="text-sm font-medium text-foreground">
            Números de pedido
          </label>
          <textarea
            id="rema-lote-pedidos"
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setErrorLocal(null);
            }}
            rows={8}
            spellCheck={false}
            placeholder={"123456\n123457\n123458"}
            disabled={pendiente}
            className={TEXTAREA_PEDIDOS}
          />
          <ContadorPedidos n={pedidos.length} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="rema-lote-nota" className="text-xs font-medium text-foreground">
            Nota <span className="font-normal text-muted-foreground">(opcional, para todos)</span>
          </label>
          <input
            id="rema-lote-nota"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            maxLength={300}
            disabled={pendiente}
            className={INPUT_CLASS}
          />
        </div>

        {error && (
          <Aviso tono="rose" role="alert">
            {error}
          </Aviso>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={cerrar} disabled={pendiente} className={BOTON_SECUNDARIO}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={enviar}
            disabled={pendiente || pedidos.length === 0 || pedidos.length > MAX_PEDIDOS_POR_LOTE}
            aria-busy={pendiente}
            className={BOTON_PRIMARIO}
          >
            {pendiente ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <ClipboardPaste className="h-4 w-4" strokeWidth={1.75} />
            )}
            Marcar como REMA
            {pedidos.length > 0 && <span className={NUM_CLASS}>({fmtEntero.format(pedidos.length)})</span>}
          </button>
        </div>
      </div>
    </Dialogo>
  );
}
