"use client";

import { useId, useRef, useState } from "react";
import {
  CalendarRange,
  Check,
  ChevronDown,
  Layers,
  Pencil,
  Plus,
  Save,
  Sun,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  Aviso,
  BOTON_PELIGRO,
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  INPUT_CLASS,
} from "@/components/admin/primitivas";
import { FeriadosEditor } from "@/components/avance/FeriadosEditor";
import { CargaDatosCISkeleton } from "@/components/carga-inicial/CargaInicialSkeletons";
import { entero, fechaCorta, fmtNumeroPlan, NUM } from "@/components/carga-inicial/comunes";
import { ErrorCarga } from "@/components/noecom/Estados";
import {
  useAgregarArticulos,
  useArticulosMaster,
  useBorrarColeccion,
  useGuardarPlanCI,
  useGuardarTemporadaCI,
  usePlanCI,
} from "@/hooks/queries/useCargaInicial";
import { fmtFechaHora } from "@/lib/format";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { cn } from "@/lib/utils";
import {
  AgregarArticulosBodySchema,
  GuardarPlanBodySchema,
  TEMPORADAS_PLAN,
  type ArticulosMasterResponse,
  type ColeccionArticulos,
  type PlanCI,
  type PlanCIResponse,
  type TemporadaPlan,
} from "@/schemas/carga-inicial/carga-inicial";

const ETIQUETA_TEMPORADA: Record<TemporadaPlan, string> = {
  VERANO: "Verano",
  INVIERNO: "Invierno",
};

/* ---------------- Bloque (tarjeta) ---------------- */

