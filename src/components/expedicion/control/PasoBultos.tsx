"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { CloudOff } from "lucide-react";

import { Aviso } from "@/components/admin/primitivas";
import { CodigoHoja, NombreLocal } from "@/components/expedicion/compartidos";
import { NUM } from "@/components/expedicion/comunes";
import { DialogoFaltan } from "@/components/expedicion/control/DialogoFaltan";
import { usePantallaEncendida, vibrar } from "@/components/expedicion/control/dispositivo";
import { EnvioLecturas } from "@/components/expedicion/control/envioLecturas";
import { TACTIL_TEAL, TACTIL_TEAL_SUAVE } from "@/components/expedicion/control/estilos";
import { Lector } from "@/components/expedicion/control/Lector";
import { ListaBultos } from "@/components/expedicion/control/ListaBultos";
import { UltimaLectura, type Ultima } from "@/components/expedicion/control/UltimaLectura";
import { useFinalizarControl, useRefrescarAbiertos } from "@/hooks/queries/useControlBultos";
import { contarEscaneados, faltantes, marcarEscaneados, ordenarBultos, resolverLectura } from "@/lib/expedicion/control";
import { cn } from "@/lib/utils";
import {
  claveBulto,
  hojaDeCodigo,
  type BultoControl,
  type Control,
  type ResultadoControl,
} from "@/schemas/expedicion/controlBultos";

interface PasoBultosProps {
  control: Control;
  /** Vuelve al paso 1; el control queda abierto. */
  onSalir: () => void;
  onTerminado: (resultado: ResultadoControl, faltan: readonly BultoControl[]) => void;
}

