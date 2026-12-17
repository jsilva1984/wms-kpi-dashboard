"use client";

import { useState } from "react";
import { Building2, CheckCircle2, Info, Loader2, Save } from "lucide-react";
import { Aviso, BOTON_SECUNDARIO, INPUT_CLASS } from "@/components/admin/primitivas";
import { ClientesSkeleton } from "@/components/exportaciones/ExportacionesSkeletons";
import { BOTON_INDIGO, camposFaltantes, ETIQUETA, listaHumana, NUM, nombrePais } from "@/components/exportaciones/comunes";
import { useClientesExportacion, useGuardarClienteExportacion } from "@/hooks/queries/useExportaciones";
import { fmtFechaHora } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  CAMPOS_CLIENTE,
  clienteCompleto,
  GuardarClienteBodySchema,
  LARGO_MAXIMO_CAMPO_CLIENTE,
  limpiarCampo,
  type CampoCliente,
  type ClienteExportacion,
} from "@/schemas/exportaciones/exportaciones";

type Valores = Record<CampoCliente, string>;

const valoresDe = (c: ClienteExportacion): Valores =>
  Object.fromEntries(CAMPOS_CLIENTE.map(({ campo }) => [campo, c[campo]])) as Valores;

/** Ayuda y ejemplo por campo (el ID fiscal es el que más se olvida: va en el rótulo). */
const AYUDA: Record<CampoCliente, { placeholder: string; ayuda?: string }> = {
  codigo: { placeholder: "ej. 418084" },
  razonSocial: { placeholder: "Razón social del importador" },
  idFiscal: {
    placeholder: "ej. 21-123456-0001 / B12345678",
    ayuda:
      "CUIT (Uruguay) o NIF (España) del importador. Se imprime en los rótulos: sin este dato no se pueden generar.",
  },
  direccion: { placeholder: "Calle, número, piso" },
  ciudad: { placeholder: "ej. MONTEVIDEO" },
  paisNombre: { placeholder: "ej. URUGUAY", ayuda: "Tal como se imprime en el PL y en el rótulo (destino)." },
};

