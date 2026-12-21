"use client";

import { useId, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CalendarClock,
  ClipboardPaste,
  Copy,
  FileDown,
  Loader2,
  Pencil,
  Plus,
  RotateCw,
  Search,
  Trash2,
  UserPlus,
  UsersRound,
  X,
} from "lucide-react";
import {
  Aviso,
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  Confirmacion,
  Dialogo,
  INPUT_CLASS,
  NUM_CLASS,
  Switch,
} from "@/components/admin/primitivas";
import { BotonExcel } from "@/components/carga-inicial/PartesCI";
import { maestrosFetch } from "@/hooks/queries/useMaestros";
import {
  useActivarTemporal,
  useEliminarTemporal,
  useGuardarTemporal,
  useTemporalDetalle,
  useTemporales,
} from "@/hooks/queries/useTemporales";
import { fmtDecimal, fmtEntero, fmtFechaHora } from "@/lib/format";
import { ALIAS_GRUPOS, mapearAlias, parsearTabla, tieneColumna } from "@/lib/maestros/parsearTabla";
import { archivoTemporal, hojasTemporal } from "@/lib/maestros/temporalesExcel";
import { descargarXlsx, escribirXlsx } from "@/lib/productividad/escribirXlsx";
import { cn } from "@/lib/utils";
import {
  GuardarTemporalInputSchema,
  MAX_MIEMBROS_TEMPORAL,
  type ClienteBase,
  type GrupoTemporalResumen,
  type GuardarTemporalInput,
  type MiembroTemporal,
  type TemporalEscrituraResponse,
  TEMPORALES_API,
  TemporalDetalleResponseSchema,
  temporalesKeys,
} from "@/schemas/maestros/temporales";

/* ---------------- Tipos y constantes ---------------- */

/** Mismo contrato que el `notificar` de MaestrosAdmin. */
export type NotificarTemporal = (n: { tono: "emerald" | "rose"; contenido: React.ReactNode }) => void;

type ModoEditor =
  | { tipo: "nuevo" }
  | { tipo: "editar"; id: string }
  | { tipo: "duplicar"; id: string };

type Fila = MiembroTemporal;

/** Alias de columnas para "Pegar desde Excel": los del maestro de grupos + variantes habituales. */
const ALIAS_PEGAR = {
  codigo_cliente: [...ALIAS_GRUPOS.codigo_cliente, "cliente", "cod_cliente", "codigo_de_cliente", "cod"],
  grupo: [...ALIAS_GRUPOS.grupo, "grupo_temporal", "grupo_nuevo", "nuevo_grupo", "grupo_destino"],
} as const;

const PILL = "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold";
const PILL_GRIS = "border-border bg-muted text-muted-foreground";
const PILL_AMBAR = "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300";
const PILL_VERDE = "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
const PILL_VIOLETA = "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300";

const BOTON_CHICO =
  "inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors duration-150 ease-out hover:border-blue-500/40 hover:bg-blue-500/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60";
const BOTON_QUITAR =
  "inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/5 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition-colors duration-150 ease-out hover:bg-rose-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60 dark:text-rose-300";

const TH = "px-3 py-2.5";
const THEAD_TR =
  "border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground";
const TBODY_TR =
  "border-b border-border/60 transition-colors duration-150 ease-out last:border-b-0 hover:bg-amber-500/5";

/* ---------------- Helpers ---------------- */

/** "2026-12-24" → "24/12". */
function diaMes(fecha: string): string {
  const [, m, d] = fecha.split("-");
  return `${d}/${m}`;
}

function fmtIso(iso: string): string {
  return fmtFechaHora.format(new Date(iso));
}

function estadoDe(t: GrupoTemporalResumen): "activo" | "vencido" | "inactivo" {
  if (!t.activo) return "inactivo";
  return t.vigente ? "activo" : "vencido";
}

function contarFuera(linea: string, sep: string): number {
  return linea.split(sep).length - 1;
}

/**
 * Parsea lo pegado desde Excel: dos columnas cliente y grupo (tab, `;` o `,`), con o sin encabezado.
 * Sin encabezado reconocible: primera columna = cliente, segunda = grupo.
 */
function parsearPegado(texto: string): { filas: Fila[]; ignoradas: number } {
  const limpio = texto.replace(/^\uFEFF/, "");
  const primera = limpio.split(/\r?\n/).find((l) => l.trim() !== "") ?? "";
  if (primera === "") return { filas: [], ignoradas: 0 };

  let tabla = parsearTabla(limpio);
  const conEncabezado =
    tieneColumna(tabla.encabezados, ALIAS_PEGAR.codigo_cliente) && tieneColumna(tabla.encabezados, ALIAS_PEGAR.grupo);
  if (!conEncabezado) {
    const sep = primera.includes("\t") ? "\t" : contarFuera(primera, ";") > contarFuera(primera, ",") ? ";" : ",";
    tabla = parsearTabla(`codigo_cliente${sep}grupo\n${limpio}`);
  }

  const filas: Fila[] = [];
  let ignoradas = 0;
  for (const f of tabla.filas) {
    const m = mapearAlias(f, ALIAS_PEGAR);
    const codigoCliente = m.codigo_cliente.trim();
    const grupo = m.grupo.trim();
    if (codigoCliente === "" || grupo === "") {
      ignoradas++;
      continue;
    }
    filas.push({ codigoCliente, grupo });
  }
  return { filas, ignoradas };
}

