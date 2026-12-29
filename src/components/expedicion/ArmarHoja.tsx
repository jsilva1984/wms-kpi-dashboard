"use client";

import { useId, useState } from "react";
import { Loader2, Printer, Save, Truck, X } from "lucide-react";
import { Aviso, BOTON_SECUNDARIO, CheckboxTri, type EstadoTri } from "@/components/admin/primitivas";
import { CodigoHoja, NombreLocal } from "@/components/expedicion/compartidos";
import { BOTON_TEAL, ETIQUETA, NUM, TARJETA } from "@/components/expedicion/comunes";
import { CampoTexto, TEXTO_ERROR } from "@/components/expedicion/FormInterlocal";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import { FILA_CLASS, Th } from "@/components/noecom/TablaMetricas";
import { useDisponibles } from "@/hooks/queries/useHojasRuta";
import {
  armarBody,
  datosIniciales,
  elegidosDe,
  marcarEnvios,
  motivoNoImprime,
  seleccionInicial,
  separarPorAntiguedad,
  type DatosHoja,
  type Seleccion,
} from "@/lib/expedicion/formHoja";
import { totalesEnvios } from "@/lib/expedicion/hojas";
import { fmtEntero, fmtFecha } from "@/lib/format";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { cn } from "@/lib/utils";
import {
  claveEnvio,
  DIAS_RECIENTES,
  type DisponiblesResponse,
  type Envio,
  type GuardarHojaBody,
  type Hoja,
} from "@/schemas/expedicion/hojasRuta";

const TD = "px-3 py-2.5 align-top";

/* ---------------- Tabla de envíos ---------------- */

function estadoDe(envios: readonly Envio[], seleccion: Seleccion): EstadoTri {
  const n = elegidosDe(envios, seleccion).length;
  return n === 0 ? "ninguno" : n === envios.length ? "todos" : "algunos";
}