/** Tarjeta de Carga Datos (también la usa Status Remanentes). */
export function Bloque({
  titulo,
  descripcion,
  icono: Icono,
  acento,
  acciones,
  children,
  id,
}: {
  titulo: string;
  descripcion?: React.ReactNode;
  icono: LucideIcon;
  acento: "blue" | "violet" | "amber";
  acciones?: React.ReactNode;
  children: React.ReactNode;
  id?: string;
}) {
  const estilos = {
    blue: { borde: "border-t-blue-500", icono: "bg-blue-500/10 text-blue-600 dark:text-blue-400" },
    violet: {
      borde: "border-t-violet-500",
      icono: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    },
    amber: {
      borde: "border-t-amber-500",
      icono: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    },
  }[acento];
  return (
    <section
      id={id}
      className={cn("rounded-xl border border-border/70 border-t-2 bg-card p-5 shadow-xs", estilos.borde)}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className={cn("rounded-lg p-2", estilos.icono)}>
            <Icono aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-foreground">{titulo}</h2>
            {descripcion && <p className="mt-0.5 text-sm text-muted-foreground">{descripcion}</p>}
          </div>
        </div>
        {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function Campo({
  etiqueta,
  error,
  children,
  htmlFor,
  ayuda,
}: {
  etiqueta: string;
  error?: string;
  children: React.ReactNode;
  htmlFor: string;
  ayuda?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={htmlFor}
        className="text-xs font-semibold tracking-wide text-muted-foreground uppercase"
      >
        {etiqueta}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="text-xs font-medium text-rose-600 dark:text-rose-400">
          {error}
        </p>
      ) : (
        ayuda
      )}
    </div>
  );
}

/* ---------------- Componente ---------------- */

/** Status Carga Inicial · Carga Datos: plan, temporada de seguimiento y artículos master. */
export function CargaDatosCI() {
  const plan = usePlanCI();
  const articulos = useArticulosMaster();

  if (plan.isPending || articulos.isPending) return <CargaDatosCISkeleton />;

  return (
    <div className="flex flex-col gap-6">
      {plan.data ? (
        <>
          <PlanEditor datos={plan.data} />
          <TemporadaEditor datos={plan.data} />
        </>
      ) : (
        <ErrorCarga
          error={plan.error ?? new Error("No se recibieron datos.")}
          onReintentar={() => void plan.refetch()}
          reintentando={plan.isFetching}
          titulo="No se pudo cargar el plan"
        />
      )}
      {articulos.data ? (
        <ArticulosMaster datos={articulos.data} />
      ) : (
        <ErrorCarga
          error={articulos.error ?? new Error("No se recibieron datos.")}
          onReintentar={() => void articulos.refetch()}
          reintentando={articulos.isFetching}
          titulo="No se pudieron cargar los artículos master"
        />
      )}
      <FeriadosEditor />
    </div>
  );
}

/* ---------------- Plan ---------------- */

type CampoPlan = keyof PlanCI;
type FormPlan = Record<CampoPlan, string>;
type ErroresPlan = Partial<Record<CampoPlan, string>>;

const FORM_VACIO: FormPlan = { fechaInicio: "", fechaFin: "", totalAProcesar: "", procesoInicial: "" };

const MENSAJE_CAMPO_PLAN: Record<CampoPlan, string> = {
  fechaInicio: "Elegí una fecha de inicio válida.",
  fechaFin: "Elegí una fecha de fin válida.",
  totalAProcesar: "Ingresá un número mayor o igual a 0.",
  procesoInicial: "Ingresá un número mayor o igual a 0.",
};

function esCampoPlan(v: PropertyKey | undefined): v is CampoPlan {
  return v === "fechaInicio" || v === "fechaFin" || v === "totalAProcesar" || v === "procesoInicial";
}

/**
 * Formato es-AR: "80.612" → 80612 (punto = miles), "1.500,5" → 1500.5 (coma = decimal).
 * Vacío o inválido → NaN (lo rechaza Zod). Evita el error del Panel, que guardó 80,612.
 */
function parsearNumero(s: string): number {
  const t = s.trim().replace(/\s/g, "");
  if (t === "") return Number.NaN;
  if (!/^\d{1,3}(\.\d{3})*(,\d+)?$|^\d+(,\d+)?$/.test(t)) return Number.NaN;
  return Number(t.replace(/\./g, "").replace(",", "."));
}

/** Número guardado → texto editable en formato es-AR sin miles ("1500,5"). */
const aTextoEditable = (n: number): string => String(n).replace(".", ",");

function formDesdePlan(plan: PlanCI | null): FormPlan {
  if (!plan) return FORM_VACIO;
  return {
    fechaInicio: plan.fechaInicio,
    fechaFin: plan.fechaFin,
    totalAProcesar: aTextoEditable(plan.totalAProcesar),
    procesoInicial: aTextoEditable(plan.procesoInicial),
  };
}

function validarPlan(form: FormPlan): { ok: true; plan: PlanCI } | { ok: false; errores: ErroresPlan } {
  const r = GuardarPlanBodySchema.safeParse({
    fechaInicio: form.fechaInicio,
    fechaFin: form.fechaFin,
    totalAProcesar: parsearNumero(form.totalAProcesar),
    procesoInicial: parsearNumero(form.procesoInicial),
  });
  if (r.success) return { ok: true, plan: r.data };
  const errores: ErroresPlan = {};
  for (const issue of r.error.issues) {
    const campo = issue.path[0];
    if (!esCampoPlan(campo) || errores[campo]) continue;
    errores[campo] = issue.code === "custom" ? issue.message : MENSAJE_CAMPO_PLAN[campo];
  }
  return { ok: false, errores };
}

function PlanEditor({ datos }: { datos: PlanCIResponse }) {
  const guardar = useGuardarPlanCI();
  const [editando, setEditando] = useState(datos.plan === null);
  const [form, setForm] = useState<FormPlan>(() => formDesdePlan(datos.plan));
  const [errores, setErrores] = useState<ErroresPlan>({});
  const [ok, setOk] = useState(false);
  const idBase = useId();

  const puedeEditar = datos.puedeEditar;
  const plan = datos.plan;

  const abrirEdicion = () => {
    setForm(formDesdePlan(plan));
    setErrores({});
    setOk(false);
    guardar.reset();
    setEditando(true);
  };

  const cambiar = (campo: CampoPlan, valor: string) => {
    setForm((f) => ({ ...f, [campo]: valor }));
    if (errores[campo]) setErrores((e) => ({ ...e, [campo]: undefined }));
  };

  const confirmar = (e: React.FormEvent) => {
    e.preventDefault();
    const v = validarPlan(form);
    if (!v.ok) {
      setErrores(v.errores);
      return;
    }
    setErrores({});
    guardar.mutate(v.plan, {
      onSuccess: () => {
        setEditando(false);
        setOk(true);
      },
    });
  };

  const total = parsearNumero(form.totalAProcesar);
  const avisoDecimales = Number.isFinite(total) && !Number.isInteger(total);

  const enEdicion = editando && puedeEditar;

  return (
    <Bloque
      titulo="Plan de Carga Inicial"
      icono={CalendarRange}
      acento="blue"
      descripcion={
        datos.actualizadoEn ? (
          <>
            Última modificación:{" "}
            <span className={cn(NUM, "font-semibold text-foreground")}>
              {fmtFechaHora.format(new Date(datos.actualizadoEn))}
            </span>
          </>
        ) : (
          "Fechas y volumen del plan (lo usa Avance Plan)."
        )
      }
      acciones={
        plan && puedeEditar && !editando ? (
          <button type="button" onClick={abrirEdicion} className={BOTON_SECUNDARIO}>
            <Pencil aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            Modificar
          </button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-4">
        {ok && !editando && (
          <Aviso tono="emerald" role="status" onCerrar={() => setOk(false)}>
            Plan guardado.
          </Aviso>
        )}

        {enEdicion ? (
          <form onSubmit={confirmar} noValidate className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Campo etiqueta="Fecha inicio" htmlFor={`${idBase}-ini`} error={errores.fechaInicio}>
                <input
                  id={`${idBase}-ini`}
                  type="date"
                  value={form.fechaInicio}
                  onChange={(e) => cambiar("fechaInicio", e.target.value)}
                  aria-invalid={errores.fechaInicio ? true : undefined}
                  className={cn(INPUT_CLASS, NUM, errores.fechaInicio && "border-rose-500")}
                />
              </Campo>
              <Campo etiqueta="Fecha fin" htmlFor={`${idBase}-fin`} error={errores.fechaFin}>
                <input
                  id={`${idBase}-fin`}
                  type="date"
                  value={form.fechaFin}
                  onChange={(e) => cambiar("fechaFin", e.target.value)}
                  aria-invalid={errores.fechaFin ? true : undefined}
                  className={cn(INPUT_CLASS, NUM, errores.fechaFin && "border-rose-500")}
                />
              </Campo>
              <Campo
                etiqueta="Total a procesar"
                htmlFor={`${idBase}-total`}
                error={errores.totalAProcesar}
                ayuda={
                  avisoDecimales ? (
                    <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                      El total tiene decimales: ¿es correcto? Los miles se escriben con punto (80.612) y los decimales con coma.
                    </p>
                  ) : undefined
                }
              >
                <input
                  id={`${idBase}-total`}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Ej.: 250000"
                  value={form.totalAProcesar}
                  onChange={(e) => cambiar("totalAProcesar", e.target.value)}
                  aria-invalid={errores.totalAProcesar ? true : undefined}
                  className={cn(
                    INPUT_CLASS,
                    NUM,
                    errores.totalAProcesar ? "border-rose-500" : avisoDecimales && "border-amber-500"
                  )}
                />
              </Campo>
              <Campo etiqueta="Proceso inicial" htmlFor={`${idBase}-proc`} error={errores.procesoInicial}>
                <input
                  id={`${idBase}-proc`}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Ej.: 12000"
                  value={form.procesoInicial}
                  onChange={(e) => cambiar("procesoInicial", e.target.value)}
                  aria-invalid={errores.procesoInicial ? true : undefined}
                  className={cn(INPUT_CLASS, NUM, errores.procesoInicial && "border-rose-500")}
                />
              </Campo>
            </div>

            {guardar.error && (
              <Aviso tono="rose" role="alert" onCerrar={() => guardar.reset()}>
                {guardar.error.message}
              </Aviso>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={guardar.isPending}
                aria-busy={guardar.isPending}
                className={BOTON_PRIMARIO}
              >
                <Check aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                {guardar.isPending ? "Guardando…" : "Confirmar datos"}
              </button>
              {plan && (
                <button
                  type="button"
                  onClick={() => {
                    setEditando(false);
                    setErrores({});
                    guardar.reset();
                  }}
                  disabled={guardar.isPending}
                  className={BOTON_SECUNDARIO}
                >
                  <X aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                  Cancelar
                </button>
              )}
            </div>
          </form>
        ) : plan ? (
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <DatoPlan etiqueta="Fecha inicio" valor={fechaCorta(plan.fechaInicio)} clase="text-foreground" />
            <DatoPlan etiqueta="Fecha fin" valor={fechaCorta(plan.fechaFin)} clase="text-foreground" />
            <DatoPlan
              etiqueta="Total a procesar"
              valor={fmtNumeroPlan.format(plan.totalAProcesar)}
              clase="text-blue-600 dark:text-blue-400"
            />
            <DatoPlan
              etiqueta="Proceso inicial"
              valor={fmtNumeroPlan.format(plan.procesoInicial)}
              clase="text-violet-600 dark:text-violet-400"
            />
          </dl>
        ) : (
          <Aviso tono="amber" role="status">
            Todavía no se cargó el plan
            {puedeEditar ? "." : ". Pedile a quien tenga permiso de Carga de datos que lo complete."}
          </Aviso>
        )}
      </div>
    </Bloque>
  );
}

export function DatoPlan({ etiqueta, valor, clase }: { etiqueta: string; valor: string; clase: string }) {
  return (
    <div className="rounded-lg border border-border/70 bg-muted/20 px-4 py-3">
      <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{etiqueta}</dt>
      <dd className={cn(NUM, "mt-1 text-xl font-bold", clase)}>{valor}</dd>
    </div>
  );
}

/* ---------------- Temporada de seguimiento ---------------- */

function TemporadaEditor({ datos }: { datos: PlanCIResponse }) {
  const guardar = useGuardarTemporadaCI();
  const [seleccion, setSeleccion] = useState<TemporadaPlan>(datos.temporada);
  const [ok, setOk] = useState(false);
  const id = useId();

  const sinPlan = datos.plan === null;
  const sinCambios = seleccion === datos.temporada;

  return (
    <Bloque
      titulo="Temporada de seguimiento"
      icono={Sun}
      acento="violet"
      descripcion="Qué temporada sigue Avance Plan."
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={id} className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Temporada
            </label>
            <select
              id={id}
              value={seleccion}
              disabled={!datos.puedeEditar || guardar.isPending}
              onChange={(e) => {
                const v = TEMPORADAS_PLAN.find((t) => t === e.target.value);
                if (v) {
                  setSeleccion(v);
                  setOk(false);
                }
              }}
              className={cn(INPUT_CLASS, "w-48")}
            >
              {TEMPORADAS_PLAN.map((t) => (
                <option key={t} value={t}>
                  {ETIQUETA_TEMPORADA[t]}
                </option>
              ))}
            </select>
          </div>
          {datos.puedeEditar && (
            <button
              type="button"
              onClick={() =>
                guardar.mutate(seleccion, {
                  onSuccess: () => setOk(true),
                })
              }
              disabled={sinPlan || sinCambios || guardar.isPending}
              aria-busy={guardar.isPending}
              title={sinPlan ? "Primero cargá el plan." : sinCambios ? "No hay cambios para guardar." : undefined}
              className={BOTON_PRIMARIO}
            >
              <Save aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              {guardar.isPending ? "Guardando…" : "Guardar temporada"}
            </button>
          )}
        </div>
        {sinPlan && datos.puedeEditar && (
          <p className="text-xs text-muted-foreground">Primero cargá el plan para elegir la temporada.</p>
        )}
        {guardar.error && (
          <Aviso tono="rose" role="alert" onCerrar={() => guardar.reset()}>
            {guardar.error.message}
          </Aviso>
        )}
        {ok && (
          <Aviso tono="emerald" role="status" onCerrar={() => setOk(false)}>
            Temporada de seguimiento: {ETIQUETA_TEMPORADA[datos.temporada]}.
          </Aviso>
        )}
      </div>
    </Bloque>
  );
}

/* ---------------- Artículos master ---------------- */

function mensajeArticulos(path: PropertyKey | undefined, code: string, mensaje: string): string {
  if (path === "fecha") return "Elegí una fecha válida.";
  if (path === "observacion" && code === "too_big") {
    return "El nombre de la colección no puede superar 200 caracteres.";
  }
  if (path === "articulos" && code === "too_big") return "Máximo 5.000 artículos por carga.";
  return mensaje;
}

function ArticulosMaster({ datos }: { datos: ArticulosMasterResponse }) {
  const agregar = useAgregarArticulos();
  const borrar = useBorrarColeccion();
  const idBase = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const textoRef = useRef<HTMLTextAreaElement>(null);

  const [texto, setTexto] = useState("");
  const [observacion, setObservacion] = useState("");
  const [fecha, setFecha] = useState(() => hoyArgentina());
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ agregados: number; enviados: number } | null>(null);
  const [abiertas, setAbiertas] = useState<ReadonlySet<string>>(new Set());
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [borrada, setBorrada] = useState<string | null>(null);

  const puedeEditar = datos.puedeEditar;
  const lineas = texto
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s !== "");

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    setResultado(null);
    const r = AgregarArticulosBodySchema.safeParse({ observacion, fecha, articulos: lineas });
    if (!r.success) {
      const issue = r.error.issues[0];
      setError(issue ? mensajeArticulos(issue.path[0], issue.code, issue.message) : "Datos inválidos.");
      return;
    }
    setError(null);
    const enviados = r.data.articulos.length;
    agregar.mutate(r.data, {
      onSuccess: (res) => {
        setResultado({ agregados: res.agregados, enviados });
        setTexto("");
      },
    });
  };

  const precargar = (c: ColeccionArticulos) => {
    setObservacion(c.observacion);
    setFecha(c.fecha);
    setError(null);
    setResultado(null);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    textoRef.current?.focus({ preventScroll: true });
  };

  const alternar = (obs: string) => {
    setAbiertas((prev) => {
      const s = new Set(prev);
      if (s.has(obs)) s.delete(obs);
      else s.add(obs);
      return s;
    });
  };

  const borrarColeccion = (obs: string) => {
    setBorrada(null);
    borrar.mutate(obs, {
      onSuccess: () => {
        setBorrada(obs);
        setConfirmando(null);
      },
    });
  };

  return (
    <Bloque
      titulo="Artículos master por colección"
      icono={Layers}
      acento="amber"
      descripcion="Los artículos de cada colección definen qué líneas se ven en Colecciones."
    >
      <div className="flex flex-col gap-6">
        {puedeEditar && (
          <form ref={formRef} onSubmit={enviar} noValidate className="flex scroll-mt-4 flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <Campo
                  etiqueta="Artículos (uno por línea)"
                  htmlFor={`${idBase}-arts`}
                  ayuda={
                    <p className="text-xs text-muted-foreground">
                      <span className={cn(NUM, "font-semibold text-amber-600 dark:text-amber-400")}>
                        {entero(lineas.length)}
                      </span>{" "}
                      {lineas.length === 1 ? "artículo" : "artículos"} para agregar.
                    </p>
                  }
                >
                  <textarea
                    ref={textoRef}
                    id={`${idBase}-arts`}
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                    rows={8}
                    spellCheck={false}
                    placeholder={"Pegá los artículos master, uno por línea"}
                    className={cn(
                      INPUT_CLASS,
                      NUM,
                      "h-auto min-h-40 resize-y py-2 uppercase placeholder:normal-case"
                    )}
                  />
                </Campo>
              </div>
              <div className="flex flex-col gap-4">
                <Campo etiqueta="Observación (colección)" htmlFor={`${idBase}-obs`}>
                  <input
                    id={`${idBase}-obs`}
                    type="text"
                    value={observacion}
                    onChange={(e) => setObservacion(e.target.value)}
                    maxLength={200}
                    placeholder="Ej.: CÁPSULA NAVIDAD"
                    className={INPUT_CLASS}
                  />
                </Campo>
                <Campo etiqueta="Fecha" htmlFor={`${idBase}-fecha`}>
                  <input
                    id={`${idBase}-fecha`}
                    type="date"
                    value={fecha}
                    onChange={(e) => setFecha(e.target.value)}
                    className={cn(INPUT_CLASS, NUM)}
                  />
                </Campo>
                <button
                  type="submit"
                  disabled={agregar.isPending}
                  aria-busy={agregar.isPending}
                  className={cn(BOTON_PRIMARIO, "self-start")}
                >
                  <Plus aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                  {agregar.isPending ? "Agregando…" : "Agregar artículos"}
                </button>
              </div>
            </div>

            {error && (
              <Aviso tono="rose" role="alert" onCerrar={() => setError(null)}>
                {error}
              </Aviso>
            )}
            {agregar.error && (
              <Aviso tono="rose" role="alert" onCerrar={() => agregar.reset()}>
                {agregar.error.message}
              </Aviso>
            )}
            {resultado && (
              <Aviso tono="emerald" role="status" onCerrar={() => setResultado(null)}>
                Se agregaron <span className={NUM}>{entero(resultado.agregados)}</span>{" "}
                {resultado.agregados === 1 ? "artículo" : "artículos"}
                {resultado.agregados < resultado.enviados && (
                  <>
                    {" "}
                    (de <span className={NUM}>{entero(resultado.enviados)}</span>; el resto ya estaba en
                    la colección)
                  </>
                )}
                .
              </Aviso>
            )}
          </form>
        )}

        <div className="flex flex-col gap-3">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Colecciones registradas (<span className={NUM}>{entero(datos.colecciones.length)}</span>)
          </h3>

          {borrar.error && (
            <Aviso tono="rose" role="alert" onCerrar={() => borrar.reset()}>
              {borrar.error.message}
            </Aviso>
          )}
          {borrada && (
            <Aviso tono="emerald" role="status" onCerrar={() => setBorrada(null)}>
              Se borró la colección <span className="font-semibold">{borrada}</span>.
            </Aviso>
          )}

          {datos.colecciones.length === 0 ? (
            <p className="rounded-lg border border-dashed border-amber-500/40 bg-amber-500/5 px-4 py-6 text-center text-sm text-muted-foreground">
              Todavía no hay colecciones registradas.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {datos.colecciones.map((c) => (
                <ItemColeccion
                  key={c.observacion}
                  coleccion={c}
                  abierta={abiertas.has(c.observacion)}
                  onAlternar={() => alternar(c.observacion)}
                  puedeEditar={puedeEditar}
                  confirmando={confirmando === c.observacion}
                  borrando={borrar.isPending && borrar.variables === c.observacion}
                  onAgregar={() => precargar(c)}
                  onPedirBorrar={() => {
                    borrar.reset();
                    setBorrada(null);
                    setConfirmando(c.observacion);
                  }}
                  onCancelarBorrar={() => setConfirmando(null)}
                  onConfirmarBorrar={() => borrarColeccion(c.observacion)}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
    </Bloque>
  );
}

function ItemColeccion({
  coleccion: c,
  abierta,
  onAlternar,
  puedeEditar,
  confirmando,
  borrando,
  onAgregar,
  onPedirBorrar,
  onCancelarBorrar,
  onConfirmarBorrar,
}: {
  coleccion: ColeccionArticulos;
  abierta: boolean;
  onAlternar: () => void;
  puedeEditar: boolean;
  confirmando: boolean;
  borrando: boolean;
  onAgregar: () => void;
  onPedirBorrar: () => void;
  onCancelarBorrar: () => void;
  onConfirmarBorrar: () => void;
}) {
  const idChips = useId();
  const cantidad = c.articulos.length;
  return (
    <li
      className={cn(
        "rounded-lg border border-border/70 border-l-4 bg-card px-4 py-3",
        confirmando ? "border-l-rose-500" : "border-l-amber-500"
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate font-semibold text-foreground">{c.observacion}</span>
          <span className="text-xs text-muted-foreground">
            <span className={NUM}>{fechaCorta(c.fecha)}</span> ·{" "}
            <span className={cn(NUM, "font-semibold text-amber-600 dark:text-amber-400")}>
              {entero(cantidad)}
            </span>{" "}
            {cantidad === 1 ? "artículo" : "artículos"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onAlternar}
            aria-expanded={abierta}
            aria-controls={idChips}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-violet-500/30 bg-violet-500/5 px-2.5 text-sm font-semibold text-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 dark:text-violet-300"
          >
            <ChevronDown
              aria-hidden
              strokeWidth={1.75}
              className={cn("h-4 w-4 transition-transform duration-150 ease-out", abierta && "rotate-180")}
            />
            {abierta ? "Ocultar artículos" : "Ver artículos"}
          </button>
          {puedeEditar && !confirmando && (
            <>
              <button
                type="button"
                onClick={onAgregar}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-500/5 px-2.5 text-sm font-semibold text-blue-700 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-blue-300"
              >
                <Plus aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                Agregar artículos
              </button>
              <button
                type="button"
                onClick={onPedirBorrar}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/5 px-2.5 text-sm font-semibold text-rose-700 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 dark:text-rose-300"
              >
                <Trash2 aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                Borrar colección
              </button>
            </>
          )}
        </div>
      </div>

      {confirmando && (
        <div
          role="alertdialog"
          aria-label={`Confirmar borrado de ${c.observacion}`}
          className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2.5"
        >
          <p className="text-sm font-medium text-rose-700 dark:text-rose-300">
            ¿Borrar la colección <span className="font-semibold">{c.observacion}</span> y sus{" "}
            <span className={NUM}>{entero(cantidad)}</span> artículos? No se puede deshacer.
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={onCancelarBorrar} disabled={borrando} className={BOTON_SECUNDARIO} autoFocus>
              Cancelar
            </button>
            <button
              type="button"
              onClick={onConfirmarBorrar}
              disabled={borrando}
              aria-busy={borrando}
              className={BOTON_PELIGRO}
            >
              <Trash2 aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              {borrando ? "Borrando…" : "Sí, borrar"}
            </button>
          </div>
        </div>
      )}

      {abierta && (
        <ul id={idChips} className="mt-3 flex max-h-56 flex-wrap gap-1.5 overflow-y-auto" aria-label="Artículos">
          {c.articulos.map((a) => (
            <li
              key={a}
              className={cn(
                NUM,
                "rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300"
              )}
            >
              {a}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