/** Agrega o actualiza filas por código de cliente (la última gana). Respeta MAX_MIEMBROS_TEMPORAL. */
function fusionar(
  previas: readonly Fila[],
  nuevas: readonly Fila[]
): { filas: Fila[]; agregadas: number; actualizadas: number; descartadas: number } {
  const filas = [...previas];
  const indice = new Map(filas.map((f, i) => [f.codigoCliente, i]));
  let agregadas = 0;
  let actualizadas = 0;
  let descartadas = 0;
  for (const n of nuevas) {
    const i = indice.get(n.codigoCliente);
    if (i !== undefined) {
      if (filas[i]?.grupo !== n.grupo) actualizadas++;
      filas[i] = { codigoCliente: n.codigoCliente, grupo: n.grupo };
    } else if (filas.length >= MAX_MIEMBROS_TEMPORAL) {
      descartadas++;
    } else {
      indice.set(n.codigoCliente, filas.length);
      filas.push({ codigoCliente: n.codigoCliente, grupo: n.grupo });
      agregadas++;
    }
  }
  return { filas, agregadas, actualizadas, descartadas };
}

function ResultadoTemporal({ r }: { r: TemporalEscrituraResponse }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span>{r.mensaje}</span>
      {r.recalculo && (
        <span className="text-xs opacity-90">
          Recalculados <span className={NUM_CLASS}>{fmtEntero.format(r.recalculo.filas.grupo_pedidos)}</span> pedidos
          y <span className={NUM_CLASS}>{fmtEntero.format(r.recalculo.filas.grupo_tienda_pedidos)}</span> filas por
          tienda en <span className={NUM_CLASS}>{fmtDecimal.format(r.recalculo.duracionMs / 1000)}</span> s.
        </span>
      )}
    </div>
  );
}

function PillEstado({ t }: { t: GrupoTemporalResumen }) {
  const e = estadoDe(t);
  if (e === "activo") return <span className={cn(PILL, PILL_VERDE)}>Activo</span>;
  if (e === "vencido")
    return (
      <span className={cn(PILL, PILL_AMBAR)} title="Está activo pero ya pasó su fecha de fin: no se aplica.">
        Vencido
      </span>
    );
  return <span className={cn(PILL, PILL_GRIS)}>Inactivo</span>;
}

/* ---------------- Skeleton ---------------- */

export function GruposTemporalesSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn("overflow-hidden rounded-xl border border-border/70 border-t-2 border-t-amber-500 bg-card", className)}
      aria-busy="true"
      aria-label="Cargando grupos temporales"
    >
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="h-4 w-44 animate-pulse rounded bg-muted" />
        <div className="h-8 w-36 animate-pulse rounded-lg bg-amber-500/15" />
      </div>
      <div className="flex flex-col gap-3 p-4">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="h-6 w-11 animate-pulse rounded-full bg-emerald-500/15" />
            <div className="h-4 flex-1 animate-pulse rounded bg-muted" />
            <div className="h-5 w-16 animate-pulse rounded-full bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Sección ---------------- */

