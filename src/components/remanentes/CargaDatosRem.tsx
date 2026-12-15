"use client";

import { useId, useState } from "react";
import {
  CalendarRange,
  Check,
  CircleCheck,
  Clock,
  FileText,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, Confirmacion, INPUT_CLASS } from "@/components/admin/primitivas";
import { FeriadosEditor } from "@/components/avance/FeriadosEditor";
import { Bloque, Campo, DatoPlan } from "@/components/carga-inicial/CargaDatosCI";
import { entero, fechaCorta, fmtNumeroPlan, NUM } from "@/components/carga-inicial/comunes";
import { ErrorCarga } from "@/components/noecom/Estados";
import { CargaDatosRemSkeleton } from "@/components/remanentes/RemanentesSkeletons";
import {
  useAgregarManuales,
  useGuardarPlanRem,
  useManualesRem,
  usePlanRem,
  useQuitarManual,
} from "@/hooks/queries/useRemanentes";
import { fmtFechaHora } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  AgregarManualesBodySchema,
  GuardarPlanRemBodySchema,
  type ArchivoManual,
  type ManualesResponse,
  type PlanRem,
  type PlanRemResponse,
} from "@/schemas/remanentes/remanentes";

/* ---------------- Componente ---------------- */

/** Status Remanentes · Carga Datos: archivos manuales y plan. */
export function CargaDatosRem() {
  const manuales = useManualesRem();
  const plan = usePlanRem();

  if (manuales.isPending || plan.isPending) return <CargaDatosRemSkeleton />;

  return (
    <div className="flex flex-col gap-6">
      {manuales.data ? (
        <ArchivosManuales datos={manuales.data} />
      ) : (
        <ErrorCarga
          error={manuales.error ?? new Error("No se recibieron datos.")}
          onReintentar={() => void manuales.refetch()}
          reintentando={manuales.isFetching}
          titulo="No se pudieron cargar los archivos manuales"
        />
      )}
      {plan.data ? (
        <PlanEditor datos={plan.data} />
      ) : (
        <ErrorCarga
          error={plan.error ?? new Error("No se recibieron datos.")}
          onReintentar={() => void plan.refetch()}
          reintentando={plan.isFetching}
          titulo="No se pudo cargar el plan"
        />
      )}
      <FeriadosEditor />
    </div>
  );
}

/* ---------------- Archivos manuales ---------------- */

function mensajeManuales(path: PropertyKey | undefined, code: string, mensaje: string): string {
  if (path === "archivos" && code === "too_big") return "Máximo 500 archivos por carga.";
  if (path === "nota" && code === "too_big") return "La nota no puede superar 500 caracteres.";
  return mensaje;
}

