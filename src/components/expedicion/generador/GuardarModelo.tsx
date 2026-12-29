"use client";

import { useId, useState } from "react";
import { CopyPlus, Loader2, Save, Trash2 } from "lucide-react";
import { Aviso, Confirmacion } from "@/components/admin/primitivas";
import { BOTON_ROSE_SUAVE, BOTON_TEAL, BOTON_TEAL_SUAVE, TARJETA } from "@/components/expedicion/comunes";
import { mensajeDe, primerProblema } from "@/components/expedicion/generador/formulario";
import { CAMPO, Campo, Encabezado } from "@/components/expedicion/generador/piezas";
import { useEliminarModelo, useGuardarModelo } from "@/hooks/queries/useGenerador";
import { cn } from "@/lib/utils";
import {
  GuardarModeloBodySchema,
  type DatosModelo,
  type DisenoEtiqueta,
  type GuardarModeloBody,
  type ModeloDetalle,
} from "@/schemas/expedicion/generador";

export type ModeloGuardado = Pick<ModeloDetalle, "id" | "version" | "nombre">;

export function GuardarModelo({
  nombre,
  diseno,
  datos,
  guardado,
  sucio,
  onNombre,
  onGuardado,
  onEliminado,
  onRecargar,
}: {
  nombre: string;
  diseno: DisenoEtiqueta;
  /** null = falta elegir la lista. */
  datos: DatosModelo | null;
  /** null = modelo nuevo. */
  guardado: ModeloGuardado | null;
  sucio: boolean;
  onNombre: (nombre: string) => void;
  onGuardado: (detalle: ModeloDetalle, enviado: GuardarModeloBody) => void;
  onEliminado: () => void;
  onRecargar: (id: number) => void;
}) {
  const idTitulo = useId();
  const guardar = useGuardarModelo();
  const eliminar = useEliminarModelo();
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string; delServidor?: boolean } | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const ocupado = guardar.isPending || eliminar.isPending;

  const mandar = async (comoNuevo: boolean) => {
    if (ocupado) return;
    if (!datos) {
      setResultado({ ok: false, texto: "Elegí el Excel con la lista." });
      return;
    }
    const modelo: GuardarModeloBody = { nombre: nombre.trim(), diseno, datos };
    const problema = primerProblema(GuardarModeloBodySchema.safeParse(modelo));
    if (problema) {
      setResultado({ ok: false, texto: problema });
      return;
    }
    setResultado(null);
    try {
      const edicion = guardado && !comoNuevo ? { id: guardado.id, version: guardado.version } : null;
      onGuardado(await guardar.mutateAsync({ modelo, edicion }), modelo);
      setResultado({ ok: true, texto: "Modelo guardado." });
    } catch (err) {
      setResultado({ ok: false, texto: mensajeDe(err), delServidor: true });
    }
  };

  const borrar = async () => {
    if (!guardado || ocupado) return;
    setResultado(null);
    try {
      await eliminar.mutateAsync({ id: guardado.id, version: guardado.version });
      onEliminado();
    } catch (err) {
      setConfirmando(false);
      setResultado({ ok: false, texto: mensajeDe(err), delServidor: true });
    }
  };

  return (
    <section className={cn(TARJETA, "border-t-teal-500")} aria-labelledby={idTitulo}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Encabezado icono={Save} titulo="Guardar modelo" id={idTitulo} />
        <span role="status" className="text-xs font-semibold text-amber-700 dark:text-amber-300">
          {sucio ? "Cambios sin guardar" : ""}
        </span>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void mandar(false);
        }}
        className="flex flex-col gap-4"
      >
        <Campo etiqueta="Nombre del modelo" className="max-w-md">
          {(id) => (
            <input
              id={id}
              value={nombre}
              maxLength={60}
              autoComplete="off"
              onChange={(e) => onNombre(e.target.value)}
              className={CAMPO}
            />
          )}
        </Campo>
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={ocupado || (!!guardado && !sucio)} aria-busy={guardar.isPending} className={BOTON_TEAL}>
            {guardar.isPending ? (
              <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <Save aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            )}
            {guardar.isPending ? "Guardando…" : guardado ? "Guardar cambios" : "Guardar"}
          </button>
          {guardado && (
            <>
              <button
                type="button"
                onClick={() => void mandar(true)}
                disabled={ocupado}
                className={cn(BOTON_TEAL_SUAVE, "h-10 text-sm")}
              >
                <CopyPlus aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                Guardar como nuevo
              </button>
              <button
                type="button"
                onClick={() => setConfirmando(true)}
                disabled={ocupado}
                className={cn(BOTON_ROSE_SUAVE, "h-10 text-sm sm:ml-auto")}
              >
                <Trash2 aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                Eliminar
              </button>
            </>
          )}
        </div>
      </form>

      <div aria-live="polite" className="empty:hidden">
        {resultado && !resultado.ok && (
          <Aviso tono="rose" onCerrar={() => setResultado(null)}>
            <span className="block break-words">{resultado.texto}</span>
            {resultado.delServidor && guardado && (
              <button
                type="button"
                onClick={() => onRecargar(guardado.id)}
                className="mt-1 rounded-sm text-xs font-semibold underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              >
                Volver a abrir el modelo guardado
              </button>
            )}
          </Aviso>
        )}
        {resultado?.ok && !sucio && (
          <Aviso tono="emerald" onCerrar={() => setResultado(null)}>
            {resultado.texto}
          </Aviso>
        )}
      </div>

      <Confirmacion
        abierto={confirmando}
        titulo="Eliminar modelo"
        mensaje={
          <>
            Se elimina <span className="font-semibold text-foreground">{guardado?.nombre}</span> para todos. No se puede
            deshacer.
          </>
        }
        textoConfirmar={eliminar.isPending ? "Eliminando…" : "Eliminar"}
        pendiente={eliminar.isPending}
        onConfirmar={() => void borrar()}
        onCancelar={() => setConfirmando(false)}
      />
    </section>
  );
}
