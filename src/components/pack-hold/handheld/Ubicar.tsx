"use client";

import { useReducer, useRef } from "react";

import { NUM } from "@/components/expedicion/comunes";
import { vibrar } from "@/components/expedicion/control/dispositivo";
import { TACTIL_TEAL_SUAVE } from "@/components/expedicion/control/estilos";
import { LectorFisico } from "@/components/pack-hold/handheld/LectorFisico";
import { PasoLectura } from "@/components/pack-hold/handheld/PasoLectura";
import { useBuscarContenedor, useUbicar } from "@/hooks/queries/usePackHold";
import { leerUbicar, reducirUbicar, UBICAR_INICIAL, type PedidoUbicar } from "@/lib/pack-hold/handheld";
import { cn } from "@/lib/utils";
import type { Resultado } from "@/schemas/pack-hold/packHold";

/** Contenedor → posición: guarda dónde queda la guía. */
export function Ubicar({ onVolver }: { onVolver: () => void }) {
  const [estado, despachar] = useReducer(reducirUbicar, UBICAR_INICIAL);
  const buscar = useBuscarContenedor();
  const ubicar = useUbicar();
  // Candado síncrono: isPending llega un render tarde.
  const enCurso = useRef(false);
  const ocupado = buscar.isPending || ubicar.isPending;
  const { contenedor, aviso, fallido } = estado;

  const enviar = (pedido: PedidoUbicar) => {
    if (enCurso.current) return;
    enCurso.current = true;
    const alTerminar = {
      onSuccess: (resultado: Resultado) => {
        vibrar(resultado.ok ? "nuevo" : "ajeno");
        despachar({ tipo: "respuesta", pedido, resultado });
      },
      onError: (e: { message: string; status: number }) => {
        vibrar("ajeno");
        despachar({ tipo: "falla", pedido, falla: { mensaje: e.message, status: e.status } });
      },
      onSettled: () => {
        enCurso.current = false;
      },
    };
    if (pedido.tipo === "buscar") buscar.mutate(pedido.contenedor, alTerminar);
    else ubicar.mutate({ contenedor: pedido.contenedor, posicion: pedido.posicion }, alTerminar);
  };

  const leer = (codigo: string): boolean => {
    if (enCurso.current) return false;
    const lectura = leerUbicar(estado, codigo);
    if ("pedido" in lectura) enviar(lectura.pedido);
    else {
      vibrar("ajeno");
      despachar({ tipo: "aviso", aviso: lectura.aviso });
    }
    return true;
  };

  return (
    <div className="flex flex-1 flex-col gap-3">
      <h2 className="text-xl font-bold text-foreground">Ubicar</h2>
      <PasoLectura
        paso={contenedor ? 2 : 1}
        consigna={contenedor ? "Escaneá la posición" : "Escaneá un contenedor"}
        ocupado={ocupado}
        aviso={aviso}
        onReintentar={fallido && (() => enviar(fallido))}
      >
        {contenedor && (
          <div className="mt-2 text-base text-foreground">
            <p>
              Guía <span className={cn(NUM, "text-lg font-bold")}>{contenedor.guia ?? "—"}</span>
            </p>
            {contenedor.cliente && <p className="font-semibold break-words">{contenedor.cliente}</p>}
            <p className="text-muted-foreground">
              {contenedor.posiciones === 0 ? (
                "Todavía sin posición"
              ) : (
                <>
                  Ya tiene <span className={NUM}>{contenedor.posiciones}</span>{" "}
                  {contenedor.posiciones === 1 ? "posición" : "posiciones"}
                </>
              )}
            </p>
            <p className={cn(NUM, "text-sm break-all text-muted-foreground")}>{contenedor.codigo}</p>
          </div>
        )}
      </PasoLectura>
      <LectorFisico etiqueta={contenedor ? "Código de la posición" : "Código del contenedor"} onLeer={leer} />
      {contenedor && (
        <button
          type="button"
          disabled={ocupado}
          onClick={() => despachar({ tipo: "cambiar" })}
          className={TACTIL_TEAL_SUAVE}
        >
          Cambiar de contenedor
        </button>
      )}
      {/* Con un pedido en curso no se sale: se perdería el resultado. */}
      <button type="button" disabled={ocupado} onClick={onVolver} className={cn(TACTIL_TEAL_SUAVE, "mt-auto")}>
        Volver al menú
      </button>
    </div>
  );
}