function ArchivosManuales({ datos }: { datos: ManualesResponse }) {
  const agregar = useAgregarManuales();
  const quitar = useQuitarManual();
  const idBase = useId();

  const [texto, setTexto] = useState("");
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ agregados: number; enviados: number } | null>(null);
  const [aQuitar, setAQuitar] = useState<ArchivoManual | null>(null);
  const [quitado, setQuitado] = useState<string | null>(null);

  const puedeEditar = datos.puedeEditar;
  // Solo por salto de línea: los nombres de archivo llevan espacios.
  const lineas = texto
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s !== "");

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    setResultado(null);
    const notaLimpia = nota.trim();
    const r = AgregarManualesBodySchema.safeParse({
      archivos: lineas,
      nota: notaLimpia === "" ? undefined : notaLimpia,
    });
    if (!r.success) {
      const issue = r.error.issues[0];
      setError(issue ? mensajeManuales(issue.path[0], issue.code, issue.message) : "Datos inválidos.");
      return;
    }
    setError(null);
    const enviados = r.data.archivos.length;
    agregar.mutate(r.data, {
      onSuccess: (res) => {
        setResultado({ agregados: res.agregados, enviados });
        setTexto("");
        setNota("");
      },
    });
  };

  const confirmarQuitar = () => {
    if (aQuitar === null) return;
    const { id, archivo } = aQuitar;
    quitar.mutate(id, {
      onSuccess: () => {
        setQuitado(archivo);
        setAQuitar(null);
      },
      onError: () => setAQuitar(null),
    });
  };

  return (
    <Bloque
      titulo="Archivos manuales"
      icono={FileText}
      acento="amber"
      descripcion="Se bajan del WMS con Remanentes aunque no lleven REMA en el nombre y cuentan como remanentes."
    >
      <div className="flex flex-col gap-6">
        {puedeEditar && (
          <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <Campo
                  etiqueta="Archivos (uno por línea)"
                  htmlFor={`${idBase}-archivos`}
                  ayuda={
                    <p className="text-xs text-muted-foreground">
                      <span className={cn(NUM, "font-semibold text-amber-600 dark:text-amber-400")}>
                        {entero(lineas.length)}
                      </span>{" "}
                      {lineas.length === 1 ? "archivo" : "archivos"} para agregar. Se separan solo por
                      salto de línea: los espacios forman parte del nombre.
                    </p>
                  }
                >
                  <textarea
                    id={`${idBase}-archivos`}
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                    rows={6}
                    spellCheck={false}
                    placeholder={"Pegá el nombre exacto de cada archivo del WMS, uno por línea\nEj.: CI- CQ INV PRENDAS 28-10 - 1316"}
                    className={cn(INPUT_CLASS, NUM, "h-auto min-h-36 resize-y py-2")}
                  />
                </Campo>
              </div>
              <div className="flex flex-col gap-4">
                <Campo etiqueta="Nota (opcional)" htmlFor={`${idBase}-nota`}>
                  <input
                    id={`${idBase}-nota`}
                    type="text"
                    value={nota}
                    onChange={(e) => setNota(e.target.value)}
                    maxLength={500}
                    placeholder="Ej.: remanente sin REMA en el nombre"
                    className={INPUT_CLASS}
                  />
                </Campo>
                <button
                  type="submit"
                  disabled={agregar.isPending}
                  aria-busy={agregar.isPending}
                  className={cn(BOTON_PRIMARIO, "self-start")}
                >
                  <Plus aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                  {agregar.isPending ? "Agregando…" : "Agregar archivos"}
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
                {resultado.agregados === 1 ? "archivo" : "archivos"}
                {resultado.agregados < resultado.enviados && (
                  <>
                    {" "}
                    (de <span className={NUM}>{entero(resultado.enviados)}</span>; el resto ya estaba
                    cargado)
                  </>
                )}
                . Se leen del WMS en el próximo Actualizar.
              </Aviso>
            )}
          </form>
        )}

        <div className="flex flex-col gap-3">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Archivos cargados (<span className={NUM}>{entero(datos.archivos.length)}</span>)
          </h3>

          {quitar.error && (
            <Aviso tono="rose" role="alert" onCerrar={() => quitar.reset()}>
              {quitar.error.message}
            </Aviso>
          )}
          {quitado && (
            <Aviso tono="emerald" role="status" onCerrar={() => setQuitado(null)}>
              Se quitó <span className="font-semibold">{quitado}</span> de los archivos manuales.
            </Aviso>
          )}

          {datos.archivos.length === 0 ? (
            <p className="rounded-lg border border-dashed border-amber-500/40 bg-amber-500/5 px-4 py-6 text-center text-sm text-muted-foreground">
              Todavía no hay archivos cargados a mano.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {datos.archivos.map((a) => (
                <ItemArchivo
                  key={a.id}
                  archivo={a}
                  puedeEditar={puedeEditar}
                  quitando={quitar.isPending && quitar.variables === a.id}
                  onQuitar={() => {
                    quitar.reset();
                    setQuitado(null);
                    setAQuitar(a);
                  }}
                />
              ))}
            </ul>
          )}
        </div>
      </div>

      <Confirmacion
        abierto={aQuitar !== null}
        titulo="Quitar archivo manual"
        mensaje={
          <>
            <span className="font-semibold text-foreground">{aQuitar?.archivo}</span> ya no se va a bajar
            con Remanentes y, si no lleva REMA en el nombre, deja de contar como remanente. Los datos ya
            leídos no se borran.
          </>
        }
        textoConfirmar={quitar.isPending ? "Quitando…" : "Quitar archivo"}
        pendiente={quitar.isPending}
        onConfirmar={confirmarQuitar}
        onCancelar={() => {
          if (!quitar.isPending) setAQuitar(null);
        }}
      />
    </Bloque>
  );
}

