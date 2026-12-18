"use client";

import { useId, useState } from "react";
import { ArrowRight, Loader2, Wrench } from "lucide-react";
import { Aviso, BOTON_SECUNDARIO, CheckboxTri, Dialogo } from "@/components/admin/primitivas";
import { BuscadorCliente, ETIQUETA } from "@/components/predespacho/BuscadorCliente";
import { codigoLocal, entero, NUM, PILL } from "@/components/predespacho/comunes";
import { useCorregir } from "@/hooks/queries/usePredespacho";
import { cn } from "@/lib/utils";
import {
  esCorregible,
  VALIDACION_INCLUIBLE,
  type ClienteWms,
  type ContenedorValidado,
  type ResultadoCorreccion,
} from "@/schemas/predespacho/predespacho";

/** Acción de atención (ámbar #F59E0B): escribe en el WMS. */
export const BOTON_ATENCION =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-amber-500 px-3.5 text-sm font-semibold text-amber-950 shadow-sm shadow-amber-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-50";

const CHIP_OK = "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
const CHIP_ERROR = "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300";
const TH = "px-3 py-2";

type ModoLocal = "destino" | "otro";

/* ---------------- Banner (arriba de la tabla de validación) ---------------- */

/**
 * Aviso ámbar con los contenedores corregibles. El botón solo aparece con permiso de predespachar
 * (`puedeEjecutar` de la vista); sin permiso se indica a quién pedírselo.
 */
export function BannerCorregibles({
  cantidad,
  puedeCorregir,
  deshabilitado,
  onCorregir,
}: {
  cantidad: number;
  puedeCorregir: boolean;
  deshabilitado: boolean;
  onCorregir: () => void;
}) {
  if (cantidad === 0) return null;
  const uno = cantidad === 1;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/40 border-l-4 border-l-amber-500 bg-amber-500/10 px-3 py-2.5 text-sm"
    >
      <Wrench aria-hidden className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" strokeWidth={1.75} />
      <p className="min-w-0 flex-1 font-medium text-amber-900 dark:text-amber-200">
        <span className={cn(NUM, "font-semibold")}>{entero(cantidad)}</span>{" "}
        {uno
          ? "contenedor no figura en Pre despacho porque no está cerrado, no tiene local o tiene otro tipo."
          : "contenedores no figuran en Pre despacho porque no están cerrados, no tienen local o tienen otro tipo."}{" "}
        {puedeCorregir
          ? uno
            ? "Se puede corregir desde acá."
            : "Se pueden corregir desde acá."
          : `Pedile a alguien con permiso de predespachar que ${uno ? "lo corrija" : "los corrija"}.`}
      </p>
      {puedeCorregir && (
        <button type="button" onClick={onCorregir} disabled={deshabilitado} className={BOTON_ATENCION}>
          <Wrench aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          Corregir <span className={NUM}>{entero(cantidad)}</span> {uno ? "contenedor" : "contenedores"}
        </button>
      )}
    </div>
  );
}

/* ---------------- Diálogo ---------------- */

/**
 * "Corregir contenedores": pasa a cerrado ("_A" → "_C") y asigna el local a los NO_ENCONTRADO corregibles
 * (POST corregir, ESCRIBE en el WMS) y devuelve la revalidación de todos (`onCorregido`).
 * No se puede cerrar mientras corre.
 */
export function CorregirContenedores({
  abierto,
  onCerrar,
  filas,
  destino,
  onCorregido,
}: {
  abierto: boolean;
  onCerrar: () => void;
  /** Todos los contenedores de la validación vigente (se revalidan juntos). */
  filas: readonly ContenedorValidado[];
  /** Cliente destino del plan en armado. */
  destino: ClienteWms;
  /** Revalidación de `filas` después de corregir: reemplaza la validación vigente. */
  onCorregido: (contenedores: ContenedorValidado[]) => void;
}) {
  const corregir = useCorregir();
  const cerrar = () => {
    if (corregir.isPending) return;
    corregir.reset();
    onCerrar();
  };

  return (
    <Dialogo
      abierto={abierto}
      onCerrar={cerrar}
      bloqueado={corregir.isPending}
      titulo="Corregir contenedores"
      descripcion="Se pasan a cerrado, con el tipo que pide el Pre despacho (CI / DP) y con local en el WMS. Después se vuelven a validar."
      acento="amber"
      ancho="3xl"
    >
      {corregir.data ? (
        <Resultados resultados={corregir.data.resultados} filas={filas} onListo={cerrar} />
      ) : (
        <Formulario
          filas={filas}
          destino={destino}
          corregir={corregir}
          onCancelar={cerrar}
          onCorregido={onCorregido}
        />
      )}
    </Dialogo>
  );
}

