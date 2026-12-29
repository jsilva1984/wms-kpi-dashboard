"use client";

import { useRef, useState } from "react";
import { mensajeDe } from "@/components/expedicion/generador/formulario";
import { etiquetaImpresora } from "@/components/exportaciones/ImprimirZebra";
import type { ImpresoraZebra } from "@/hooks/useImpresoraZebra";
import { zplDeModelo, type RenglonEtiqueta } from "@/lib/expedicion/generador";
import type { DisenoEtiqueta } from "@/schemas/expedicion/generador";

/** Lo que se confirmó imprimir. Queda congelado: seguir un envío cortado no depende de la configuración actual. */
export interface Trabajo {
  diseno: DisenoEtiqueta;
  hojas: readonly (readonly RenglonEtiqueta[])[];
  copias: number;
  onTerminado: () => void;
}

interface EnvioBase {
  trabajo: Trabajo;
  /** Hojas ya mandadas, sin contar copias. */
  enviadas: number;
  impresora: string;
}
export type Envio = (EnvioBase & { fase: "enviando" | "ok" }) | (EnvioBase & { fase: "error"; mensaje: string });

/** Impresión en curso. Vive en la pantalla y no en el editor, para no perderse al cambiar de modelo. */
export function useImpresion(zebra: ImpresoraZebra) {
  const [envio, setEnvio] = useState<Envio | null>(null);
  // Candado síncrono contra doble click (el estado de React llega un render tarde).
  const candado = useRef(false);

  const enviar = async (trabajo: Trabajo, yaEnviadas: number) => {
    if (candado.current || !zebra.elegida) return;
    candado.current = true;
    const base = { trabajo, impresora: etiquetaImpresora(zebra.elegida) };
    let enviadas = yaEnviadas;
    setEnvio({ ...base, fase: "enviando", enviadas });
    try {
      const zpls = zplDeModelo(trabajo.diseno, trabajo.hojas.slice(yaEnviadas), trabajo.copias);
      const r = await zebra.imprimir(zpls, (n) => {
        enviadas = yaEnviadas + n;
        setEnvio({ ...base, fase: "enviando", enviadas });
      });
      if (r.ok) {
        setEnvio({ ...base, fase: "ok", enviadas: trabajo.hojas.length });
        trabajo.onTerminado();
      } else if (r.detalle?.tipo === "envio") {
        // El mensaje del hook cuenta desde el reintento; acá se cuenta desde el principio.
        enviadas = yaEnviadas + r.detalle.enviados;
        setEnvio({ ...base, fase: "error", enviadas, mensaje: `Se cortó el envío: ${r.detalle.mensaje}` });
      } else {
        setEnvio({ ...base, fase: "error", enviadas, mensaje: r.mensaje });
      }
    } catch (err) {
      setEnvio({ ...base, fase: "error", enviadas, mensaje: `No se pudieron armar las etiquetas: ${mensajeDe(err)}` });
    }
    candado.current = false;
  };

  return {
    envio,
    imprimiendo: envio?.fase === "enviando",
    imprimir: (trabajo: Trabajo) => enviar(trabajo, 0),
    seguir: async () => {
      if (envio?.fase === "error") await enviar(envio.trabajo, envio.enviadas);
    },
    cerrar: () => setEnvio(null),
  };
}

export type Impresion = ReturnType<typeof useImpresion>;
