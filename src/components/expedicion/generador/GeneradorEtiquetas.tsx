"use client";

import { useCallback, useRef, useState } from "react";
import { Confirmacion } from "@/components/admin/primitivas";
import { Editor, EditorDeModelo, type PropsEditor } from "@/components/expedicion/generador/Editor";
import { FilaModelos } from "@/components/expedicion/generador/FilaModelos";
import { useImpresion } from "@/components/expedicion/generador/useImpresion";
import { useImpresoraZebra } from "@/hooks/useImpresoraZebra";

interface Abierto {
  /** Cambia cada vez que se abre algo: es la `key` del editor. */
  clave: number;
  /** Modelo que se pidió abrir; null = nuevo. */
  abrir: number | null;
  /** Modelo que se está editando. Al guardar uno nuevo pasa a ser el guardado, sin reabrir el editor. */
  elegido: number | null;
}

export function GeneradorEtiquetas() {
  const zebra = useImpresoraZebra();
  const impresion = useImpresion(zebra);
  const [abierto, setAbierto] = useState<Abierto>({ clave: 0, abrir: null, elegido: null });
  /** Destino que espera la confirmación de perder los cambios. */
  const [pendiente, setPendiente] = useState<{ id: number | null } | null>(null);
  const sucio = useRef(false);
  const onSucio = useCallback((v: boolean) => {
    sucio.current = v;
  }, []);

  const abrir = (id: number | null) => setAbierto((a) => ({ clave: a.clave + 1, abrir: id, elegido: id }));
  const pedirAbrir = (id: number | null) => {
    if (sucio.current) setPendiente({ id });
    else abrir(id);
  };

  const { clave } = abierto;
  const props: PropsEditor = {
    zebra,
    impresion,
    onSucio,
    // Si mientras se guardaba se abrió otro modelo, la respuesta no cambia el elegido.
    onGuardado: (id) => setAbierto((a) => (a.clave === clave ? { ...a, elegido: id } : a)),
    onEliminado: () => setAbierto((a) => (a.clave === clave ? { clave: a.clave + 1, abrir: null, elegido: null } : a)),
    onRecargar: pedirAbrir,
  };

  return (
    <div className="flex flex-col gap-6">
      <FilaModelos
        elegido={abierto.elegido}
        onElegir={(id) => {
          if (id !== abierto.elegido) pedirAbrir(id);
        }}
        onNuevo={() => pedirAbrir(null)}
      />

      {abierto.abrir === null ? (
        <Editor key={clave} inicial={null} {...props} />
      ) : (
        <EditorDeModelo key={clave} id={abierto.abrir} {...props} />
      )}

      <Confirmacion
        abierto={pendiente !== null}
        titulo="Cambios sin guardar"
        mensaje="Si seguís, se pierden los cambios que no guardaste."
        textoConfirmar="Descartar cambios"
        onConfirmar={() => {
          if (pendiente) abrir(pendiente.id);
          setPendiente(null);
        }}
        onCancelar={() => setPendiente(null)}
      />
    </div>
  );
}