/** Se monta al abrir el diálogo: la selección arranca con todos tildados. */
function Formulario({
  filas,
  destino,
  corregir,
  onCancelar,
  onCorregido,
}: {
  filas: readonly ContenedorValidado[];
  destino: ClienteWms;
  corregir: ReturnType<typeof useCorregir>;
  onCancelar: () => void;
  onCorregido: (contenedores: ContenedorValidado[]) => void;
}) {
  const [candidatos] = useState(() => filas.filter(esCorregible));
  const [tildados, setTildados] = useState<ReadonlySet<string>>(() => new Set(candidatos.map((c) => c.contenedor)));
  const [modo, setModo] = useState<ModoLocal>("destino");
  const [otro, setOtro] = useState<ClienteWms | null>(null);
  const idRadio = useId();
  const idLocal = useId();

  const corriendo = corregir.isPending;
  const elegidos = candidatos.filter((c) => tildados.has(c.contenedor));
  const necesitaLocal = elegidos.some((c) => c.correccion?.asignarLocal === true);
  const local = necesitaLocal && modo === "otro" ? otro : destino;
  const puedeCorregir = !corriendo && elegidos.length > 0 && local !== null;

  const estadoTodos = tildados.size === 0 ? "ninguno" : tildados.size === candidatos.length ? "todos" : "algunos";

  const alternar = (contenedor: string) =>
    setTildados((prev) => {
      const s = new Set(prev);
      if (s.has(contenedor)) s.delete(contenedor);
      else s.add(contenedor);
      return s;
    });

  const onCorregir = () => {
    if (!puedeCorregir || local === null) return;
    corregir.mutate(
      {
        contenedores: elegidos.map((c) => c.contenedor),
        destinoId: destino.clienteId,
        clienteId: local.clienteId,
        todos: filas.map((c) => c.contenedor),
        confirmacion: "CORREGIR",
      },
      { onSuccess: (r) => onCorregido(r.contenedores) }
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {necesitaLocal && (
        <fieldset className="flex flex-col gap-2" disabled={corriendo}>
          <legend className={cn(ETIQUETA, "mb-1")}>Local a asignar</legend>
          <label className="flex cursor-pointer items-start gap-2 text-sm text-foreground">
            <input
              type="radio"
              name={idRadio}
              checked={modo === "destino"}
              onChange={() => setModo("destino")}
              className="mt-0.5 h-4 w-4 accent-amber-500"
            />
            <span>
              El local destino del plan:{" "}
              <span className={cn(NUM, "font-semibold text-teal-700 dark:text-teal-300")}>{destino.codigo}</span> -{" "}
              {destino.nombre}
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-2 text-sm text-foreground">
            <input
              type="radio"
              name={idRadio}
              checked={modo === "otro"}
              onChange={() => setModo("otro")}
              aria-controls={idLocal}
              className="mt-0.5 h-4 w-4 accent-amber-500"
            />
            Otro local
          </label>
          {modo === "otro" && (
            <div id={idLocal} className="flex flex-col gap-1 pl-6">
              <BuscadorCliente cliente={otro} onElegir={setOtro} deshabilitado={corriendo} etiqueta="Otro local" />
              <p className="text-xs text-muted-foreground">Al predespachar, el plan los mueve igual al destino.</p>
            </div>
          )}
        </fieldset>
      )}

      <div className="max-h-72 overflow-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <caption className="sr-only">Contenedores a corregir en el WMS</caption>
          <thead className="sticky top-0 bg-muted text-left text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            <tr>
              <th scope="col" className={cn(TH, "w-10")}>
                <CheckboxTri
                  estado={estadoTodos}
                  onCambiar={(v) => setTildados(v ? new Set(candidatos.map((c) => c.contenedor)) : new Set())}
                  etiqueta="Tildar todos"
                  disabled={corriendo}
                  className="accent-amber-500"
                />
              </th>
              <th scope="col" className={TH}>
                Contenedor
              </th>
              <th scope="col" className={TH}>
                Estado
              </th>
              <th scope="col" className={TH}>
                Tipo
              </th>
              <th scope="col" className={TH}>
                Local
              </th>
            </tr>
          </thead>
          <tbody>
            {candidatos.map((c) => {
              const tildado = tildados.has(c.contenedor);
              const estadoNuevo = c.correccion?.estadoNuevo ?? null;
              const asignar = c.correccion?.asignarLocal === true;
              return (
                <tr
                  key={c.contenedor}
                  className={cn(
                    "border-t border-border/60 transition-opacity duration-150 ease-out",
                    !tildado && "opacity-50"
                  )}
                >
                  <td className={TH}>
                    <input
                      type="checkbox"
                      checked={tildado}
                      onChange={() => alternar(c.contenedor)}
                      disabled={corriendo}
                      aria-label={`Corregir ${c.contenedor}`}
                      className="h-4 w-4 cursor-pointer rounded accent-amber-500 disabled:cursor-not-allowed"
                    />
                  </td>
                  <td className={cn(NUM, TH, "font-semibold text-foreground")}>{c.contenedor}</td>
                  <td className={cn(NUM, TH, "text-xs")}>
                    {estadoNuevo !== null ? (
                      <Cambio antes={c.estadoWms ?? "—"} despues={estadoNuevo} />
                    ) : (
                      <Queda valor={c.estadoWms ?? "—"} />
                    )}
                  </td>
                  <td className={cn(NUM, TH, "text-xs")}>
                    {c.correccion?.tipoNuevo ? <Cambio antes={c.correccion.tipoActual ?? "—"} despues={c.correccion.tipoNuevo} /> : <Queda />}
                  </td>
                  <td className={cn(NUM, TH, "text-xs")}>
                    {asignar ? <Cambio antes="—" despues={local?.codigo ?? "?"} /> : <Queda />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {corregir.error && (
        <Aviso tono="rose" role="alert" onCerrar={() => corregir.reset()}>
          {corregir.error.message}
        </Aviso>
      )}

      <p className="text-xs text-muted-foreground">Los que tienen remito o están en otro plan no se tocan.</p>

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCancelar} disabled={corriendo} className={BOTON_SECUNDARIO}>
          Cancelar
        </button>
        <button
          type="button"
          onClick={onCorregir}
          disabled={!puedeCorregir}
          aria-busy={corriendo}
          title={necesitaLocal && modo === "otro" && otro === null ? "Elegí el otro local" : undefined}
          className={BOTON_ATENCION}
        >
          {corriendo ? (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <Wrench aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          )}
          {corriendo ? "Corrigiendo en el WMS…" : "Corregir y revalidar"}
          {!corriendo && elegidos.length > 0 && (
            <span className={cn(PILL, NUM, "border-amber-950/20 bg-amber-950/10 text-amber-950")}>
              {entero(elegidos.length)}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}

/* ---------------- Resultado ---------------- */

function Resultados({
  resultados,
  filas,
  onListo,
}: {
  resultados: readonly ResultadoCorreccion[];
  /** Validación ya reemplazada por la revalidación del servidor. */
  filas: readonly ContenedorValidado[];
  onListo: () => void;
}) {
  const ok = resultados.filter((r) => r.ok).length;
  const conError = resultados.length - ok;
  const incluidos = filas.filter((c) => VALIDACION_INCLUIBLE[c.validacion]).length;

  return (
    <div className="flex flex-col gap-4">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" role="status">
        <span className="font-medium text-emerald-700 dark:text-emerald-300">
          <span className={cn(NUM, "font-semibold")}>{entero(ok)}</span> {ok === 1 ? "corregido" : "corregidos"}
        </span>
        <span aria-hidden className="text-muted-foreground">
          ·
        </span>
        <span className={cn("font-medium", conError > 0 ? "text-rose-700 dark:text-rose-300" : "text-muted-foreground")}>
          <span className={cn(NUM, "font-semibold")}>{entero(conError)}</span> con error
        </span>
        <span aria-hidden className="text-muted-foreground">
          ·
        </span>
        <span className="font-medium text-blue-700 dark:text-blue-300">
          Revalidado: <span className={cn(NUM, "font-semibold")}>{entero(incluidos)}</span>{" "}
          {incluidos === 1 ? "se incluye" : "se incluyen"} en el plan
        </span>
      </p>

      <div className="max-h-72 overflow-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <caption className="sr-only">Resultado de la corrección por contenedor</caption>
          <thead className="sticky top-0 bg-muted text-left text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            <tr>
              <th scope="col" className={TH}>
                Contenedor
              </th>
              <th scope="col" className={TH}>
                Resultado
              </th>
              <th scope="col" className={TH}>
                Estado
              </th>
              <th scope="col" className={TH}>
                Tipo
              </th>
              <th scope="col" className={TH}>
                Local
              </th>
            </tr>
          </thead>
          <tbody>
            {resultados.map((r) => (
              <tr key={r.contenedor} className={cn("border-t border-border/60 align-top", !r.ok && "bg-rose-500/5")}>
                <td className={cn(NUM, TH, "font-semibold text-foreground")}>{r.contenedor}</td>
                <td className={TH}>
                  <span className={cn(PILL, r.ok ? CHIP_OK : CHIP_ERROR)}>{r.ok ? "Corregido" : "Error"}</span>
                  {r.mensaje && (
                    <p
                      className={cn(
                        "mt-1 text-xs",
                        r.ok ? "text-muted-foreground" : "text-rose-700 dark:text-rose-300"
                      )}
                    >
                      {r.mensaje}
                    </p>
                  )}
                </td>
                <td className={cn(NUM, TH, "text-xs")}>
                  <AntesDespues antes={r.estadoAntes} despues={r.estadoDespues} />
                </td>
                <td className={cn(NUM, TH, "text-xs")}>
                  <AntesDespues antes={r.tipoAntes} despues={r.tipoDespues} />
                </td>
                <td className={cn(NUM, TH, "text-xs")}>
                  <AntesDespues
                    antes={r.localAntes}
                    despues={r.localDespues}
                    corto={codigoLocal}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex justify-end">
        <button type="button" onClick={onListo} className={BOTON_SECUNDARIO} autoFocus>
          Listo
        </button>
      </div>
    </div>
  );
}

/* ---------------- Celdas ---------------- */

function Cambio({ antes, despues }: { antes: string; despues: string }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className="text-amber-700 dark:text-amber-300">{antes}</span>
      <ArrowRight aria-label="pasa a" className="h-3.5 w-3.5 shrink-0 text-muted-foreground" strokeWidth={1.75} />
      <span className="font-semibold text-emerald-700 dark:text-emerald-300">{despues}</span>
    </span>
  );
}

function Queda({ valor }: { valor?: string }) {
  if (valor === undefined) return <span className="text-muted-foreground">queda</span>;
  return (
    <span className="text-muted-foreground">
      <span className="text-foreground">{valor}</span> (queda)
    </span>
  );
}

/** Antes → después de un resultado; iguales = "(queda)"; null = "—". `corto` acorta para mostrar (title = completo). */
function AntesDespues({
  antes,
  despues,
  corto = (s) => s,
}: {
  antes: string | null;
  despues: string | null;
  corto?: (s: string) => string;
}) {
  const a = antes === null ? "—" : corto(antes);
  const d = despues === null ? "—" : corto(despues);
  return (
    <span title={[antes ?? "—", despues ?? "—"].join(" → ")}>
      {antes === despues ? <Queda valor={d} /> : <Cambio antes={a} despues={d} />}
    </span>
  );
}