/** Paso 2: escanear los bultos. Cada lectura se resuelve acá y se manda por detrás (EnvioLecturas). */
export function PasoBultos({ control, onSalir, onTerminado }: PasoBultosProps) {
  const router = useRouter();
  const [envio] = useState(() => new EnvioLecturas(control.id));
  const { pendientes, fallando, rechazo, escaneados } = useSyncExternalStore(envio.suscribir, envio.leer, envio.leer);
  // Empieza con lo que quedó sin mandar la vez anterior.
  const [leidos, setLeidos] = useState<readonly string[]>(() => envio.codigosPendientes());
  const [yaEstaban] = useState(() => contarEscaneados(marcarEscaneados(control.bultos, leidos)));
  const [ultima, setUltima] = useState<Ultima | null>(null);
  const [faltan, setFaltan] = useState<readonly BultoControl[] | null>(null);
  const finalizar = useFinalizarControl(envio.finalizar);
  const refrescarAbiertos = useRefrescarAbiertos();
  const ocupado = useRef(false);

  usePantallaEncendida();
  useEffect(() => envio.arrancar(), [envio]);

  const bultos = useMemo(
    () => marcarEscaneados(control.bultos, [...escaneados, ...leidos]),
    [control.bultos, escaneados, leidos]
  );
  const lista = useMemo(() => ordenarBultos(bultos, leidos), [bultos, leidos]);
  const listos = contarEscaneados(bultos);
  const total = bultos.length;
  const completo = listos === total;

  const leer = (codigo: string) => {
    // La hoja recién escaneada suele seguir frente a la cámara: no es un bulto ajeno.
    if (hojaDeCodigo(codigo) === control.hojaId) return;
    const resultado = resolverLectura(bultos, codigo);
    envio.agregar(codigo);
    if (resultado === "nuevo") setLeidos((l) => [...l, claveBulto(codigo)]);
    setUltima((u) => ({ resultado, codigo, n: (u?.n ?? 0) + 1 }));
    vibrar(resultado);
  };

  const terminar = (aceptarFaltante: boolean) => {
    if (ocupado.current) return;
    ocupado.current = true;
    finalizar.mutate(aceptarFaltante, {
      onSuccess: (r) => {
        const sinEscanear = faltantes(control.bultos, r.escaneados);
        if (r.resultado === null) setFaltan(sinEscanear);
        else onTerminado(r.resultado, sinEscanear);
      },
      onSettled: () => {
        ocupado.current = false;
      },
    });
  };

  const salir = () => {
    void envio.despedir().then(refrescarAbiertos);
    onSalir();
  };

  const seguir = () => {
    setFaltan(null);
    finalizar.reset();
  };

  const errorAlTerminar = finalizar.error && !rechazo ? finalizar.error.message : null;
  const dialogoAbierto = faltan !== null && !rechazo;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <CodigoHoja id={control.hojaId} className="text-sm text-muted-foreground" />
          <p className="text-lg leading-tight font-bold text-foreground">
            <NombreLocal local={control.local} />
          </p>
        </div>
        <p
          className={cn(
            NUM,
            "shrink-0 text-4xl leading-none font-bold",
            completo ? "text-emerald-600 dark:text-emerald-400" : "text-foreground"
          )}
        >
          {listos}
          <span className="text-2xl text-muted-foreground"> / {total}</span>
        </p>
      </div>
      <div
        role="progressbar"
        aria-label="Bultos escaneados"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={listos}
        className="h-3 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn(
            "h-full origin-left rounded-full transition-transform duration-150 ease-out",
            completo ? "bg-emerald-500" : "bg-teal-500"
          )}
          style={{ transform: `scaleX(${listos / total})` }}
        />
      </div>

      {rechazo ? (
        <div className="flex flex-col gap-3">
          <Aviso tono="rose" role="alert" className="text-base">
            {rechazo.message}
          </Aviso>
          {rechazo.status === 401 ? (
            <button type="button" onClick={() => router.push("/login?next=/expedicion/control-bultos")} className={TACTIL_TEAL}>
              Iniciar sesión
            </button>
          ) : (
            <button type="button" onClick={salir} className={TACTIL_TEAL}>
              Volver a escanear la hoja
            </button>
          )}
        </div>
      ) : (
        <>
          <UltimaLectura ultima={ultima} />
          <Lector
            pausado={dialogoAbierto || finalizar.isPending}
            etiqueta="Código del bulto"
            ejemplo="Código de la caja"
            onLeer={leer}
          />
        </>
      )}

      {fallando && pendientes > 0 && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <CloudOff aria-hidden className="h-4 w-4 shrink-0 text-amber-500" strokeWidth={1.75} />
          <span>
            Sin conexión: <span className={NUM}>{pendientes}</span>{" "}
            {pendientes === 1 ? "lectura guardada" : "lecturas guardadas"} en el celular
          </span>
        </p>
      )}
      {control.retomado && (
        <Aviso tono="blue">
          Seguís donde quedó: ya había <span className={NUM}>{yaEstaban}</span>{" "}
          {yaEstaban === 1 ? "escaneado" : "escaneados"}
        </Aviso>
      )}
      {control.avisos.length > 0 && (
        <Aviso tono="amber">
          <p className="font-bold">Revisá a mano</p>
          <ul className="mt-1 list-disc pl-4">
            {control.avisos.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </Aviso>
      )}

      <section aria-label="Bultos de la hoja">
        <ListaBultos bultos={lista} conEstado />
      </section>

      {!rechazo && (
        <div className="sticky bottom-0 -mx-4 mt-auto -mb-4 flex flex-col gap-2 border-t border-border/70 bg-background p-4">
          {errorAlTerminar && !dialogoAbierto && (
            <Aviso tono="rose" role="alert">
              {errorAlTerminar}
            </Aviso>
          )}
          <div className="flex gap-3">
            <button type="button" disabled={finalizar.isPending} onClick={salir} className={TACTIL_TEAL_SUAVE}>
              Salir
            </button>
            <button
              type="button"
              disabled={finalizar.isPending}
              aria-busy={finalizar.isPending}
              onClick={() => terminar(false)}
              className={cn(TACTIL_TEAL, "flex-1")}
            >
              {finalizar.isPending ? "Terminando…" : "Terminar control"}
            </button>
          </div>
        </div>
      )}

      {dialogoAbierto && (
        <DialogoFaltan
          faltan={faltan}
          pendiente={finalizar.isPending}
          error={errorAlTerminar}
          onSeguir={seguir}
          onCerrarConFaltante={() => terminar(true)}
        />
      )}
    </div>
  );
}