export function GruposTemporales({
  notificar,
  className,
}: {
  notificar: NotificarTemporal;
  className?: string;
}) {
  const query = useTemporales();
  const activar = useActivarTemporal();
  const eliminar = useEliminarTemporal();
  const qc = useQueryClient();
  const [exportando, setExportando] = useState<string | null>(null);

  /** Excel de lo guardado en un temporal (trae el detalle si no está en caché). */
  async function exportarTemporal(t: GrupoTemporalResumen) {
    if (!query.data) return;
    setExportando(t.id);
    try {
      const d = await qc.fetchQuery({
        queryKey: temporalesKeys.detalle(t.id),
        queryFn: ({ signal }) =>
          maestrosFetch(TEMPORALES_API.detalle(t.id), TemporalDetalleResponseSchema, { signal }),
        staleTime: 60_000,
      });
      const bytes = await escribirXlsx(
        hojasTemporal({
          nombre: d.temporal.nombre,
          hasta: d.temporal.hasta,
          miembros: d.miembros,
          base: query.data.base,
          grupos: query.data.grupos,
        })
      );
      descargarXlsx(bytes, archivoTemporal(d.temporal.nombre));
    } catch (err) {
      notificar({
        tono: "rose",
        contenido: `No se pudo exportar «${t.nombre}»: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setExportando(null);
    }
  }

  const [modo, setModo] = useState<ModoEditor | null>(null);
  const [aperturas, setAperturas] = useState(0);
  const [aCambiar, setACambiar] = useState<{ t: GrupoTemporalResumen; activo: boolean } | null>(null);
  const [aBorrar, setABorrar] = useState<GrupoTemporalResumen | null>(null);

  const temporales = useMemo(
    () =>
      [...(query.data?.temporales ?? [])].sort(
        (a, b) => Number(b.activo) - Number(a.activo) || b.actualizadoEn.localeCompare(a.actualizadoEn)
      ),
    [query.data]
  );
  const activoActual = temporales.find((t) => t.activo) ?? null;

  function abrirEditor(m: ModoEditor) {
    setAperturas((n) => n + 1);
    setModo(m);
  }

  if (query.isPending) return <GruposTemporalesSkeleton className={className} />;

  return (
    <section
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border border-border/70 border-t-2 border-t-amber-500 bg-card shadow-xs",
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-start gap-2">
          <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" strokeWidth={1.75} />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-foreground">Grupos temporales</h2>
            <p className="text-xs text-muted-foreground">
              Solo puede haber uno activo. Activar o desactivar recalcula los grupos de los pedidos pendientes; lo ya
              planificado no cambia.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => abrirEditor({ tipo: "nuevo" })}
          disabled={query.isError}
          className={BOTON_PRIMARIO}
        >
          <Plus className="h-4 w-4" strokeWidth={1.75} />
          Nuevo temporal
        </button>
      </div>

      {query.isError ? (
        <div className="p-4">
          <Aviso tono="rose" role="alert">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>No se pudieron cargar los grupos temporales: {query.error.message}</span>
              <button type="button" onClick={() => void query.refetch()} className={cn(BOTON_SECUNDARIO, "h-8")}>
                <RotateCw className="h-4 w-4" strokeWidth={1.75} />
                Reintentar
              </button>
            </div>
          </Aviso>
        </div>
      ) : temporales.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          Todavía no hay grupos temporales. Creá uno con “Nuevo temporal”.
        </p>
      ) : (
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className={THEAD_TR}>
                <th scope="col" className={cn(TH, "w-14 pl-4")}>
                  <span className="sr-only">Activo</span>
                </th>
                <th scope="col" className={TH}>Temporal</th>
                <th scope="col" className={cn(TH, "text-right")}>Clientes</th>
                <th scope="col" className={TH}>Activado</th>
                <th scope="col" className={TH}>Estado</th>
                <th scope="col" className={cn(TH, "pr-4 text-right")}>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {temporales.map((t) => (
                <tr key={t.id} className={cn(TBODY_TR, t.vigente && "bg-emerald-500/5")}>
                  <td className="py-2.5 pl-4 pr-3">
                    <Switch
                      activo={t.activo}
                      onCambiar={(v) => {
                        activar.reset();
                        setACambiar({ t, activo: v });
                      }}
                      etiqueta={`${t.activo ? "Desactivar" : "Activar"} ${t.nombre}`}
                      disabled={activar.isPending}
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="block font-medium text-foreground">{t.nombre}</span>
                    <span className="text-xs text-muted-foreground">
                      {t.hasta ? (
                        <>
                          Hasta <span className={NUM_CLASS}>{diaMes(t.hasta)}</span>
                        </>
                      ) : (
                        "Sin fecha de fin"
                      )}
                    </span>
                  </td>
                  <td
                    className={cn(
                      NUM_CLASS,
                      "px-3 py-2.5 text-right font-semibold text-amber-700 dark:text-amber-300"
                    )}
                  >
                    {fmtEntero.format(t.cambios)}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-muted-foreground">
                    {t.activadoEn ? (
                      <>
                        <span className="block max-w-[200px] truncate">{t.activadoPorEmail ?? "—"}</span>
                        <span className={NUM_CLASS}>{fmtIso(t.activadoEn)}</span>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <PillEstado t={t} />
                  </td>
                  <td className="py-2.5 pl-3 pr-4">
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => abrirEditor({ tipo: "editar", id: t.id })}
                        className={BOTON_CHICO}
                      >
                        <Pencil className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" strokeWidth={1.75} />
                        Editar
                        <span className="sr-only"> {t.nombre}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void exportarTemporal(t)}
                        disabled={exportando !== null}
                        title="Exportar a Excel lo cargado (cliente, grupo base, grupo temporal)"
                        className={BOTON_CHICO}
                      >
                        {exportando === t.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
                        ) : (
                          <FileDown className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
                        )}
                        Excel
                        <span className="sr-only"> {t.nombre}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => abrirEditor({ tipo: "duplicar", id: t.id })}
                        className={BOTON_CHICO}
                      >
                        <Copy className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" strokeWidth={1.75} />
                        Duplicar
                        <span className="sr-only"> {t.nombre}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          eliminar.reset();
                          setABorrar(t);
                        }}
                        disabled={t.activo}
                        title={t.activo ? "Desactivalo antes de borrarlo" : undefined}
                        className={BOTON_QUITAR}
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Borrar
                        <span className="sr-only"> {t.nombre}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Activar / desactivar */}
      <Dialogo
        abierto={aCambiar !== null}
        onCerrar={() => {
          if (!activar.isPending) setACambiar(null);
        }}
        bloqueado={activar.isPending}
        acento="amber"
        titulo={aCambiar?.activo ? "Activar temporal" : "Desactivar temporal"}
      >
        {aCambiar && (
          <div className="flex flex-col gap-2 text-sm text-muted-foreground">
            {aCambiar.activo ? (
              <p>
                Activar <strong className="text-foreground">«{aCambiar.t.nombre}»</strong>:{" "}
                <span className={cn(NUM_CLASS, "font-semibold text-amber-700 dark:text-amber-300")}>
                  {fmtEntero.format(aCambiar.t.cambios)}
                </span>{" "}
                {aCambiar.t.cambios === 1 ? "cliente cambia" : "clientes cambian"} de grupo. Se recalculan los grupos de
                los pedidos pendientes de No Ecom. Lo ya planificado no cambia.
              </p>
            ) : (
              <p>
                Desactivar <strong className="text-foreground">«{aCambiar.t.nombre}»</strong>: los{" "}
                <span className={cn(NUM_CLASS, "font-semibold text-amber-700 dark:text-amber-300")}>
                  {fmtEntero.format(aCambiar.t.cambios)}
                </span>{" "}
                clientes vuelven a su grupo base. Se recalculan los grupos de los pedidos pendientes de No Ecom. Lo ya
                planificado no cambia.
              </p>
            )}
            {aCambiar.activo && activoActual && activoActual.id !== aCambiar.t.id && (
              <p className="font-medium text-amber-800 dark:text-amber-300">
                Se desactiva «{activoActual.nombre}».
              </p>
            )}
          </div>
        )}
        {activar.isError && (
          <Aviso tono="rose" role="alert">
            {activar.error.message}
          </Aviso>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setACambiar(null)}
            disabled={activar.isPending}
            className={BOTON_SECUNDARIO}
            autoFocus
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={activar.isPending}
            aria-busy={activar.isPending}
            onClick={() => {
              if (!aCambiar) return;
              activar.mutate(
                { id: aCambiar.t.id, activo: aCambiar.activo },
                {
                  onSuccess: (r) => {
                    setACambiar(null);
                    notificar({ tono: "emerald", contenido: <ResultadoTemporal r={r} /> });
                  },
                }
              );
            }}
            className={BOTON_PRIMARIO}
          >
            {activar.isPending && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />}
            {aCambiar?.activo ? "Activar" : "Desactivar"}
          </button>
        </div>
      </Dialogo>

      {/* Borrar */}
      <Confirmacion
        abierto={aBorrar !== null}
        titulo={`Borrar «${aBorrar?.nombre ?? "temporal"}»`}
        mensaje={
          <>
            Se borra el temporal con sus{" "}
            <span className={cn(NUM_CLASS, "font-semibold text-foreground")}>
              {fmtEntero.format(aBorrar?.cambios ?? 0)}
            </span>{" "}
            cambios de grupo. No se puede deshacer.
            {eliminar.isError && (
              <Aviso tono="rose" role="alert" className="mt-3">
                {eliminar.error.message}
              </Aviso>
            )}
          </>
        }
        textoConfirmar="Borrar"
        pendiente={eliminar.isPending}
        onCancelar={() => setABorrar(null)}
        onConfirmar={() => {
          if (!aBorrar) return;
          eliminar.mutate(aBorrar.id, {
            onSuccess: (r) => {
              setABorrar(null);
              notificar({ tono: "emerald", contenido: <ResultadoTemporal r={r} /> });
            },
          });
        }}
      />

      {query.data && (
        <EditorTemporal
          key={aperturas}
          modo={modo}
          grupos={query.data.grupos}
          base={query.data.base}
          onCerrar={() => setModo(null)}
          onGuardado={(r) => {
            setModo(null);
            notificar({ tono: "emerald", contenido: <ResultadoTemporal r={r} /> });
          }}
        />
      )}
    </section>
  );
}

/* ---------------- Editor ---------------- */

type Inicial = { id?: string; nombre: string; hasta: string; filas: Fila[]; activo: boolean };

function EditorTemporal({
  modo,
  grupos,
  base,
  onCerrar,
  onGuardado,
}: {
  modo: ModoEditor | null;
  grupos: readonly string[];
  base: readonly ClienteBase[];
  onCerrar: () => void;
  onGuardado: (r: TemporalEscrituraResponse) => void;
}) {
  const idDetalle = modo === null || modo.tipo === "nuevo" ? null : modo.id;
  const detalle = useTemporalDetalle(idDetalle);
  const guardar = useGuardarTemporal();

  const inicial: Inicial | null = useMemo(() => {
    if (modo === null) return null;
    if (modo.tipo === "nuevo") return { nombre: "", hasta: "", filas: [], activo: false };
    if (!detalle.data) return null;
    const { temporal, miembros } = detalle.data;
    if (modo.tipo === "editar") {
      return {
        id: temporal.id,
        nombre: temporal.nombre,
        hasta: temporal.hasta ?? "",
        filas: miembros,
        activo: temporal.activo,
      };
    }
    return {
      nombre: `Copia de ${temporal.nombre}`.slice(0, 80),
      hasta: temporal.hasta ?? "",
      filas: miembros,
      activo: false,
    };
  }, [modo, detalle.data]);

  const titulo =
    modo?.tipo === "editar" ? "Editar temporal" : modo?.tipo === "duplicar" ? "Duplicar temporal" : "Nuevo temporal";

  return (
    <Dialogo
      abierto={modo !== null}
      onCerrar={() => {
        if (!guardar.isPending) onCerrar();
      }}
      bloqueado={guardar.isPending}
      titulo={titulo}
      descripcion="Lista de excepciones al maestro de grupos: cada cliente de la lista pasa al grupo temporal mientras esté activo. El resto sigue con su grupo base."
      acento="amber"
      ancho="3xl"
    >
      {idDetalle !== null && detalle.isError ? (
        <Aviso tono="rose" role="alert">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>No se pudo cargar el temporal: {detalle.error.message}</span>
            <button type="button" onClick={() => void detalle.refetch()} className={cn(BOTON_SECUNDARIO, "h-8")}>
              <RotateCw className="h-4 w-4" strokeWidth={1.75} />
              Reintentar
            </button>
          </div>
        </Aviso>
      ) : inicial === null ? (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Cargando temporal">
          <div className="h-10 animate-pulse rounded-lg bg-muted" />
          <div className="h-24 animate-pulse rounded-lg bg-amber-500/10" />
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-8 animate-pulse rounded bg-muted" />
          ))}
        </div>
      ) : (
        <FormTemporal
          inicial={inicial}
          grupos={grupos}
          base={base}
          pendiente={guardar.isPending}
          errorServidor={guardar.error?.message ?? null}
          onCancelar={onCerrar}
          onGuardar={(input) => guardar.mutate(input, { onSuccess: onGuardado })}
        />
      )}
    </Dialogo>
  );
}

type Herramienta = "pegar" | "mover" | "cliente";

function FormTemporal({
  inicial,
  grupos,
  base,
  pendiente,
  errorServidor,
  onCancelar,
  onGuardar,
}: {
  inicial: Inicial;
  grupos: readonly string[];
  base: readonly ClienteBase[];
  pendiente: boolean;
  errorServidor: string | null;
  onCancelar: () => void;
  onGuardar: (input: GuardarTemporalInput) => void;
}) {
  const uid = useId();
  const datalistId = `${uid}-grupos`;

  const [nombre, setNombre] = useState(inicial.nombre);
  const [hasta, setHasta] = useState(inicial.hasta);
  const [filas, setFilas] = useState<Fila[]>(inicial.filas);
  const [herramienta, setHerramienta] = useState<Herramienta | null>(inicial.filas.length === 0 ? "pegar" : null);
  const [filtro, setFiltro] = useState("");
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const [avisoHerramienta, setAvisoHerramienta] = useState<{ tono: "emerald" | "amber"; texto: string } | null>(null);

  const gruposSet = useMemo(() => new Set(grupos), [grupos]);
  const basePorCodigo = useMemo(() => new Map(base.map((c) => [c.codigoCliente, c])), [base]);
  const gruposOrdenados = useMemo(() => [...grupos].sort((a, b) => a.localeCompare(b, "es")), [grupos]);
  /** Opciones del combobox: grupos base + los nuevos que ya se usan en la lista. */
  const opcionesGrupo = useMemo(() => {
    const s = new Set(grupos);
    for (const f of filas) if (f.grupo.trim() !== "") s.add(f.grupo.trim());
    return [...s].sort((a, b) => a.localeCompare(b, "es"));
  }, [grupos, filas]);

  const sinCambio = (f: Fila) => {
    const b = basePorCodigo.get(f.codigoCliente);
    return b !== undefined && b.grupos.length === 1 && b.grupos[0] === f.grupo.trim();
  };
  const cantSinCambio = filas.filter(sinCambio).length;

  const filtroNorm = filtro.trim().toLowerCase();
  const visibles = useMemo(() => {
    if (filtroNorm === "") return filas;
    return filas.filter((f) => {
      const b = basePorCodigo.get(f.codigoCliente);
      return (
        f.codigoCliente.toLowerCase().includes(filtroNorm) ||
        f.grupo.toLowerCase().includes(filtroNorm) ||
        (b?.clienteNombre ?? "").toLowerCase().includes(filtroNorm) ||
        (b?.grupos ?? []).some((g) => g.toLowerCase().includes(filtroNorm))
      );
    });
  }, [filas, filtroNorm, basePorCodigo]);

  function agregar(nuevas: readonly Fila[], extra?: string) {
    const r = fusionar(filas, nuevas);
    setFilas(r.filas);
    setErrorLocal(null);
    const partes = [
      `${fmtEntero.format(r.agregadas)} agregados`,
      `${fmtEntero.format(r.actualizadas)} actualizados`,
    ];
    if (extra) partes.push(extra);
    if (r.descartadas > 0) {
      partes.push(`${fmtEntero.format(r.descartadas)} descartados (máximo ${fmtEntero.format(MAX_MIEMBROS_TEMPORAL)})`);
    }
    setAvisoHerramienta({ tono: r.descartadas > 0 || extra ? "amber" : "emerald", texto: partes.join(" · ") + "." });
  }

  function cambiarGrupo(codigo: string, grupo: string) {
    setFilas((prev) => prev.map((f) => (f.codigoCliente === codigo ? { ...f, grupo } : f)));
  }

  function quitar(codigo: string) {
    setFilas((prev) => prev.filter((f) => f.codigoCliente !== codigo));
  }

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorLocal(null);
    const input = {
      ...(inicial.id ? { id: inicial.id } : {}),
      nombre,
      hasta: hasta === "" ? null : hasta,
      miembros: filas.map((f) => ({ codigoCliente: f.codigoCliente.trim(), grupo: f.grupo.trim() })),
    };
    const parsed = GuardarTemporalInputSchema.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const idx = issue?.path[0] === "miembros" && typeof issue.path[1] === "number" ? issue.path[1] : null;
      const fila = idx !== null ? filas[idx] : undefined;
      setErrorLocal(
        `${issue?.message ?? "Revisá los datos."}${fila ? ` (cliente ${fila.codigoCliente})` : ""}`
      );
      return;
    }
    onGuardar(parsed.data);
  }

  const error = errorLocal ?? errorServidor;

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
      <datalist id={datalistId}>
        {opcionesGrupo.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>

      <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-nombre`} className="text-xs font-medium text-foreground">
            Nombre
          </label>
          <input
            id={`${uid}-nombre`}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            maxLength={80}
            placeholder="Ej.: Feriados de fin de año"
            disabled={pendiente}
            className={INPUT_CLASS}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-hasta`} className="text-xs font-medium text-foreground">
            Se desactiva solo el <span className="font-normal text-muted-foreground">(opcional)</span>
          </label>
          <input
            id={`${uid}-hasta`}
            type="date"
            value={hasta}
            onChange={(e) => setHasta(e.target.value)}
            disabled={pendiente}
            className={cn(INPUT_CLASS, NUM_CLASS)}
          />
        </div>
      </div>

      {inicial.activo && (
        <Aviso tono="amber">
          Este temporal está activo: al guardar se recalculan los grupos de los pedidos pendientes de No Ecom.
        </Aviso>
      )}

      {/* Herramientas para agregar filas */}
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-background/40 p-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Agregar clientes">
          {(
            [
              { id: "pegar", texto: "Pegar desde Excel", icono: ClipboardPaste, color: "text-amber-600 dark:text-amber-400" },
              { id: "mover", texto: "Mover un grupo entero", icono: UsersRound, color: "text-violet-600 dark:text-violet-400" },
              { id: "cliente", texto: "Agregar un cliente", icono: UserPlus, color: "text-blue-600 dark:text-blue-400" },
            ] as const
          ).map((h) => (
            <button
              key={h.id}
              type="button"
              aria-pressed={herramienta === h.id}
              onClick={() => {
                setAvisoHerramienta(null);
                setHerramienta((x) => (x === h.id ? null : h.id));
              }}
              disabled={pendiente}
              className={cn(
                BOTON_CHICO,
                "h-8 text-sm",
                herramienta === h.id && "border-amber-500/50 bg-amber-500/10"
              )}
            >
              <h.icono className={cn("h-4 w-4", h.color)} strokeWidth={1.75} />
              {h.texto}
            </button>
          ))}
        </div>

        {herramienta === "pegar" && (
          <HerramientaPegar disabled={pendiente} onAgregar={(r) => agregar(r.filas, r.extra)} />
        )}
        {herramienta === "mover" && (
          <HerramientaMover
            grupos={gruposOrdenados}
            base={base}
            datalistId={datalistId}
            disabled={pendiente}
            onAgregar={(nuevas) => agregar(nuevas)}
          />
        )}
        {herramienta === "cliente" && (
          <HerramientaCliente
            base={base}
            enLista={filas}
            disabled={pendiente}
            onAgregar={(codigo) => {
              agregar([{ codigoCliente: codigo, grupo: filas.find((f) => f.codigoCliente === codigo)?.grupo ?? "" }]);
            }}
          />
        )}

        {avisoHerramienta && (
          <Aviso tono={avisoHerramienta.tono} role="status" onCerrar={() => setAvisoHerramienta(null)}>
            <span className={NUM_CLASS}>{avisoHerramienta.texto}</span>
          </Aviso>
        )}
      </div>

      {/* Tabla de cambios */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-foreground">
            <span className={cn(NUM_CLASS, "text-amber-700 dark:text-amber-300")}>{fmtEntero.format(filas.length)}</span>{" "}
            {filas.length === 1 ? "cambio" : "cambios"}
            {cantSinCambio > 0 && (
              <span className="font-normal text-muted-foreground">
                {" "}· <span className={NUM_CLASS}>{fmtEntero.format(cantSinCambio)}</span> sin cambio
              </span>
            )}
            <span className="font-normal text-muted-foreground">
              {" "}/ máx. <span className={NUM_CLASS}>{fmtEntero.format(MAX_MIEMBROS_TEMPORAL)}</span>
            </span>
          </p>
          {filas.length > 0 && (
            <div className="relative w-56">
              <Search
                aria-hidden
                className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                strokeWidth={1.75}
              />
              <input
                value={filtro}
                onChange={(e) => setFiltro(e.target.value)}
                placeholder="Filtrar lista…"
                aria-label="Filtrar la lista de cambios"
                className={cn(INPUT_CLASS, "h-8 pl-8")}
              />
            </div>
          )}
        </div>

        {filas.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
            Todavía no hay clientes. Agregalos pegando desde Excel, moviendo un grupo entero o de a uno.
          </p>
        ) : (
          <div className="max-h-[340px] overflow-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-card">
                <tr className={THEAD_TR}>
                  <th scope="col" className={TH}>Cliente</th>
                  <th scope="col" className={TH}>Nombre</th>
                  <th scope="col" className={TH}>Grupo base</th>
                  <th scope="col" className="w-6 px-1 py-2.5">
                    <span className="sr-only">pasa a</span>
                  </th>
                  <th scope="col" className={TH}>Grupo temporal</th>
                  <th scope="col" className={cn(TH, "text-right")}>
                    <span className="sr-only">Quitar</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((f) => {
                  const b = basePorCodigo.get(f.codigoCliente);
                  const g = f.grupo.trim();
                  const nuevo = g !== "" && !gruposSet.has(g);
                  const igual = sinCambio(f);
                  return (
                    <tr key={f.codigoCliente} className={cn(TBODY_TR, igual && "opacity-70")}>
                      <td className={cn(NUM_CLASS, "px-3 py-2 font-semibold text-blue-700 dark:text-blue-300")}>
                        {f.codigoCliente}
                      </td>
                      <td className="max-w-[180px] px-3 py-2">
                        {b ? (
                          <span className="block truncate text-foreground" title={b.clienteNombre ?? undefined}>
                            {b.clienteNombre ?? "—"}
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                            No está en el maestro
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1">
                          {b && b.grupos.length > 0 ? (
                            b.grupos.map((bg) => (
                              <span key={bg} className={cn(PILL, PILL_GRIS)}>
                                {bg}
                              </span>
                            ))
                          ) : (
                            <span className="text-xs text-muted-foreground">Sin grupo</span>
                          )}
                        </div>
                      </td>
                      <td className="px-1 py-2">
                        <ArrowRight className="h-4 w-4 text-amber-600 dark:text-amber-400" strokeWidth={1.75} aria-hidden />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <input
                            list={datalistId}
                            value={f.grupo}
                            onChange={(e) => cambiarGrupo(f.codigoCliente, e.target.value)}
                            maxLength={120}
                            disabled={pendiente}
                            aria-label={`Grupo temporal de ${f.codigoCliente}`}
                            aria-invalid={g === ""}
                            placeholder="Elegí o escribí…"
                            className={cn(
                              INPUT_CLASS,
                              "h-8 min-w-36",
                              g === "" && "border-rose-500/60",
                              nuevo && "border-amber-500/60"
                            )}
                          />
                          {nuevo && (
                            <span className={cn(PILL, PILL_AMBAR)} title="Grupo nuevo: no existe en el maestro base">
                              nuevo
                            </span>
                          )}
                          {igual && (
                            <span className={cn(PILL, PILL_GRIS, "whitespace-nowrap")} title="Es el mismo grupo que su base">
                              sin cambio
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => quitar(f.codigoCliente)}
                          disabled={pendiente}
                          aria-label={`Quitar ${f.codigoCliente}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 ease-out hover:bg-rose-500/10 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 dark:hover:text-rose-400"
                        >
                          <X className="h-4 w-4" strokeWidth={1.75} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {visibles.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-sm text-muted-foreground">
                      Ningún cliente coincide con el filtro.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {error && (
        <Aviso tono="rose" role="alert">
          {error}
        </Aviso>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <div className="mr-auto">
          <BotonExcel
            titulo="Exporta la lista tal como está en el editor (aunque no esté guardada)"
            deshabilitado={filas.length === 0}
            armar={async () => {
              const bytes = await escribirXlsx(
                hojasTemporal({ nombre: nombre.trim() || "Temporal", hasta: hasta || null, miembros: filas, base, grupos })
              );
              descargarXlsx(bytes, archivoTemporal(nombre.trim() || "Temporal"));
            }}
          />
        </div>
        <button type="button" onClick={onCancelar} disabled={pendiente} className={BOTON_SECUNDARIO}>
          Cancelar
        </button>
        <button type="submit" disabled={pendiente} aria-busy={pendiente} className={BOTON_PRIMARIO}>
          {pendiente && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />}
          Guardar
        </button>
      </div>
    </form>
  );
}

/* ---------------- Herramientas del editor ---------------- */

function HerramientaPegar({
  disabled,
  onAgregar,
}: {
  disabled: boolean;
  onAgregar: (r: { filas: Fila[]; extra?: string }) => void;
}) {
  const uid = useId();
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={`${uid}-pegar`} className="text-xs text-muted-foreground">
        Dos columnas: <strong className="text-foreground">cliente</strong> y{" "}
        <strong className="text-foreground">grupo</strong> (separadas por tab, “;” o “,”), con o sin encabezado. Si un
        cliente ya está en la lista, se actualiza su grupo.
      </label>
      <textarea
        id={`${uid}-pegar`}
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          setError(null);
        }}
        rows={5}
        spellCheck={false}
        disabled={disabled}
        placeholder={"Cliente\tGrupo\n00123\tLunes 29 Especial\n00456\tMartes Propios"}
        className={cn(INPUT_CLASS, NUM_CLASS, "h-auto py-2 text-xs")}
      />
      {error && (
        <Aviso tono="rose" role="alert">
          {error}
        </Aviso>
      )}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={disabled || texto.trim() === ""}
          onClick={() => {
            const r = parsearPegado(texto);
            if (r.filas.length === 0) {
              setError("No se encontró ninguna fila con cliente y grupo.");
              return;
            }
            onAgregar({
              filas: r.filas,
              extra: r.ignoradas > 0 ? `${fmtEntero.format(r.ignoradas)} filas sin cliente o grupo ignoradas` : undefined,
            });
            setTexto("");
          }}
          className={cn(BOTON_PRIMARIO, "h-8")}
        >
          <ClipboardPaste className="h-4 w-4" strokeWidth={1.75} />
          Agregar a la lista
        </button>
      </div>
    </div>
  );
}

function HerramientaMover({
  grupos,
  base,
  datalistId,
  disabled,
  onAgregar,
}: {
  grupos: readonly string[];
  base: readonly ClienteBase[];
  datalistId: string;
  disabled: boolean;
  onAgregar: (filas: Fila[]) => void;
}) {
  const uid = useId();
  const [origen, setOrigen] = useState("");
  const [destino, setDestino] = useState("");

  const miembros = useMemo(
    () => (origen === "" ? [] : base.filter((c) => c.grupos.includes(origen))),
    [base, origen]
  );
  const destinoLimpio = destino.trim();
  const destinoNuevo = destinoLimpio !== "" && !grupos.includes(destinoLimpio);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-48 flex-1 flex-col gap-1.5">
          <label htmlFor={`${uid}-origen`} className="text-xs font-medium text-foreground">
            Grupo base (origen)
          </label>
          <select
            id={`${uid}-origen`}
            value={origen}
            onChange={(e) => setOrigen(e.target.value)}
            disabled={disabled}
            className={cn(INPUT_CLASS, "h-9")}
          >
            <option value="">Elegí un grupo…</option>
            {grupos.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>
        <ArrowRight className="mb-2.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" strokeWidth={1.75} aria-hidden />
        <div className="flex min-w-48 flex-1 flex-col gap-1.5">
          <label htmlFor={`${uid}-destino`} className="flex items-center gap-1.5 text-xs font-medium text-foreground">
            Grupo temporal (destino)
            {destinoNuevo && <span className={cn(PILL, PILL_AMBAR)}>nuevo</span>}
          </label>
          <input
            id={`${uid}-destino`}
            list={datalistId}
            value={destino}
            onChange={(e) => setDestino(e.target.value)}
            maxLength={120}
            placeholder="Existente o nuevo…"
            disabled={disabled}
            className={cn(INPUT_CLASS, "h-9")}
          />
        </div>
        <button
          type="button"
          disabled={disabled || miembros.length === 0 || destinoLimpio === "" || destinoLimpio === origen}
          onClick={() => {
            onAgregar(miembros.map((c) => ({ codigoCliente: c.codigoCliente, grupo: destinoLimpio })));
            setOrigen("");
            setDestino("");
          }}
          className={cn(BOTON_PRIMARIO, "h-9")}
        >
          <UsersRound className="h-4 w-4" strokeWidth={1.75} />
          Mover <span className={NUM_CLASS}>{fmtEntero.format(miembros.length)}</span>
        </button>
      </div>
      {origen !== "" && (
        <p className="text-xs text-muted-foreground">
          <span className={cn(PILL, PILL_VIOLETA)}>{origen}</span> tiene{" "}
          <span className={cn(NUM_CLASS, "font-semibold text-foreground")}>{fmtEntero.format(miembros.length)}</span>{" "}
          clientes. Los que ya estén en la lista se actualizan.
        </p>
      )}
    </div>
  );
}

const MAX_RESULTADOS_BUSQUEDA = 8;

function HerramientaCliente({
  base,
  enLista,
  disabled,
  onAgregar,
}: {
  base: readonly ClienteBase[];
  enLista: readonly Fila[];
  disabled: boolean;
  onAgregar: (codigo: string) => void;
}) {
  const uid = useId();
  const [q, setQ] = useState("");
  const qNorm = q.trim().toLowerCase();
  const codigosEnLista = useMemo(() => new Set(enLista.map((f) => f.codigoCliente)), [enLista]);

  const resultados = useMemo(() => {
    if (qNorm.length < 2) return [];
    const out: ClienteBase[] = [];
    for (const c of base) {
      if (
        c.codigoCliente.toLowerCase().includes(qNorm) ||
        (c.clienteNombre ?? "").toLowerCase().includes(qNorm)
      ) {
        out.push(c);
        if (out.length >= MAX_RESULTADOS_BUSQUEDA) break;
      }
    }
    return out;
  }, [base, qNorm]);

  const codigoLibre = q.trim();
  const existeExacto = base.some((c) => c.codigoCliente === codigoLibre);

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          strokeWidth={1.75}
        />
        <input
          id={`${uid}-buscar`}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por código o nombre (mín. 2 letras)…"
          aria-label="Buscar cliente"
          spellCheck={false}
          disabled={disabled}
          className={cn(INPUT_CLASS, "h-9 pl-8")}
        />
      </div>
      {qNorm.length >= 2 && (
        <ul className="flex max-h-56 flex-col divide-y divide-border/60 overflow-auto rounded-lg border border-border">
          {resultados.map((c) => {
            const ya = codigosEnLista.has(c.codigoCliente);
            return (
              <li key={c.codigoCliente} className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm">
                <div className="flex min-w-0 items-center gap-2">
                  <span className={cn(NUM_CLASS, "font-semibold text-blue-700 dark:text-blue-300")}>{c.codigoCliente}</span>
                  <span className="truncate text-foreground">{c.clienteNombre ?? "—"}</span>
                  {c.grupos.map((g) => (
                    <span key={g} className={cn(PILL, PILL_GRIS, "hidden sm:inline-flex")}>
                      {g}
                    </span>
                  ))}
                </div>
                {ya ? (
                  <span className={cn(PILL, PILL_VERDE, "shrink-0")}>En la lista</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onAgregar(c.codigoCliente)}
                    disabled={disabled}
                    className={cn(BOTON_CHICO, "shrink-0")}
                  >
                    <Plus className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" strokeWidth={1.75} />
                    Agregar
                  </button>
                )}
              </li>
            );
          })}
          {resultados.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">Ningún cliente del maestro coincide.</li>
          )}
          {!existeExacto && !codigosEnLista.has(codigoLibre) && codigoLibre.length <= 50 && (
            <li className="flex items-center justify-between gap-3 bg-amber-500/5 px-3 py-1.5 text-sm">
              <span className="text-muted-foreground">
                Agregar el código <span className={cn(NUM_CLASS, "font-semibold text-foreground")}>{codigoLibre}</span>{" "}
                aunque no esté en el maestro
              </span>
              <button
                type="button"
                onClick={() => onAgregar(codigoLibre)}
                disabled={disabled}
                className={cn(BOTON_CHICO, "shrink-0")}
              >
                <Plus className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" strokeWidth={1.75} />
                Agregar
              </button>
            </li>
          )}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        El cliente se agrega sin grupo: elegilo en la tabla.
      </p>
    </div>
  );
}