function TarjetaCliente({ cliente }: { cliente: ClienteExportacion }) {
  const guardar = useGuardarClienteExportacion();
  const [valores, setValores] = useState<Valores>(() => valoresDe(cliente));
  // Si llega una versión nueva del servidor (después de guardar o de otro usuario), el formulario la toma.
  const [version, setVersion] = useState(cliente.actualizadoEn);
  if (version !== cliente.actualizadoEn) {
    setVersion(cliente.actualizadoEn);
    setValores(valoresDe(cliente));
  }

  const completo = clienteCompleto(cliente);
  const faltan = camposFaltantes(cliente);
  const cambiado = CAMPOS_CLIENTE.some(({ campo }) => limpiarCampo(valores[campo]) !== limpiarCampo(cliente[campo]));
  const validacion = GuardarClienteBodySchema.safeParse({ pais: cliente.pais, ...valores });
  const errorValidacion = validacion.success ? null : (validacion.error.issues[0]?.message ?? "Revisá los datos.");
  const pais = nombrePais(cliente.pais);

  const onGuardar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validacion.success || !cambiado) return;
    guardar.mutate({ pais: cliente.pais, ...valores });
  };

  return (
    <form
      onSubmit={onGuardar}
      aria-labelledby={`cli-${cliente.pais}`}
      className={cn(
        "flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 bg-card p-5 shadow-xs",
        completo ? "border-t-indigo-500" : "border-t-amber-500"
      )}
    >
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
          <Building2 aria-hidden className="h-4.5 w-4.5" strokeWidth={1.75} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={`cli-${cliente.pais}`} className="text-base font-semibold tracking-tight text-foreground">
              {pais}
            </h2>
            <span className={cn(NUM, "rounded-md border border-indigo-500/30 bg-indigo-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300")}>
              {cliente.pais}
            </span>
            {completo ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 aria-hidden className="h-3 w-3" strokeWidth={1.75} />
                Completo
              </span>
            ) : (
              <span className="inline-flex items-center rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                Incompleto
              </span>
            )}
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {cliente.actualizadoEn ? (
              <>
                Última actualización:{" "}
                <span className={cn(NUM, "text-foreground")}>
                  {fmtFechaHora.format(new Date(cliente.actualizadoEn)).replace(",", "")}
                </span>
              </>
            ) : (
              "Todavía sin cargar."
            )}
          </p>
        </div>
      </div>

      {!completo && (
        <Aviso tono="amber" role="status">
          Falta {listaHumana(faltan)}. Sin los 6 campos no se pueden generar el PL ni los rótulos de {pais}.
        </Aviso>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {CAMPOS_CLIENTE.map(({ campo, etiqueta }) => {
          const id = `cli-${cliente.pais}-${campo}`;
          const { placeholder, ayuda } = AYUDA[campo];
          const vacio = limpiarCampo(valores[campo]) === "";
          return (
            <div key={campo} className={cn("flex flex-col gap-1.5", (campo === "razonSocial" || campo === "direccion") && "sm:col-span-2")}>
              <label htmlFor={id} className={cn(ETIQUETA, "inline-flex items-center gap-1")}>
                {etiqueta}
                {ayuda && (
                  <span title={ayuda} className="inline-flex text-indigo-500">
                    <Info aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </span>
                )}
              </label>
              <input
                id={id}
                value={valores[campo]}
                onChange={(e) => setValores((v) => ({ ...v, [campo]: e.target.value }))}
                placeholder={placeholder}
                maxLength={LARGO_MAXIMO_CAMPO_CLIENTE}
                autoComplete="off"
                aria-invalid={vacio}
                aria-describedby={ayuda ? `${id}-ayuda` : undefined}
                disabled={guardar.isPending}
                className={cn(
                  INPUT_CLASS,
                  (campo === "codigo" || campo === "idFiscal") && NUM,
                  vacio && "border-amber-500/60"
                )}
              />
              {ayuda && (
                <p id={`${id}-ayuda`} className={cn("text-xs", campo === "idFiscal" ? "text-indigo-700 dark:text-indigo-300" : "text-muted-foreground")}>
                  {ayuda}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {guardar.isError && (
        <Aviso tono="rose" role="alert" onCerrar={() => guardar.reset()}>
          {guardar.error.message}
        </Aviso>
      )}
      {guardar.isSuccess && !cambiado && (
        <Aviso tono="emerald" role="status" onCerrar={() => guardar.reset()}>
          Cliente de {pais} guardado.
        </Aviso>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border/60 pt-4">
        {cambiado && errorValidacion && <span className="text-sm text-amber-700 dark:text-amber-300">{errorValidacion}</span>}
        {!cambiado && !guardar.isSuccess && <span className="text-sm text-muted-foreground">Sin cambios.</span>}
        {cambiado && (
          <button
            type="button"
            className={BOTON_SECUNDARIO}
            disabled={guardar.isPending}
            onClick={() => {
              setValores(valoresDe(cliente));
              guardar.reset();
            }}
          >
            Descartar
          </button>
        )}
        <button type="submit" disabled={!cambiado || !validacion.success || guardar.isPending} className={BOTON_INDIGO}>
          {guardar.isPending ? (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <Save aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          )}
          {guardar.isPending ? "Guardando…" : `Guardar ${pais}`}
        </button>
      </div>
    </form>
  );
}

/**
 * Clientes de exportación: una ficha por país (destinatario / importador). Los usan Crear PL y Crear rótulos;
 * mientras falte algún campo, ninguno de los dos deja generar el PDF.
 */
export function ClientesExportacion() {
  const { data, isPending, error, refetch, isRefetching } = useClientesExportacion();

  if (isPending) return <ClientesSkeleton />;
  if (error) {
    return (
      <Aviso tono="rose" role="alert">
        <span>No se pudieron cargar los clientes: {error.message}</span>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isRefetching}
          className="mt-1 block text-xs font-semibold underline underline-offset-2"
        >
          {isRefetching ? "Reintentando…" : "Reintentar"}
        </button>
      </Aviso>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      {(data?.clientes ?? []).map((c) => (
        <TarjetaCliente key={c.pais} cliente={c} />
      ))}
    </div>
  );
}
