"use client";

import { useId, useRef, useState } from "react";
import { ArrowLeftRight, Eraser, Loader2, Plus, Save, ScanBarcode, X } from "lucide-react";
import { Aviso, BOTON_SECUNDARIO, INPUT_CLASS } from "@/components/admin/primitivas";
import { BuscadorLocal } from "@/components/expedicion/BuscadorLocal";
import { BOTON_TEAL, ETIQUETA, NUM, TARJETA } from "@/components/expedicion/comunes";
import {
  bultosDe,
  FALTA_NUMERACION,
  numeracion,
  type ErroresForm,
  type FormInterlocal as EstadoForm,
  type Numeracion,
} from "@/lib/expedicion/formInterlocal";
import { cn } from "@/lib/utils";
import {
  ETIQUETA_MARCA,
  ETIQUETA_TIPO_ENVIO,
  MARCAS_INTERLOCAL,
  TIPOS_ENVIO,
  type Local,
  type MarcaInterlocal,
} from "@/schemas/expedicion/interlocales";

const CAMPO = cn(INPUT_CLASS, "focus-visible:border-teal-500 focus-visible:ring-teal-500/30");
export const TEXTO_ERROR = "text-xs font-medium text-rose-700 dark:text-rose-300";

type Cambiar = (cambio: Partial<EstadoForm>) => void;

/* ---------------- Campos ---------------- */

export function CampoTexto({
  etiqueta,
  onCambiar,
  error,
  className,
  claseCampo,
  ...input
}: {
  etiqueta: string;
  onCambiar: (v: string) => void;
  error?: string;
  claseCampo?: string;
} & Omit<React.ComponentProps<"input">, "onChange" | "id">) {
  const id = useId();
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={id} className={ETIQUETA}>
        {etiqueta}
      </label>
      <input
        {...input}
        id={id}
        autoComplete="off"
        onChange={(e) => onCambiar(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn(CAMPO, input.readOnly && "bg-muted/50 text-muted-foreground", claseCampo, error && "border-rose-500/60")}
      />
      {error && (
        <span id={`${id}-error`} className={TEXTO_ERROR}>
          {error}
        </span>
      )}
    </div>
  );
}

