"use client";

import { useRef, useState } from "react";
import { ArrowLeftRight, Package } from "lucide-react";
import { Aviso, Confirmacion } from "@/components/admin/primitivas";
import { NUM } from "@/components/expedicion/comunes";
import { FormInterlocal } from "@/components/expedicion/FormInterlocal";
import { InterlocalesSkeleton } from "@/components/expedicion/InterlocalesSkeleton";
import { TablaInterlocales } from "@/components/expedicion/TablaInterlocales";
import { KpiCard } from "@/components/kpis/KpiCard";
import { ErrorCarga } from "@/components/noecom/Estados";
import { useEliminarInterlocal, useGuardarInterlocal, useInterlocales } from "@/hooks/queries/useInterlocales";
import {
  agregarEtiqueta,
  formSiguiente,
  formVacio,
  hayCambios,
  interlocalAForm,
  validarForm,
  type FormInterlocal as EstadoForm,
} from "@/lib/expedicion/formInterlocal";
import { fmtEntero } from "@/lib/format";
import { hoyArgentina } from "@/lib/reglas/ecom";
import type { Interlocal, InterlocalesResponse } from "@/schemas/expedicion/interlocales";

function Pantalla({ datos }: { datos: InterlocalesResponse }) {
  const { interlocales, locales, proximoNumero, ultimaEtiqueta, puedeEliminar } = datos;
  const guardar = useGuardarInterlocal();
  const eliminar = useEliminarInterlocal();

  // El formulario vive acá y no se vuelve a leer de `datos`: un refetch no pisa lo que se está cargando.
  const [form, setForm] = useState<EstadoForm>(() => formVacio(locales, hoyArgentina()));
  const [base, setBase] = useState<EstadoForm>(form);
  const [clave, setClave] = useState(0);
  const [intentado, setIntentado] = useState(false);
  const [guardado, setGuardado] = useState<string | null>(null);
  const [porAbrir, setPorAbrir] = useState<Interlocal | null>(null);
  const [porEliminar, setPorEliminar] = useState<Interlocal | null>(null);
  const refForm = useRef<HTMLElement>(null);
  // Candado síncrono contra doble clic (el estado de React llega un render tarde).
  const ocupado = useRef(false);

  const validacion = validarForm(form, proximoNumero);
  const errores = intentado && !validacion.ok ? validacion.errores : {};

  const abrirForm = (nuevo: EstadoForm) => {
    setForm(nuevo);
    setBase(nuevo);
    setClave((c) => c + 1);
    setIntentado(false);
  };

  const limpiar = () => {
    guardar.reset();
    setGuardado(null);
    abrirForm(formVacio(locales, hoyArgentina()));
  };

  const modificar = (i: Interlocal) => {
    guardar.reset();
    setGuardado(null);
    setPorAbrir(null);
    abrirForm(interlocalAForm(i));
    requestAnimationFrame(() => {
      refForm.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      refForm.current?.focus({ preventScroll: true });
    });
  };

  const pedirModificar = (i: Interlocal) => {
    if (ocupado.current) return;
    if (hayCambios(form, base)) setPorAbrir(i);
    else modificar(i);
  };

  const agregar = (crudo: string): string | null => {
    const r = agregarEtiqueta(form, crudo, { ultimaEtiqueta, interlocales });
    if (!r.ok) return r.error;
    setForm(r.form);
    return null;
  };

  const confirmarGuardado = () => {
    if (ocupado.current) return;
    setGuardado(null);
    if (!validacion.ok) {
      guardar.reset();
      setIntentado(true);
      return;
    }
    ocupado.current = true;
    guardar.mutate(
      { datos: validacion.body, edicion: form.edicion && { id: form.edicion.id, version: form.edicion.version } },
      {
        onSuccess: ({ movimiento }) => {
          setGuardado(movimiento);
          abrirForm(formSiguiente(form));
        },
        onSettled: () => {
          ocupado.current = false;
        },
      }
    );
  };

  const confirmarEliminacion = () => {
    if (!porEliminar || eliminar.isPending) return;
    const { id, version } = porEliminar;
    eliminar.mutate({ id, version }, { onSettled: () => setPorEliminar((p) => (p?.id === id ? null : p)) });
  };

  const resultado = guardar.isError ? (
    <Aviso tono="rose" onCerrar={() => guardar.reset()}>
      No se guardó. {guardar.error.message}
    </Aviso>
  ) : guardado !== null ? (
    <Aviso tono="emerald" onCerrar={() => setGuardado(null)}>
      Se guardó el movimiento <span className={NUM}>{guardado}</span>.
    </Aviso>
  ) : null;

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <KpiCard title="Pendientes" value={fmtEntero.format(interlocales.length)} unit="interlocales" icon={ArrowLeftRight} />
        <KpiCard
          title="Bultos"
          value={fmtEntero.format(interlocales.reduce((total, i) => total + i.bultos, 0))}
          icon={Package}
          status="trend"
        />
      </div>

      <FormInterlocal
        ref={refForm}
        form={form}
        clave={clave}
        locales={locales}
        proximoNumero={proximoNumero}
        errores={errores}
        guardando={guardar.isPending}
        resultado={resultado}
        onCambiar={(cambio) => setForm((f) => ({ ...f, ...cambio }))}
        onAgregar={agregar}
        onLimpiar={limpiar}
        onGuardar={confirmarGuardado}
      />

      {eliminar.isError && (
        <Aviso tono="rose" role="alert" onCerrar={() => eliminar.reset()}>
          No se eliminó. {eliminar.error.message}
        </Aviso>
      )}

      <TablaInterlocales
        interlocales={interlocales}
        editandoId={form.edicion?.id ?? null}
        onModificar={pedirModificar}
        onEliminar={puedeEliminar ? setPorEliminar : undefined}
      />

      <Confirmacion
        abierto={porAbrir !== null}
        titulo="Hay datos sin guardar"
        mensaje={
          <>
            Si modificás el movimiento <span className={NUM}>{porAbrir?.movimiento}</span> se pierde lo que cargaste en el
            formulario.
          </>
        }
        textoConfirmar="Descartar y modificar"
        onConfirmar={() => porAbrir && modificar(porAbrir)}
        onCancelar={() => setPorAbrir(null)}
      />
      <Confirmacion
        abierto={porEliminar !== null}
        titulo="Eliminar interlocal"
        mensaje={
          <>
            Se elimina el movimiento <span className={NUM}>{porEliminar?.movimiento}</span>. Sus etiquetas quedan libres para
            usarlas en otro.
          </>
        }
        textoConfirmar={eliminar.isPending ? "Eliminando…" : "Eliminar"}
        pendiente={eliminar.isPending}
        onConfirmar={confirmarEliminacion}
        onCancelar={() => setPorEliminar(null)}
      />
    </>
  );
}

export function Interlocales() {
  const query = useInterlocales();
  if (query.isPending) return <InterlocalesSkeleton />;
  return (
    <div className="flex flex-col gap-6">
      {query.isError && (
        <ErrorCarga
          error={query.error}
          onReintentar={() => void query.refetch()}
          reintentando={query.isFetching}
          titulo="No se pudieron cargar los interlocales"
        />
      )}
      {query.data && <Pantalla datos={query.data} />}
    </div>
  );
}
