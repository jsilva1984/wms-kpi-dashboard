"use client";

import { useEffect, useReducer, useRef } from "react";
import { CheckCircle2 } from "lucide-react";

import { Aviso } from "@/components/admin/primitivas";
import { NUM } from "@/components/expedicion/comunes";
import { vibrar } from "@/components/expedicion/control/dispositivo";
import { TACTIL_TEAL, TACTIL_TEAL_SUAVE } from "@/components/expedicion/control/estilos";
import { LectorFisico } from "@/components/pack-hold/handheld/LectorFisico";
import { ListaPlanes } from "@/components/pack-hold/handheld/ListaPlanes";
import { ListaPosiciones } from "@/components/pack-hold/handheld/ListaPosiciones";
import { PasoLectura } from "@/components/pack-hold/handheld/PasoLectura";
import { usePlanesActivos, useRecoger } from "@/hooks/queries/usePackHold";
import {
  buscarPosicion,
  contarRecogidas,
  DESPACHO_INICIAL,
  leerDespacho,
  reducirDespacho,
  siguientePosicion,
  situacionDespacho,
  type PedidoRecoger,
} from "@/lib/pack-hold/handheld";
import { cn } from "@/lib/utils";
import type { Plan } from "@/schemas/pack-hold/packHold";

/** Plan → posición → contenedor de su guía, hasta completar el plan. */
export function Despacho({ onVolver }: { onVolver: () => void }) {
  const [estado, despachar] = useReducer(reducirDespacho, DESPACHO_INICIAL);
  const planes = usePlanesActivos();
  const recoger = useRecoger();
  const enCurso = useRef(false);
  const ocupado = recoger.isPending;
  const situacion = situacionDespacho(estado, planes.data?.planes, ocupado);

  if (situacion.tipo === "completo") {
    return <PlanCompleto plan={situacion.plan} onOtro={() => despachar({ tipo: "salir" })} onVolver={onVolver} />;
  }

  if (situacion.tipo !== "recogiendo") {
    return (
      <div className="flex flex-1 flex-col gap-3">
        <h2 className="text-xl font-bold text-foreground">Despacho: elegí un plan</h2>
        {situacion.tipo === "inactivo" && <PlanInactivo key={situacion.plan.id} codigo={situacion.plan.codigo} />}
        <ListaPlanes consulta={planes} onElegir={(plan) => despachar({ tipo: "elegir", plan })} />
        <button type="button" onClick={onVolver} className={cn(TACTIL_TEAL_SUAVE, "mt-auto")}>
          Volver al menú
        </button>
      </div>
    );
  }

  const { plan } = situacion;
  const { posicion, aviso, fallido } = estado;
  const siguiente = siguientePosicion(plan);

  const enviar = (pedido: PedidoRecoger) => {
    if (enCurso.current) return;
    enCurso.current = true;
    recoger.mutate(pedido, {
      onSuccess: (resultado) => {
        vibrar(resultado.ok ? "nuevo" : "ajeno");
        despachar({ tipo: "respuesta", pedido, resultado });
      },
      onError: (e) => {
        vibrar("ajeno");
        despachar({ tipo: "falla", pedido, falla: { mensaje: e.message, status: e.status } });
      },
      onSettled: () => {
        enCurso.current = false;
      },
    });
  };

  const leer = (codigo: string): boolean => {
    if (enCurso.current) return false;
    const lectura = leerDespacho(posicion, plan, codigo);
    if ("pedido" in lectura) enviar(lectura.pedido);
    else if ("posicion" in lectura) {
      vibrar("nuevo");
      despachar({ tipo: "posicion", posicion: lectura.posicion });
    } else {
      vibrar("ajeno");
      despachar({ tipo: "aviso", aviso: lectura.aviso });
    }
    return true;
  };

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className={cn(NUM, "text-lg leading-tight font-bold break-all text-foreground")}>{plan.codigo}</h2>
          <p className="truncate text-base text-muted-foreground">{plan.cliente}</p>
        </div>
        <p className={cn(NUM, "shrink-0 text-3xl leading-none font-bold text-foreground")}>
          {contarRecogidas(plan)}
          <span className="text-xl text-muted-foreground">/{plan.posiciones.length}</span>
          <span className="sr-only"> posiciones recogidas</span>
        </p>
      </div>
      <PasoLectura
        paso={posicion === null ? 1 : 2}
        consigna={posicion === null ? "Escaneá la posición" : "Escaneá un contenedor de la guía"}
        ocupado={ocupado}
        aviso={aviso}
        onReintentar={fallido && (() => enviar(fallido))}
      >
        {posicion === null ? (
          siguiente && (
            <p className="mt-1 text-base text-muted-foreground">
              Sigue <span className={cn(NUM, "text-xl font-bold break-all text-foreground")}>{siguiente.posicion}</span>
            </p>
          )
        ) : (
          <p className="mt-1 text-base text-foreground">
            <span className={cn(NUM, "text-xl font-bold break-all")}>{posicion}</span> · Guía{" "}
            <span className={cn(NUM, "font-bold")}>{buscarPosicion(plan, posicion)?.guia ?? "—"}</span>
          </p>
        )}
      </PasoLectura>
      <LectorFisico etiqueta={posicion === null ? "Código de la posición" : "Código del contenedor"} onLeer={leer} />
      {posicion !== null && (
        <button
          type="button"
          disabled={ocupado}
          onClick={() => despachar({ tipo: "cambiar" })}
          className={TACTIL_TEAL_SUAVE}
        >
          Cambiar de posición
        </button>
      )}
      {planes.isError && (
        <Aviso tono="amber" role="status">
          No se pudo actualizar el plan: puede faltar lo que recogió otro equipo.
        </Aviso>
      )}
      <ListaPosiciones plan={plan} />
      <button
        type="button"
        disabled={ocupado}
        onClick={() => despachar({ tipo: "salir" })}
        className={cn(TACTIL_TEAL_SUAVE, "mt-auto")}
      >
        Volver a los planes
      </button>
    </div>
  );
}

function PlanInactivo({ codigo }: { codigo: string }) {
  // Puede aparecer sin que nadie haya escaneado: hay que hacerse notar.
  useEffect(() => vibrar("ajeno"), []);
  return (
    <Aviso tono="rose" role="alert" className="text-base">
      El plan <span className={cn(NUM, "font-bold break-all")}>{codigo}</span> ya no está activo: se completó o lo
      cancelaron. Elegí otro.
    </Aviso>
  );
}

function PlanCompleto({ plan, onOtro, onVolver }: { plan: Plan; onOtro: () => void; onVolver: () => void }) {
  return (
    <div className="flex flex-1 flex-col gap-3">
      <div role="alert" className="flex flex-col items-center gap-2 rounded-xl bg-emerald-700 px-4 py-8 text-center text-white">
        <CheckCircle2 aria-hidden className="h-16 w-16" strokeWidth={1.75} />
        <p className="text-3xl font-bold">Plan completo</p>
        <p className={cn(NUM, "text-xl font-bold break-all")}>{plan.codigo}</p>
        <p className="text-base break-words">{plan.cliente}</p>
        <p className="text-base">
          <span className={NUM}>{plan.posiciones.length}</span>{" "}
          {plan.posiciones.length === 1 ? "posición recogida" : "posiciones recogidas"}
        </p>
      </div>
      <button type="button" onClick={onOtro} className={cn(TACTIL_TEAL, "min-h-14 text-lg")}>
        Elegir otro plan
      </button>
      <button type="button" onClick={onVolver} className={TACTIL_TEAL_SUAVE}>
        Volver al menú
      </button>
    </div>
  );
}
