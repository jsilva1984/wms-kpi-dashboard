"use client";

import { FeriadosEditor } from "@/components/avance/FeriadosEditor";
import { useEffect, useMemo, useState } from "react";
import {
  Boxes,
  GitMerge,
  Loader2,
  Plus,
  RefreshCw,
  RotateCw,
  Store,
  Trash2,
  Upload,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import {
  Aviso,
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  Confirmacion,
  Dialogo,
  INPUT_CLASS,
  NUM_CLASS,
} from "@/components/admin/primitivas";
import { ImportarTablaDialog } from "@/components/admin/maestros/ImportarTablaDialog";
import { MaestrosSkeleton } from "@/components/admin/maestros/MaestrosSkeleton";
import {
  useAgregarRema,
  useAsignarGrupo,
  useImportarClientes,
  useImportarGrupos,
  useMaestrosResumen,
  useQuitarAsignacion,
  useQuitarRema,
  useRecalcularDerivados,
} from "@/hooks/queries/useMaestros";
import { fmtDecimal, fmtEntero, fmtFechaHora } from "@/lib/format";
import { ALIAS_CLIENTES, ALIAS_GRUPOS } from "@/lib/maestros/parsearTabla";
import { cn } from "@/lib/utils";
import {
  AgregarRemaInputSchema,
  AsignarGrupoInputSchema,
  ClienteImportSchema,
  MiembroGrupoImportSchema,
  type MaestrosEscrituraResponse,
  type MaestrosResumenResponse,
} from "@/schemas/maestros/maestros";

/* ---------------- Constantes ---------------- */

const MAX_FILAS_CLIENTES = 20_000;
const MAX_FILAS_GRUPOS = 50_000;

const REQUERIDAS_CLIENTES = ["codigo", "nombre"] as const;
const REQUERIDAS_GRUPOS = ["grupo", "codigo_cliente"] as const;

const VISTA_CLIENTES = [
  { clave: "codigo", etiqueta: "Código", mono: true },
  { clave: "nombre", etiqueta: "Nombre" },
  { clave: "canal", etiqueta: "Canal" },
  { clave: "provincia", etiqueta: "Provincia" },
  { clave: "localidad", etiqueta: "Localidad" },
] as const;

const VISTA_GRUPOS = [
  { clave: "grupo", etiqueta: "Grupo" },
  { clave: "codigo_cliente", etiqueta: "Código cliente", mono: true },
] as const;

const DIAS: Record<number, string> = { 1: "Lun", 2: "Mar", 3: "Mié", 4: "Jue", 5: "Vie" };

type Tono = "blue" | "violet" | "amber" | "emerald";

const TONOS: Record<Tono, { borde: string; icono: string; chip: string }> = {
  blue: {
    borde: "border-t-blue-500",
    icono: "text-blue-600 dark:text-blue-400",
    chip: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  },
  violet: {
    borde: "border-t-violet-500",
    icono: "text-violet-600 dark:text-violet-400",
    chip: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  },
  amber: {
    borde: "border-t-amber-500",
    icono: "text-amber-600 dark:text-amber-400",
    chip: "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  },
  emerald: {
    borde: "border-t-emerald-500",
    icono: "text-emerald-600 dark:text-emerald-400",
    chip: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
};

const BOTON_QUITAR =
  "inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/5 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition-colors duration-150 ease-out hover:bg-rose-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 dark:text-rose-300";

const TH = "px-4 py-2.5";
const THEAD_TR =
  "border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground";
const TBODY_TR =
  "border-b border-border/60 transition-colors duration-150 ease-out last:border-b-0 hover:bg-blue-500/5";

/* ---------------- Helpers ---------------- */

type Notificacion = { tono: "emerald" | "rose"; contenido: React.ReactNode };
type Notificar = (n: Notificacion) => void;

function fmtIso(iso: string): string {
  return fmtFechaHora.format(new Date(iso));
}

function ResultadoEscritura({ r }: { r: MaestrosEscrituraResponse }) {
  const { recalculo } = r;
  return (
    <div className="flex flex-col gap-0.5">
      <span>{r.mensaje}</span>
      {r.asignacionesBorradas !== undefined && r.asignacionesBorradas > 0 && (
        <span className="text-amber-700 dark:text-amber-300">
          Se borraron{" "}
          <span className={NUM_CLASS}>{fmtEntero.format(r.asignacionesBorradas)}</span> asignaciones
          manuales de grupos que ya no existen.
        </span>
      )}
      <span className="text-xs opacity-90">
        Recalculados <span className={NUM_CLASS}>{fmtEntero.format(recalculo.filas.grupo_pedidos)}</span>{" "}
        pedidos y{" "}
        <span className={NUM_CLASS}>{fmtEntero.format(recalculo.filas.grupo_tienda_pedidos)}</span> filas
        por tienda en <span className={NUM_CLASS}>{fmtDecimal.format(recalculo.duracionMs / 1000)}</span> s.
      </span>
    </div>
  );
}

function Tarjeta({
  tono,
  icono: Icono,
  titulo,
  subtitulo,
  accion,
  children,
}: {
  tono: Tono;
  icono: LucideIcon;
  titulo: string;
  subtitulo?: React.ReactNode;
  accion?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = TONOS[tono];
  return (
    <section
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border border-border/70 border-t-2 bg-card shadow-xs",
        t.borde
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-start gap-2">
          <Icono className={cn("mt-0.5 h-4 w-4 shrink-0", t.icono)} strokeWidth={1.75} />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-foreground">{titulo}</h2>
            {subtitulo && <p className="text-xs text-muted-foreground">{subtitulo}</p>}
          </div>
        </div>
        {accion}
      </div>
      {children}
    </section>
  );
}

function Vacio({ texto }: { texto: string }) {
  return <p className="px-4 py-8 text-center text-sm text-muted-foreground">{texto}</p>;
}

/* ---------------- Pantalla ---------------- */

export function MaestrosAdmin() {
  const resumen = useMaestrosResumen();
  const recalcular = useRecalcularDerivados();
  const [notificacion, setNotificacion] = useState<Notificacion | null>(null);
  const [confirmarRecalculo, setConfirmarRecalculo] = useState(false);

  useEffect(() => {
    if (!notificacion || notificacion.tono !== "emerald") return;
    const t = window.setTimeout(() => setNotificacion(null), 10_000);
    return () => window.clearTimeout(t);
  }, [notificacion]);

  const notificar: Notificar = setNotificacion;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Cada cambio recalcula canal, cliente y grupo de los pedidos ya cargados; no hace falta
          volver a leer el WMS.
        </p>
        <button
          type="button"
          onClick={() => {
            recalcular.reset();
            setConfirmarRecalculo(true);
          }}
          disabled={recalcular.isPending}
          className={BOTON_SECUNDARIO}
        >
          {recalcular.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <RefreshCw className="h-4 w-4 text-blue-600 dark:text-blue-400" strokeWidth={1.75} />
          )}
          Recalcular derivados
        </button>
      </div>

      {notificacion && (
        <Aviso
          tono={notificacion.tono}
          role={notificacion.tono === "rose" ? "alert" : "status"}
          onCerrar={() => setNotificacion(null)}
        >
          {notificacion.contenido}
        </Aviso>
      )}

      {resumen.isPending ? (
        <MaestrosSkeleton />
      ) : resumen.isError ? (
        <Aviso tono="rose" role="alert">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>No se pudieron cargar los maestros: {resumen.error.message}</span>
            <button
              type="button"
              onClick={() => void resumen.refetch()}
              className={cn(BOTON_SECUNDARIO, "h-8")}
            >
              <RotateCw className="h-4 w-4" strokeWidth={1.75} />
              Reintentar
            </button>
          </div>
        </Aviso>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          <SeccionClientes clientes={resumen.data.clientes} notificar={notificar} />
          <SeccionGrupos grupos={resumen.data.grupos} notificar={notificar} />
          <SeccionRema rema={resumen.data.rema} notificar={notificar} />
          <SeccionAsignaciones
            asignaciones={resumen.data.asignaciones}
            grupos={resumen.data.grupos}
            notificar={notificar}
          />
        </div>
      )}

      <FeriadosEditor />

      <Dialogo
        abierto={confirmarRecalculo}
        onCerrar={() => {
          if (!recalcular.isPending) setConfirmarRecalculo(false);
        }}
        titulo="Recalcular derivados"
        descripcion="Vuelve a calcular canal, cliente y grupo de todos los pedidos de No Ecom ya cargados con los maestros actuales."
      >
        {recalcular.isError && (
          <Aviso tono="rose" role="alert">
            {recalcular.error.message}
          </Aviso>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmarRecalculo(false)}
            disabled={recalcular.isPending}
            className={BOTON_SECUNDARIO}
            autoFocus
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={recalcular.isPending}
            aria-busy={recalcular.isPending}
            onClick={() =>
              recalcular.mutate(undefined, {
                onSuccess: (r) => {
                  setConfirmarRecalculo(false);
                  notificar({ tono: "emerald", contenido: <ResultadoEscritura r={r} /> });
                },
              })
            }
            className={BOTON_PRIMARIO}
          >
            {recalcular.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <RefreshCw className="h-4 w-4" strokeWidth={1.75} />
            )}
            Recalcular
          </button>
        </div>
      </Dialogo>
    </div>
  );
}

/* ---------------- Clientes ---------------- */

function SeccionClientes({
  clientes,
  notificar,
}: {
  clientes: MaestrosResumenResponse["clientes"];
  notificar: Notificar;
}) {
  const importar = useImportarClientes();
  const [abierto, setAbierto] = useState(false);
  const [aperturas, setAperturas] = useState(0);

  return (
    <Tarjeta
      tono="blue"
      icono={Store}
      titulo="Clientes"
      subtitulo={
        clientes.actualizadoEn ? (
          <>
            Última carga: <span className={NUM_CLASS}>{fmtIso(clientes.actualizadoEn)}</span>
          </>
        ) : (
          "Todavía no se cargó el maestro."
        )
      }
      accion={
        <button
          type="button"
          onClick={() => {
            importar.reset();
            setAperturas((n) => n + 1);
            setAbierto(true);
          }}
          className={BOTON_PRIMARIO}
        >
          <Upload className="h-4 w-4" strokeWidth={1.75} />
          Importar clientes
        </button>
      }
    >
      <div className="flex flex-col gap-4 p-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 px-3 py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Tiendas
            </p>
            <p className={cn(NUM_CLASS, "text-2xl font-bold text-blue-700 dark:text-blue-300")}>
              {fmtEntero.format(clientes.total)}
            </p>
          </div>
          <div
            className={cn(
              "rounded-lg border px-3 py-2.5",
              clientes.sinCanal > 0
                ? "border-amber-500/30 bg-amber-500/5"
                : "border-emerald-500/30 bg-emerald-500/5"
            )}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Sin canal
            </p>
            <p
              className={cn(
                NUM_CLASS,
                "text-2xl font-bold",
                clientes.sinCanal > 0
                  ? "text-amber-700 dark:text-amber-300"
                  : "text-emerald-700 dark:text-emerald-300"
              )}
            >
              {fmtEntero.format(clientes.sinCanal)}
            </p>
          </div>
        </div>

        {clientes.canales.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin canales cargados.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border/60 rounded-lg border border-border">
            {clientes.canales.map((c) => (
              <li key={c.canal} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="truncate font-medium text-foreground">{c.canal}</span>
                <span className={cn(NUM_CLASS, "font-semibold text-blue-700 dark:text-blue-300")}>
                  {fmtEntero.format(c.tiendas)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ImportarTablaDialog
        key={`clientes-${aperturas}`}
        abierto={abierto}
        onCerrar={() => setAbierto(false)}
        titulo="Importar clientes"
        descripcion="Columnas: codigo (o código tienda / tienda), nombre (o cliente / razón social) y canal. Las demás del maestro del WMS son opcionales."
        acento="blue"
        advertencia={
          <strong>Agrega solo los clientes nuevos. Los que ya existen no se modifican ni se borran.</strong>
        }
        alias={ALIAS_CLIENTES}
        requeridas={REQUERIDAS_CLIENTES}
        columnasVista={VISTA_CLIENTES}
        maxFilas={MAX_FILAS_CLIENTES}
        schema={ClienteImportSchema}
        ejemplo={"Código Tienda\tNombre\tCanal\n00123\tTienda Centro\tPropios"}
        pendiente={importar.isPending}
        errorServidor={importar.error?.message ?? null}
        onImportar={(filas) =>
          importar.mutate(
            { filas },
            {
              onSuccess: (r) => {
                setAbierto(false);
                notificar({ tono: "emerald", contenido: <ResultadoEscritura r={r} /> });
              },
            }
          )
        }
      />
    </Tarjeta>
  );
}

/* ---------------- Grupos ---------------- */

function SeccionGrupos({
  grupos,
  notificar,
}: {
  grupos: MaestrosResumenResponse["grupos"];
  notificar: Notificar;
}) {
  const importar = useImportarGrupos();
  const [abierto, setAbierto] = useState(false);
  const [aperturas, setAperturas] = useState(0);

  const ordenados = useMemo(
    () =>
      [...grupos].sort(
        (a, b) =>
          (a.diaDespacho ?? 99) - (b.diaDespacho ?? 99) || a.nombre.localeCompare(b.nombre, "es")
      ),
    [grupos]
  );

  return (
    <Tarjeta
      tono="violet"
      icono={UsersRound}
      titulo="Grupos de clientes"
      subtitulo={
        <>
          <span className={NUM_CLASS}>{fmtEntero.format(grupos.length)}</span> grupos de despacho
        </>
      }
      accion={
        <button
          type="button"
          onClick={() => {
            importar.reset();
            setAperturas((n) => n + 1);
            setAbierto(true);
          }}
          className={BOTON_PRIMARIO}
        >
          <Upload className="h-4 w-4" strokeWidth={1.75} />
          Importar grupos
        </button>
      }
    >
      {ordenados.length === 0 ? (
        <Vacio texto="Todavía no hay grupos. Importalos con “Importar grupos”." />
      ) : (
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className={THEAD_TR}>
                <th scope="col" className={TH}>Grupo</th>
                <th scope="col" className={TH}>Día</th>
                <th scope="col" className={cn(TH, "text-right")}>Miembros</th>
              </tr>
            </thead>
            <tbody>
              {ordenados.map((g) => (
                <tr key={g.id} className={TBODY_TR}>
                  <td className="px-4 py-2.5 font-medium text-foreground">{g.nombre}</td>
                  <td className="px-4 py-2.5">
                    {g.diaDespacho !== null ? (
                      <span
                        className={cn(
                          "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold",
                          TONOS.violet.chip
                        )}
                      >
                        {DIAS[g.diaDespacho] ?? "—"}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className={cn(NUM_CLASS, "px-4 py-2.5 text-right font-semibold text-foreground")}>
                    {fmtEntero.format(g.miembros)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ImportarTablaDialog
        key={`grupos-${aperturas}`}
        abierto={abierto}
        onCerrar={() => setAbierto(false)}
        titulo="Importar grupos de clientes"
        descripcion="Una fila por membresía: grupo y código de cliente. Un código puede estar en varios grupos."
        acento="violet"
        advertencia={
          <strong>
            Agrega solo las membresías nuevas (y los grupos nuevos). Lo que ya existe no se modifica
            ni se borra.
          </strong>
        }
        alias={ALIAS_GRUPOS}
        requeridas={REQUERIDAS_GRUPOS}
        columnasVista={VISTA_GRUPOS}
        maxFilas={MAX_FILAS_GRUPOS}
        schema={MiembroGrupoImportSchema}
        ejemplo={"Grupo\tCódigo Cliente\nLunes Propios\t00123"}
        pendiente={importar.isPending}
        errorServidor={importar.error?.message ?? null}
        onImportar={(filas) =>
          importar.mutate(
            { filas },
            {
              onSuccess: (r) => {
                setAbierto(false);
                notificar({ tono: "emerald", contenido: <ResultadoEscritura r={r} /> });
              },
            }
          )
        }
      />
    </Tarjeta>
  );
}

/* ---------------- REMA manual ---------------- */

function SeccionRema({
  rema,
  notificar,
}: {
  rema: MaestrosResumenResponse["rema"];
  notificar: Notificar;
}) {
  const agregar = useAgregarRema();
  const quitar = useQuitarRema();
  const [pedido, setPedido] = useState("");
  const [nota, setNota] = useState("");
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const [aQuitar, setAQuitar] = useState<string | null>(null);

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorLocal(null);
    agregar.reset();
    const parsed = AgregarRemaInputSchema.safeParse({
      pedido,
      nota: nota.trim() === "" ? null : nota,
    });
    if (!parsed.success) {
      setErrorLocal(parsed.error.issues[0]?.message ?? "Revisá los datos.");
      return;
    }
    agregar.mutate(parsed.data, {
      onSuccess: (r) => {
        setPedido("");
        setNota("");
        notificar({ tono: "emerald", contenido: <ResultadoEscritura r={r} /> });
      },
    });
  }

  const error = errorLocal ?? agregar.error?.message ?? null;

  return (
    <Tarjeta
      tono="amber"
      icono={Boxes}
      titulo="Pedidos REMA manuales"
      subtitulo="Se tratan como REMA aunque el nombre del pedido no lo diga."
    >
      <form onSubmit={enviar} noValidate className="flex flex-col gap-2 border-b border-border p-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex w-40 flex-col gap-1.5">
            <label htmlFor="rema-pedido" className="text-xs font-medium text-foreground">
              N° de pedido
            </label>
            <input
              id="rema-pedido"
              value={pedido}
              onChange={(e) => setPedido(e.target.value)}
              maxLength={50}
              spellCheck={false}
              disabled={agregar.isPending}
              className={cn(INPUT_CLASS, NUM_CLASS)}
            />
          </div>
          <div className="flex min-w-48 flex-1 flex-col gap-1.5">
            <label htmlFor="rema-nota" className="text-xs font-medium text-foreground">
              Nota <span className="font-normal text-muted-foreground">(opcional)</span>
            </label>
            <input
              id="rema-nota"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              maxLength={300}
              disabled={agregar.isPending}
              className={INPUT_CLASS}
            />
          </div>
          <button
            type="submit"
            disabled={agregar.isPending}
            aria-busy={agregar.isPending}
            className={cn(BOTON_PRIMARIO, "h-10")}
          >
            {agregar.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <Plus className="h-4 w-4" strokeWidth={1.75} />
            )}
            Agregar
          </button>
        </div>
        {error && (
          <Aviso tono="rose" role="alert">
            {error}
          </Aviso>
        )}
      </form>

      {rema.length === 0 ? (
        <Vacio texto="No hay pedidos marcados como REMA a mano." />
      ) : (
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className={THEAD_TR}>
                <th scope="col" className={TH}>Pedido</th>
                <th scope="col" className={TH}>Nota</th>
                <th scope="col" className={TH}>Cargado</th>
                <th scope="col" className={cn(TH, "text-right")}>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rema.map((r) => (
                <tr key={r.pedido} className={TBODY_TR}>
                  <td className={cn(NUM_CLASS, "px-4 py-2.5 font-semibold text-amber-700 dark:text-amber-300")}>
                    {r.pedido}
                  </td>
                  <td className="max-w-[220px] truncate px-4 py-2.5 text-foreground" title={r.nota ?? undefined}>
                    {r.nota ?? <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-muted-foreground">
                    <span className="block truncate">{r.creadoPorEmail ?? "—"}</span>
                    <span className={NUM_CLASS}>{fmtIso(r.creadoEn)}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        quitar.reset();
                        setAQuitar(r.pedido);
                      }}
                      className={BOTON_QUITAR}
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Quitar
                      <span className="sr-only"> {r.pedido}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Confirmacion
        abierto={aQuitar !== null}
        titulo={`Quitar ${aQuitar ?? "pedido"} de REMA`}
        mensaje={
          <>
            El pedido vuelve a clasificarse según su nombre.
            {quitar.isError && (
              <Aviso tono="rose" role="alert" className="mt-3">
                {quitar.error.message}
              </Aviso>
            )}
          </>
        }
        textoConfirmar="Quitar"
        pendiente={quitar.isPending}
        onCancelar={() => setAQuitar(null)}
        onConfirmar={() => {
          if (aQuitar === null) return;
          quitar.mutate(aQuitar, {
            onSuccess: (r) => {
              setAQuitar(null);
              notificar({ tono: "emerald", contenido: <ResultadoEscritura r={r} /> });
            },
          });
        }}
      />
    </Tarjeta>
  );
}

/* ---------------- Asignaciones ---------------- */

function SeccionAsignaciones({
  asignaciones,
  grupos,
  notificar,
}: {
  asignaciones: MaestrosResumenResponse["asignaciones"];
  grupos: MaestrosResumenResponse["grupos"];
  notificar: Notificar;
}) {
  const asignar = useAsignarGrupo();
  const quitar = useQuitarAsignacion();
  const [pedido, setPedido] = useState("");
  const [grupoId, setGrupoId] = useState("");
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const [aQuitar, setAQuitar] = useState<string | null>(null);

  const opciones = useMemo(
    () => [...grupos].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    [grupos]
  );
  const sinGrupos = opciones.length === 0;

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorLocal(null);
    asignar.reset();
    const parsed = AsignarGrupoInputSchema.safeParse({ pedido, grupoId });
    if (!parsed.success) {
      setErrorLocal(parsed.error.issues[0]?.message ?? "Revisá los datos.");
      return;
    }
    asignar.mutate(parsed.data, {
      onSuccess: (r) => {
        setPedido("");
        notificar({ tono: "emerald", contenido: <ResultadoEscritura r={r} /> });
      },
    });
  }

  const error = errorLocal ?? asignar.error?.message ?? null;

  return (
    <Tarjeta
      tono="emerald"
      icono={GitMerge}
      titulo="Asignación pedido → grupo"
      subtitulo="Gana sobre el grupo que sale de la tienda."
    >
      <form onSubmit={enviar} noValidate className="flex flex-col gap-2 border-b border-border p-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex w-40 flex-col gap-1.5">
            <label htmlFor="asig-pedido" className="text-xs font-medium text-foreground">
              N° de pedido
            </label>
            <input
              id="asig-pedido"
              value={pedido}
              onChange={(e) => setPedido(e.target.value)}
              maxLength={50}
              spellCheck={false}
              disabled={asignar.isPending || sinGrupos}
              className={cn(INPUT_CLASS, NUM_CLASS)}
            />
          </div>
          <div className="flex min-w-48 flex-1 flex-col gap-1.5">
            <label htmlFor="asig-grupo" className="text-xs font-medium text-foreground">
              Grupo
            </label>
            <select
              id="asig-grupo"
              value={grupoId}
              onChange={(e) => setGrupoId(e.target.value)}
              disabled={asignar.isPending || sinGrupos}
              className={INPUT_CLASS}
            >
              <option value="">{sinGrupos ? "Primero importá grupos" : "Elegí un grupo…"}</option>
              {opciones.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nombre}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={asignar.isPending || sinGrupos}
            aria-busy={asignar.isPending}
            className={cn(BOTON_PRIMARIO, "h-10")}
          >
            {asignar.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <Plus className="h-4 w-4" strokeWidth={1.75} />
            )}
            Asignar
          </button>
        </div>
        {error && (
          <Aviso tono="rose" role="alert">
            {error}
          </Aviso>
        )}
      </form>

      {asignaciones.length === 0 ? (
        <Vacio texto="No hay asignaciones manuales." />
      ) : (
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className={THEAD_TR}>
                <th scope="col" className={TH}>Pedido</th>
                <th scope="col" className={TH}>Grupo</th>
                <th scope="col" className={TH}>Cargado</th>
                <th scope="col" className={cn(TH, "text-right")}>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {asignaciones.map((a) => (
                <tr key={a.pedido} className={TBODY_TR}>
                  <td className={cn(NUM_CLASS, "px-4 py-2.5 font-semibold text-emerald-700 dark:text-emerald-300")}>
                    {a.pedido}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold",
                        TONOS.violet.chip
                      )}
                    >
                      {a.grupoNombre}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-muted-foreground">
                    <span className="block truncate">{a.creadoPorEmail ?? "—"}</span>
                    <span className={NUM_CLASS}>{fmtIso(a.creadoEn)}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        quitar.reset();
                        setAQuitar(a.pedido);
                      }}
                      className={BOTON_QUITAR}
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Quitar
                      <span className="sr-only"> {a.pedido}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Confirmacion
        abierto={aQuitar !== null}
        titulo={`Quitar asignación de ${aQuitar ?? "pedido"}`}
        mensaje={
          <>
            El pedido vuelve a tomar el grupo que sale de su tienda.
            {quitar.isError && (
              <Aviso tono="rose" role="alert" className="mt-3">
                {quitar.error.message}
              </Aviso>
            )}
          </>
        }
        textoConfirmar="Quitar"
        pendiente={quitar.isPending}
        onCancelar={() => setAQuitar(null)}
        onConfirmar={() => {
          if (aQuitar === null) return;
          quitar.mutate(aQuitar, {
            onSuccess: (r) => {
              setAQuitar(null);
              notificar({ tono: "emerald", contenido: <ResultadoEscritura r={r} /> });
            },
          });
        }}
      />
    </Tarjeta>
  );
}