function SelectorTipo({ form, onCambiar }: { form: EstadoForm; onCambiar: Cambiar }) {
  const nombre = useId();
  return (
    <fieldset className="min-w-0">
      <legend className={cn(ETIQUETA, "mb-1.5")}>Qué se envía</legend>
      <div className="flex flex-wrap gap-2">
        {TIPOS_ENVIO.map((tipo) => (
          <label
            key={tipo}
            className={cn(
              "inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-semibold transition-colors duration-150 ease-out has-focus-visible:ring-2 has-focus-visible:ring-teal-500",
              form.tipo === tipo
                ? "border-teal-500 bg-teal-500/15 text-teal-700 dark:text-teal-300"
                : "border-border bg-background text-muted-foreground hover:border-teal-500/40"
            )}
          >
            <input
              type="radio"
              name={nombre}
              checked={form.tipo === tipo}
              onChange={() => onCambiar({ tipo })}
              className="h-4 w-4 accent-teal-500 focus-visible:outline-none"
            />
            {ETIQUETA_TIPO_ENVIO[tipo]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function SelectorMarca({ marca, onCambiar }: { marca: MarcaInterlocal | null; onCambiar: Cambiar }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className={ETIQUETA}>
        Marca (opcional)
      </label>
      <select
        id={id}
        value={marca ?? ""}
        onChange={(e) => onCambiar({ marca: MARCAS_INTERLOCAL.find((m) => m === e.target.value) ?? null })}
        className={CAMPO}
      >
        <option value="">Sin marca</option>
        {MARCAS_INTERLOCAL.map((m) => (
          <option key={m} value={m}>
            {ETIQUETA_MARCA[m]}
          </option>
        ))}
      </select>
    </div>
  );
}

function CamposNumero({
  form,
  num,
  errores,
  onCambiar,
}: {
  form: EstadoForm;
  num: Numeracion;
  errores: ErroresForm;
  onCambiar: Cambiar;
}) {
  const manual = num.modo === "manual";
  const proximo = num.modo === "nuevo" ? String(num.proximo ?? "") : "";
  const movimiento = manual ? form.movimiento : num.modo === "conserva" ? num.movimiento : proximo;
  const remito = manual ? form.remito : num.modo === "conserva" ? num.remito : proximo;
  const faltaNumeracion = num.modo === "nuevo" && num.proximo === null;
  return (
    <>
      <CampoTexto
        etiqueta="N° de movimiento"
        value={movimiento}
        onCambiar={(v) => onCambiar({ movimiento: v })}
        readOnly={!manual}
        maxLength={40}
        error={faltaNumeracion ? undefined : errores.movimiento}
        claseCampo={cn(NUM, "font-semibold")}
      />
      <CampoTexto
        etiqueta={manual ? "N° de remito (opcional)" : "N° de remito"}
        value={remito}
        onCambiar={(v) => onCambiar({ remito: v })}
        readOnly={!manual}
        maxLength={40}
        error={errores.remito}
        claseCampo={cn(NUM, "font-semibold")}
      />
      {faltaNumeracion ? (
        <Aviso tono="amber" role="status" className="sm:col-span-2 lg:col-span-4">
          {FALTA_NUMERACION}
        </Aviso>
      ) : (
        !manual && (
          <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-4">
            {num.modo === "conserva"
              ? "Sale de Casa Central: conserva su número automático."
              : "Sale de Casa Central: el número es automático y el mismo para movimiento y remito. Se confirma al guardar."}
          </p>
        )
      )}
    </>
  );
}

/* ---------------- Etiquetas ---------------- */

function SeccionEtiquetas({
  form,
  error,
  onAgregar,
  onCambiar,
}: {
  form: EstadoForm;
  /** Error al querer guardar. */
  error?: string;
  /** Devuelve el motivo si no se pudo agregar. */
  onAgregar: (crudo: string) => string | null;
  onCambiar: Cambiar;
}) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const [errorEscaneo, setErrorEscaneo] = useState<string | null>(null);
  const van = form.etiquetas.length;
  const bultos = bultosDe(form);
  const completo = van > 0 && van === bultos;
  const mensaje = errorEscaneo ?? error;

  // El lector tipea muy rápido: el campo no es controlado y se lee recién con Enter.
  const agregar = () => {
    const campo = ref.current;
    if (!campo) return;
    campo.focus();
    if (campo.value.trim() === "") return;
    const motivo = onAgregar(campo.value);
    setErrorEscaneo(motivo);
    // Con error queda seleccionado: el próximo escaneo lo reemplaza.
    if (motivo === null) campo.value = "";
    else campo.select();
  };

  const quitar = (codigo: string) => {
    onCambiar({ etiquetas: form.etiquetas.filter((e) => e !== codigo) });
    setErrorEscaneo(null);
    ref.current?.focus();
  };

  return (
    <div className="flex flex-col gap-3 border-t border-border/60 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className={ETIQUETA}>
          Etiqueta de cada bulto
        </label>
        <span
          role="status"
          className={cn(
            NUM,
            "rounded-md px-2 py-0.5 text-sm font-semibold",
            completo
              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
              : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
          )}
        >
          {van}/{Number.isNaN(bultos) ? "—" : bultos}
          <span className="sr-only"> etiquetas cargadas</span>
        </span>
      </div>
      <div className="flex max-w-xl gap-2">
        <div className="relative min-w-0 flex-1">
          <ScanBarcode
            aria-hidden
            strokeWidth={1.75}
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-teal-500"
          />
          <input
            ref={ref}
            id={id}
            type="text"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="done"
            placeholder="Escaneá la etiqueta…"
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              agregar();
            }}
            aria-invalid={mensaje ? true : undefined}
            aria-describedby={`${id}-error`}
            className={cn(CAMPO, NUM, "pl-9", mensaje && "border-rose-500/60")}
          />
        </div>
        <button type="button" onClick={agregar} className={cn(BOTON_SECUNDARIO, "h-10")}>
          <Plus aria-hidden className="h-4 w-4 text-teal-500" strokeWidth={1.75} />
          Agregar
        </button>
      </div>
      <p id={`${id}-error`} aria-live="assertive" className={cn(TEXTO_ERROR, !mensaje && "sr-only")}>
        {mensaje}
      </p>
      {van > 0 && (
        <ul aria-label="Etiquetas cargadas" className="flex flex-wrap gap-2">
          {form.etiquetas.map((codigo) => (
            <li
              key={codigo}
              className="inline-flex items-center gap-1 rounded-lg border border-teal-500/40 bg-teal-500/10 py-1 pr-1 pl-2.5 text-sm text-teal-700 dark:text-teal-300"
            >
              <span className={cn(NUM, "font-semibold")}>{codigo}</span>
              <button
                type="button"
                onClick={() => quitar(codigo)}
                aria-label={`Quitar ${codigo}`}
                className="rounded-md p-1 transition-colors duration-150 ease-out hover:bg-rose-500/15 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:hover:text-rose-400"
              >
                <X aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------- Tarjeta ---------------- */

export function FormInterlocal({
  ref,
  form,
  clave,
  locales,
  proximoNumero,
  errores,
  guardando,
  resultado,
  onCambiar,
  onAgregar,
  onLimpiar,
  onGuardar,
}: {
  ref: React.Ref<HTMLElement>;
  form: EstadoForm;
  /** Cambia cada vez que el formulario se vacía o se abre otro: descarta lo que quedó a medio tipear en los buscadores. */
  clave: number;
  locales: readonly Local[];
  proximoNumero: number | null;
  errores: ErroresForm;
  guardando: boolean;
  /** Aviso de cómo salió el último guardado. */
  resultado: React.ReactNode;
  onCambiar: Cambiar;
  onAgregar: (crudo: string) => string | null;
  onLimpiar: () => void;
  onGuardar: () => void;
}) {
  const idTitulo = useId();
  const num = numeracion(form, proximoNumero);
  const sinNumeracion = num.modo === "nuevo" && num.proximo === null;
  const hayErrores = Object.keys(errores).length > 0;

  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-labelledby={idTitulo}
      className={cn(TARJETA, "scroll-mt-20 focus:outline-none", form.edicion ? "border-t-violet-500" : "border-t-teal-500")}
    >
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-500/15 text-teal-600 dark:text-teal-400">
          <ArrowLeftRight aria-hidden className="h-4.5 w-4.5" strokeWidth={1.75} />
        </div>
        <h2 id={idTitulo} className="text-base font-semibold tracking-tight text-foreground">
          {form.edicion ? (
            <>
              Modificar movimiento <span className={NUM}>{form.edicion.movimiento}</span>
            </>
          ) : (
            "Nuevo interlocal"
          )}
        </h2>
      </div>

      <fieldset key={clave} disabled={guardando} className="flex min-w-0 flex-col gap-4">
        <legend className="sr-only">Datos del interlocal</legend>
        <SelectorTipo form={form} onCambiar={onCambiar} />
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <CampoTexto
            etiqueta="Fecha"
            type="date"
            value={form.fecha}
            onCambiar={(fecha) => onCambiar({ fecha })}
            error={errores.fecha}
            claseCampo={NUM}
          />
          <SelectorMarca marca={form.marca} onCambiar={onCambiar} />
          <BuscadorLocal
            etiqueta="Origen"
            locales={locales}
            local={form.origen}
            onElegir={(origen) => onCambiar({ origen })}
            error={errores.origen}
          />
          <BuscadorLocal
            etiqueta="Destino"
            locales={locales}
            local={form.destino}
            onElegir={(destino) => onCambiar({ destino })}
            error={errores.destino}
          />
          <CampoTexto
            etiqueta="Bultos"
            inputMode="numeric"
            maxLength={3}
            value={form.bultos}
            onCambiar={(bultos) => onCambiar({ bultos })}
            error={errores.bultos}
            claseCampo={cn(NUM, "font-semibold")}
          />
          <CamposNumero form={form} num={num} errores={errores} onCambiar={onCambiar} />
          <CampoTexto
            etiqueta="Observaciones"
            value={form.observaciones}
            onCambiar={(observaciones) => onCambiar({ observaciones })}
            maxLength={300}
            error={errores.observaciones}
            className="sm:col-span-2 lg:col-span-4"
          />
        </div>
        <SeccionEtiquetas form={form} error={errores.etiquetas} onAgregar={onAgregar} onCambiar={onCambiar} />
      </fieldset>

      {/* Siempre montado y visible para lectores: solo anuncian cambios dentro de una región que ya existía. */}
      <div aria-live="polite" className={cn(!resultado && "sr-only")}>
        {resultado}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-4">
        {hayErrores && <span className={cn(TEXTO_ERROR, "mr-auto")}>Revisá los datos marcados.</span>}
        <button type="button" onClick={onLimpiar} disabled={guardando} className={cn(BOTON_SECUNDARIO, "h-10")}>
          {form.edicion ? (
            <X aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          ) : (
            <Eraser aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          )}
          {form.edicion ? "Cancelar" : "Limpiar"}
        </button>
        <button
          type="button"
          onClick={onGuardar}
          disabled={guardando || sinNumeracion}
          aria-busy={guardando}
          className={BOTON_TEAL}
        >
          {guardando ? (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <Save aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          )}
          {guardando ? "Guardando…" : "Guardar interlocal"}
        </button>
      </div>
    </section>
  );
}