/** Con `marcado` lleva casillas; sin él es solo lectura. */
export function TablaEnvios({
  envios,
  etiqueta,
  marcado,
}: {
  envios: readonly Envio[];
  /** Nombre accesible de la tabla. */
  etiqueta: string;
  marcado?: { seleccion: Seleccion; onMarcar: (envios: readonly Envio[], valor: boolean) => void };
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border/70">
      <table aria-label={etiqueta} className="w-full min-w-[620px] border-collapse text-sm">
        <thead>
          <tr>
            {marcado && (
              <Th className="w-10">
                <CheckboxTri
                  estado={estadoDe(envios, marcado.seleccion)}
                  onCambiar={(valor) => marcado.onMarcar(envios, valor)}
                  etiqueta={`Seleccionar todos: ${etiqueta}`}
                  className="accent-teal-500 focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:outline-none"
                />
              </Th>
            )}
            <Th>Envío</Th>
            <Th>Detalle</Th>
            <Th numerico>Producto</Th>
            <Th numerico>Insumos</Th>
          </tr>
        </thead>
        <tbody>
          {envios.map((e) => {
            const clave = claveEnvio(e);
            const tipo = e.tipo === "guia" ? "Guía" : "Interlocal";
            const tildado = marcado?.seleccion.has(clave) ?? false;
            return (
              <tr key={clave} className={cn(FILA_CLASS, tildado && "bg-teal-500/5")}>
                {marcado && (
                  <td className={TD}>
                    <input
                      type="checkbox"
                      checked={tildado}
                      onChange={(ev) => marcado.onMarcar([e], ev.target.checked)}
                      aria-label={`${tipo} ${e.referencia}`}
                      className="h-4 w-4 cursor-pointer rounded accent-teal-500 focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:outline-none disabled:cursor-not-allowed"
                    />
                  </td>
                )}
                <th scope="row" className={cn(TD, "text-left font-normal")}>
                  <span className="block whitespace-nowrap text-foreground">
                    {tipo} <span className={cn(NUM, "font-semibold")}>{e.referencia}</span>
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Desde {e.origen}
                    {!e.reciente && (
                      <>
                        {" "}
                        · <span className={NUM}>{fmtFecha.format(new Date(e.creadoEn))}</span>
                      </>
                    )}
                  </span>
                </th>
                <td className={cn(TD, "max-w-64")}>
                  <span className="block font-medium text-violet-700 dark:text-violet-300">
                    {e.detalle ?? (e.tipo === "guia" ? "Sin tipo" : "Sin marca")}
                  </span>
                  {e.observaciones && (
                    <span className="block text-xs break-words text-muted-foreground">{e.observaciones}</span>
                  )}
                  {e.sinSeparar && (
                    <span className="mt-1 inline-block rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                      Falta separar insumos
                    </span>
                  )}
                </td>
                <td className={cn(TD, NUM, "text-right font-semibold text-blue-600 dark:text-blue-400")}>
                  {fmtEntero.format(e.producto)}
                </td>
                <td className={cn(TD, NUM, "text-right font-semibold text-foreground")}>{fmtEntero.format(e.insumos)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** "3 envíos · 12 bultos (10 producto, 2 insumos)". */
export function TotalEnvios({ envios }: { envios: readonly Envio[] }) {
  const t = totalesEnvios(envios);
  const n = (v: number) => <span className={cn(NUM, "font-semibold text-foreground")}>{fmtEntero.format(v)}</span>;
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {n(t.envios)} {t.envios === 1 ? "envío" : "envíos"} · {n(t.bultos)} {t.bultos === 1 ? "bulto" : "bultos"} (
      {n(t.producto)} producto, {n(t.insumos)} insumos)
    </p>
  );
}

/* ---------------- Formulario ---------------- */

interface PropsArmar {
  /** La que se modifica, como estaba al abrirla; null = hoja nueva. */
  hoja: Hoja | null;
  /** Se está guardando esta hoja. */
  guardando: boolean;
  /** Hay otra operación en curso. */
  ocupado: boolean;
  onEditar: () => void;
  onGuardar: (body: GuardarHojaBody, imprimir: boolean) => void;
  onCancelar: () => void;
}

/** Se monta con los primeros datos: después un refetch solo cambia los envíos, nunca lo que tildó el usuario. */
function Formulario({
  datos,
  hoja,
  guardando,
  ocupado,
  onEditar,
  onGuardar,
  onCancelar,
}: PropsArmar & { datos: DisponiblesResponse }) {
  const idMotivo = useId();
  const [campos, setCampos] = useState<DatosHoja>(() => datosIniciales(hoja, hoyArgentina()));
  const [seleccion, setSeleccion] = useState<Seleccion>(() => seleccionInicial(datos.envios, hoja !== null));
  const [intentado, setIntentado] = useState(false);

  const elegidos = elegidosDe(datos.envios, seleccion);
  const { principales, viejos } = separarPorAntiguedad(datos.envios);
  const resultado = armarBody(datos.local.codigo, campos, elegidos);
  const errores = intentado && !resultado.ok ? resultado.errores : {};
  const motivo = motivoNoImprime(elegidos);

  const cambiar = (cambio: Partial<DatosHoja>) => {
    setCampos((c) => ({ ...c, ...cambio }));
    onEditar();
  };
  const marcado = {
    seleccion,
    onMarcar: (envios: readonly Envio[], valor: boolean) => {
      setSeleccion((s) => marcarEnvios(s, envios, valor));
      onEditar();
    },
  };
  const guardar = (imprimir: boolean) => {
    setIntentado(true);
    if (resultado.ok && !(imprimir && motivo)) onGuardar(resultado.body, imprimir);
  };

  return (
    <>
      <fieldset disabled={ocupado} className="flex min-w-0 flex-col gap-4">
        <legend className="sr-only">Envíos y datos de la hoja</legend>
        {principales.length > 0 ? (
          <TablaEnvios envios={principales} etiqueta="Envíos disponibles" marcado={marcado} />
        ) : (
          <EstadoVacio
            mensaje={
              viejos.length > 0
                ? `No hay envíos de los últimos ${DIAS_RECIENTES} días.`
                : "Este local no tiene envíos disponibles."
            }
          />
        )}
        {viejos.length > 0 && (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-amber-800 dark:text-amber-300">
              De hace más de <span className={NUM}>{DIAS_RECIENTES}</span> días
            </h3>
            <TablaEnvios envios={viejos} etiqueta={`Envíos de hace más de ${DIAS_RECIENTES} días`} marcado={marcado} />
          </div>
        )}
        {errores.envios && (
          <p role="alert" className={TEXTO_ERROR}>
            {errores.envios}
          </p>
        )}

        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <CampoTexto
            etiqueta="Fecha"
            type="date"
            value={campos.fecha}
            onCambiar={(fecha) => cambiar({ fecha })}
            error={errores.fecha}
            claseCampo={NUM}
          />
          <CampoTexto
            etiqueta="Transporte (opcional)"
            value={campos.transporte}
            onCambiar={(transporte) => cambiar({ transporte })}
            maxLength={80}
            error={errores.transporte}
          />
          <CampoTexto
            etiqueta="Patente (opcional)"
            value={campos.patente}
            onCambiar={(patente) => cambiar({ patente })}
            maxLength={80}
            error={errores.patente}
            claseCampo={NUM}
          />
          <CampoTexto
            etiqueta="Chofer (opcional)"
            value={campos.chofer}
            onCambiar={(chofer) => cambiar({ chofer })}
            maxLength={80}
            error={errores.chofer}
          />
        </div>
      </fieldset>

      {motivo && (
        <Aviso tono="amber" id={idMotivo} role="status">
          {motivo}
        </Aviso>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
        <TotalEnvios envios={elegidos} />
        <div className="flex flex-wrap items-center gap-2">
          {hoja && (
            <button type="button" onClick={onCancelar} disabled={ocupado} className={cn(BOTON_SECUNDARIO, "h-10")}>
              <X aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              Cancelar
            </button>
          )}
          <button type="button" onClick={() => guardar(false)} disabled={ocupado} className={cn(BOTON_SECUNDARIO, "h-10")}>
            <Save aria-hidden className="h-4 w-4 text-teal-500" strokeWidth={1.75} />
            Guardar sin imprimir
          </button>
          <button
            type="button"
            onClick={() => guardar(true)}
            disabled={ocupado || motivo !== null}
            aria-busy={guardando}
            aria-describedby={motivo ? idMotivo : undefined}
            className={BOTON_TEAL}
          >
            {guardando ? (
              <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <Printer aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            )}
            {guardando ? "Guardando…" : hoja ? "Guardar e imprimir" : "Confirmar e imprimir"}
          </button>
        </div>
      </div>
    </>
  );
}

/* ---------------- Tarjeta ---------------- */

function CargandoEnvios() {
  return (
    <div aria-busy="true" aria-label="Cargando envíos" className="flex flex-col gap-3">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="h-11 animate-pulse rounded-lg bg-teal-500/10" />
      ))}
      <div className="h-10 w-56 animate-pulse self-end rounded-lg bg-teal-500/25" />
    </div>
  );
}

/** Montarlo con una `key` por local y hoja: el formulario arranca de cero con cada una. */
export function ArmarHoja({ local, ...props }: PropsArmar & { local: string }) {
  const { hoja } = props;
  const idTitulo = useId();
  const query = useDisponibles(local, hoja?.id ?? null);
  const { data } = query;

  return (
    <section
      aria-labelledby={idTitulo}
      className={cn(TARJETA, "min-w-0", hoja ? "border-t-violet-500" : "border-t-teal-500")}
    >
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-500/15 text-teal-600 dark:text-teal-400">
          <Truck aria-hidden className="h-4.5 w-4.5" strokeWidth={1.75} />
        </div>
        <div className="min-w-0">
          <h2 id={idTitulo} className="text-base font-semibold tracking-tight text-foreground">
            {hoja && (
              <>
                Modificar <CodigoHoja id={hoja.id} /> ·{" "}
              </>
            )}
            <NombreLocal local={data?.local ?? hoja?.local ?? { codigo: local, nombre: "" }} />
          </h2>
          {data && (
            <p className="mt-0.5 text-sm text-muted-foreground">
              <span className={ETIQUETA}>Grupos</span> {data.grupos.length > 0 ? data.grupos.join(", ") : "Sin grupo"}
            </p>
          )}
        </div>
      </div>

      {hoja?.estado === "impresa" && <Aviso tono="amber">Al guardar vas a tener que imprimirla de nuevo.</Aviso>}
      {query.isError && (
        <ErrorCarga
          error={query.error}
          onReintentar={() => void query.refetch()}
          reintentando={query.isFetching}
          titulo="No se pudieron cargar los envíos"
        />
      )}
      {query.isPending && <CargandoEnvios />}
      {data ? (
        <Formulario {...props} datos={data} />
      ) : (
        hoja && (
          <button type="button" onClick={props.onCancelar} className={cn(BOTON_SECUNDARIO, "self-end")}>
            <X aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            Cancelar
          </button>
        )
      )}
    </section>
  );
}