function ItemArchivo({
  archivo: a,
  puedeEditar,
  quitando,
  onQuitar,
}: {
  archivo: ArchivoManual;
  puedeEditar: boolean;
  quitando: boolean;
  onQuitar: () => void;
}) {
  return (
    <li
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 border-l-4 bg-card px-4 py-3",
        a.conDatos ? "border-l-emerald-500" : "border-l-amber-500"
      )}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <span className={cn(NUM, "break-all font-semibold text-foreground")}>{a.archivo}</span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className={NUM}>{fmtFechaHora.format(new Date(a.creadoEn))}</span>
          {a.nota && (
            <>
              <span aria-hidden>·</span>
              <span className="italic">{a.nota}</span>
            </>
          )}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {a.conDatos ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
            <CircleCheck aria-hidden className="h-3 w-3" strokeWidth={1.75} />
            Con datos
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
            <Clock aria-hidden className="h-3 w-3" strokeWidth={1.75} />
            Sin datos todavía — se lee en el próximo Actualizar
          </span>
        )}
        {puedeEditar && (
          <button
            type="button"
            onClick={onQuitar}
            disabled={quitando}
            aria-busy={quitando}
            aria-label={`Quitar ${a.archivo}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/5 px-2.5 text-sm font-semibold text-rose-700 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 disabled:pointer-events-none disabled:opacity-50 dark:text-rose-300"
          >
            <Trash2 aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
            {quitando ? "Quitando…" : "Quitar"}
          </button>
        )}
      </div>
    </li>
  );
}

/* ---------------- Plan ---------------- */

type CampoPlan = keyof PlanRem;
type FormPlan = Record<CampoPlan, string>;
type ErroresPlan = Partial<Record<CampoPlan, string>>;

const FORM_VACIO: FormPlan = { fechaInicio: "", fechaFin: "", procesoInicial: "", target: "" };

const MENSAJE_CAMPO_PLAN: Record<CampoPlan, string> = {
  fechaInicio: "Elegí una fecha de inicio válida.",
  fechaFin: "Elegí una fecha de fin válida.",
  procesoInicial: "Ingresá un número mayor o igual a 0.",
  target: "Ingresá un porcentaje mayor o igual a 0.",
};

function esCampoPlan(v: PropertyKey | undefined): v is CampoPlan {
  return v === "fechaInicio" || v === "fechaFin" || v === "procesoInicial" || v === "target";
}

/**
 * Formato es-AR: "80.612" → 80612 (punto = miles), "1.500,5" → 1500.5 (coma = decimal).
 * Vacío o inválido → NaN (lo rechaza Zod). Copia de Carga Inicial.
 */
function parsearNumero(s: string): number {
  const t = s.trim().replace(/\s/g, "");
  if (t === "") return Number.NaN;
  if (!/^\d{1,3}(\.\d{3})*(,\d+)?$|^\d+(,\d+)?$/.test(t)) return Number.NaN;
  return Number(t.replace(/\./g, "").replace(",", "."));
}

/** Número guardado → texto editable en formato es-AR sin miles ("1500,5"). */
const aTextoEditable = (n: number): string => String(n).replace(".", ",");

function formDesdePlan(plan: PlanRem | null): FormPlan {
  if (!plan) return FORM_VACIO;
  return {
    fechaInicio: plan.fechaInicio,
    fechaFin: plan.fechaFin,
    procesoInicial: aTextoEditable(plan.procesoInicial),
    target: aTextoEditable(plan.target),
  };
}

function validarPlan(form: FormPlan): { ok: true; plan: PlanRem } | { ok: false; errores: ErroresPlan } {
  const r = GuardarPlanRemBodySchema.safeParse({
    fechaInicio: form.fechaInicio,
    fechaFin: form.fechaFin,
    procesoInicial: parsearNumero(form.procesoInicial),
    // Se tolera que peguen "95%".
    target: parsearNumero(form.target.replace(/%\s*$/, "")),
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

function PlanEditor({ datos }: { datos: PlanRemResponse }) {
  const guardar = useGuardarPlanRem();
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

  const target = parsearNumero(form.target.replace(/%\s*$/, ""));
  const avisoTargetAlto = Number.isFinite(target) && target > 100;

  const enEdicion = editando && puedeEditar;

  const ayudaTarget = (
    <p
      className={cn(
        "text-xs",
        avisoTargetAlto ? "font-medium text-amber-700 dark:text-amber-400" : "text-muted-foreground"
      )}
    >
      Porcentaje sobre las unidades pedidas de los archivos visibles (los ocultos no cuentan).
      {avisoTargetAlto ? " Supera 100%: es válido si se planifica más de lo pedido." : " Puede superar 100."}
    </p>
  );

  return (
    <Bloque
      titulo="Plan de Remanentes"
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
          "Fechas, proceso inicial y target (lo usa Avance Plan)."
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
                etiqueta="Proceso inicial"
                htmlFor={`${idBase}-proc`}
                error={errores.procesoInicial}
                ayuda={
                  <p className="text-xs text-muted-foreground">
                    Miles con punto (12.000), decimales con coma.
                  </p>
                }
              >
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
              <Campo etiqueta="Target %" htmlFor={`${idBase}-target`} error={errores.target} ayuda={ayudaTarget}>
                <div className="relative">
                  <input
                    id={`${idBase}-target`}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="Ej.: 95"
                    value={form.target}
                    onChange={(e) => cambiar("target", e.target.value)}
                    aria-invalid={errores.target ? true : undefined}
                    className={cn(
                      INPUT_CLASS,
                      NUM,
                      "pr-8",
                      errores.target ? "border-rose-500" : avisoTargetAlto && "border-amber-500"
                    )}
                  />
                  <span
                    aria-hidden
                    className={cn(
                      NUM,
                      "pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm font-semibold text-emerald-600 dark:text-emerald-400"
                    )}
                  >
                    %
                  </span>
                </div>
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
          <div className="flex flex-col gap-2">
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <DatoPlan etiqueta="Fecha inicio" valor={fechaCorta(plan.fechaInicio)} clase="text-foreground" />
              <DatoPlan etiqueta="Fecha fin" valor={fechaCorta(plan.fechaFin)} clase="text-foreground" />
              <DatoPlan
                etiqueta="Proceso inicial"
                valor={fmtNumeroPlan.format(plan.procesoInicial)}
                clase="text-violet-600 dark:text-violet-400"
              />
              <DatoPlan
                etiqueta="Target"
                valor={`${fmtNumeroPlan.format(plan.target)}%`}
                clase="text-emerald-600 dark:text-emerald-400"
              />
            </dl>
            <p className="text-xs text-muted-foreground">
              El target es un porcentaje sobre las unidades pedidas de los archivos visibles.
            </p>
          </div>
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
