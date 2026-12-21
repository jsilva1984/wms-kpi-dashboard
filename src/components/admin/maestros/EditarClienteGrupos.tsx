"use client";

import { useId, useMemo, useState } from "react";
import { Loader2, RotateCw, Save, Search, Trash2, UserPen } from "lucide-react";
import {
  Aviso,
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  Confirmacion,
  Dialogo,
  INPUT_CLASS,
  NUM_CLASS,
} from "@/components/admin/primitivas";
import { useFijarGruposClientes } from "@/hooks/queries/useMaestros";
import { useTemporales } from "@/hooks/queries/useTemporales";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MaestrosEscrituraResponse } from "@/schemas/maestros/maestros";
import type { ClienteBase } from "@/schemas/maestros/temporales";

/* ---------------- Estilos ---------------- */

const PILL = "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold";
const PILL_VERDE = "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
const PILL_ROSA = "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300";
const PILL_VIOLETA = "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300";

const BOTON_CHICO =
  "inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors duration-150 ease-out hover:border-blue-500/40 hover:bg-blue-500/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60";
const BOTON_QUITAR =
  "inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/5 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition-colors duration-150 ease-out hover:bg-rose-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60 dark:text-rose-300";

const TH = "px-3 py-2.5";
const THEAD_TR =
  "border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground";
const TBODY_TR =
  "border-b border-border/60 transition-colors duration-150 ease-out last:border-b-0 hover:bg-violet-500/5";

/** Máximo de filas que se dibujan en la lista de miembros (el filtro afina el resto). */
const MAX_FILAS_VISIBLES = 300;

/* ---------------- Helpers ---------------- */

function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function CargandoBase() {
  return (
    <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin text-violet-600 dark:text-violet-400" strokeWidth={1.75} />
      Cargando clientes y grupos…
    </div>
  );
}

function ErrorBase({ mensaje, onReintentar }: { mensaje: string; onReintentar: () => void }) {
  return (
    <Aviso tono="rose" role="alert">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>No se pudieron cargar los clientes: {mensaje}</span>
        <button type="button" onClick={onReintentar} className={cn(BOTON_SECUNDARIO, "h-8")}>
          <RotateCw className="h-4 w-4" strokeWidth={1.75} />
          Reintentar
        </button>
      </div>
    </Aviso>
  );
}

/* ---------------- Editar grupos de un cliente ---------------- */

/**
 * Fija los grupos base de UN cliente (agrega los marcados que falten y quita los desmarcados).
 * `onGuardado` recibe la respuesta del servidor: el padre cierra el diálogo y notifica.
 * Remontar con `key` en cada apertura para reiniciar el estado.
 */
export function EditarClienteGruposDialog({
  abierto,
  onCerrar,
  onGuardado,
  codigoInicial,
}: {
  abierto: boolean;
  onCerrar: () => void;
  onGuardado: (r: MaestrosEscrituraResponse) => void;
  codigoInicial?: string;
}) {
  const datos = useTemporales();
  const fijar = useFijarGruposClientes();
  const [codigo, setCodigo] = useState(codigoInicial ?? "");
  // null = sin tocar: se usan los grupos actuales del cliente.
  const [editados, setEditados] = useState<ReadonlySet<string> | null>(null);
  const inputId = useId();
  const listaId = useId();

  const porCodigo = useMemo(() => {
    const m = new Map<string, ClienteBase>();
    for (const c of datos.data?.base ?? []) m.set(c.codigoCliente, c);
    return m;
  }, [datos.data]);

  const codigoLimpio = codigo.trim();
  const cliente = codigoLimpio === "" ? null : (porCodigo.get(codigoLimpio) ?? null);
  const actuales = useMemo(() => new Set(cliente?.grupos ?? []), [cliente]);
  const marcados: ReadonlySet<string> = editados ?? actuales;

  // Grupos base + cualquier grupo del cliente que no figure en la lista (por las dudas).
  const opciones = useMemo(() => {
    const todos = [...(datos.data?.grupos ?? [])];
    for (const g of cliente?.grupos ?? []) if (!todos.includes(g)) todos.push(g);
    return todos.sort((a, b) => a.localeCompare(b, "es"));
  }, [datos.data, cliente]);

  const seAgrega = opciones.filter((g) => marcados.has(g) && !actuales.has(g));
  const seQuita = opciones.filter((g) => !marcados.has(g) && actuales.has(g));
  const hayCambios = seAgrega.length > 0 || seQuita.length > 0;
  const pendiente = fijar.isPending;

  function alternar(g: string, valor: boolean) {
    const n = new Set(marcados);
    if (valor) n.add(g);
    else n.delete(g);
    setEditados(n);
  }

  function guardar() {
    if (codigoLimpio === "" || !hayCambios) return;
    fijar.mutate(
      { clientes: [{ codigo_cliente: codigoLimpio, grupos: opciones.filter((g) => marcados.has(g)) }] },
      { onSuccess: (r) => onGuardado(r) }
    );
  }

  return (
    <Dialogo
      abierto={abierto}
      onCerrar={onCerrar}
      titulo="Editar grupos de un cliente"
      descripcion="Marcá los grupos en los que tiene que quedar el cliente. Los desmarcados se le quitan."
      acento="violet"
      bloqueado={pendiente}
    >
      {datos.isPending ? (
        <CargandoBase />
      ) : datos.isError ? (
        <ErrorBase mensaje={datos.error.message} onReintentar={() => void datos.refetch()} />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={inputId} className="text-xs font-medium text-foreground">
              Código de cliente
            </label>
            <input
              id={inputId}
              list={listaId}
              value={codigo}
              onChange={(e) => {
                setCodigo(e.target.value);
                setEditados(null);
              }}
              maxLength={50}
              spellCheck={false}
              autoComplete="off"
              disabled={pendiente}
              placeholder="Ej. 00123"
              className={cn(INPUT_CLASS, NUM_CLASS)}
            />
            <datalist id={listaId}>
              {datos.data.base.map((c) => (
                <option key={c.codigoCliente} value={c.codigoCliente}>
                  {c.clienteNombre ?? ""}
                </option>
              ))}
            </datalist>
            {codigoLimpio !== "" &&
              (cliente ? (
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{cliente.clienteNombre ?? "Sin nombre"}</span>
                  <span>·</span>
                  {cliente.grupos.length === 0 ? (
                    <span>sin grupo</span>
                  ) : (
                    cliente.grupos.map((g) => (
                      <span key={g} className={cn(PILL, PILL_VIOLETA)}>
                        {g}
                      </span>
                    ))
                  )}
                </div>
              ) : (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  No está en ningún grupo base: se lo agrega a los grupos que marques.
                </p>
              ))}
          </div>

          <fieldset className="flex flex-col gap-2" disabled={pendiente || codigoLimpio === ""}>
            <legend className="mb-1.5 text-xs font-medium text-foreground">
              Grupos{" "}
              <span className="font-normal text-muted-foreground">
                (<span className={NUM_CLASS}>{fmtEntero.format(marcados.size)}</span> marcados)
              </span>
            </legend>
            {opciones.length === 0 ? (
              <p className="text-sm text-muted-foreground">Todavía no hay grupos. Importalos primero.</p>
            ) : (
              <div className="grid max-h-64 grid-cols-1 gap-1 overflow-auto rounded-lg border border-border p-2 sm:grid-cols-2">
                {opciones.map((g) => {
                  const marcado = marcados.has(g);
                  return (
                    <label
                      key={g}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors duration-150 ease-out hover:bg-violet-500/5",
                        marcado && "bg-violet-500/10 font-medium text-violet-800 dark:text-violet-200"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={marcado}
                        onChange={(e) => alternar(g, e.target.checked)}
                        className="h-4 w-4 shrink-0 cursor-pointer rounded accent-violet-600 disabled:cursor-not-allowed"
                      />
                      <span className="truncate" title={g}>
                        {g}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </fieldset>

          {hayCambios && (
            <div className="flex flex-col gap-1.5 text-xs">
              {seAgrega.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-foreground">Se agrega a:</span>
                  {seAgrega.map((g) => (
                    <span key={g} className={cn(PILL, PILL_VERDE)}>
                      {g}
                    </span>
                  ))}
                </div>
              )}
              {seQuita.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-foreground">Se quita de:</span>
                  {seQuita.map((g) => (
                    <span key={g} className={cn(PILL, PILL_ROSA)}>
                      {g}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {codigoLimpio !== "" && marcados.size === 0 && actuales.size > 0 && (
            <Aviso tono="amber">El cliente queda sin grupo: sus pedidos no van a tener grupo de cliente.</Aviso>
          )}

          <p className="text-xs text-muted-foreground">
            Si el cliente está en el grupo temporal activo, mientras esté vigente manda el grupo del temporal.
          </p>

          {fijar.isError && (
            <Aviso tono="rose" role="alert">
              {fijar.error.message}
            </Aviso>
          )}
        </div>
      )}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCerrar} disabled={pendiente} className={BOTON_SECUNDARIO}>
          Cancelar
        </button>
        <button
          type="button"
          onClick={guardar}
          disabled={pendiente || !datos.isSuccess || codigoLimpio === "" || !hayCambios}
          aria-busy={pendiente}
          className={BOTON_PRIMARIO}
        >
          {pendiente ? (
            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <Save className="h-4 w-4" strokeWidth={1.75} />
          )}
          Guardar
        </button>
      </div>
    </Dialogo>
  );
}

/* ---------------- Miembros de un grupo ---------------- */

/**
 * Lista los clientes de un grupo base, con "Editar" (el padre abre EditarClienteGruposDialog) y
 * "Quitar" (lo saca solo de este grupo). `grupo = null` → cerrado.
 * `onGuardado` recibe la respuesta del servidor tras quitar: el padre notifica.
 */
export function MiembrosGrupoDialog({
  grupo,
  onCerrar,
  onEditar,
  onGuardado,
}: {
  grupo: string | null;
  onCerrar: () => void;
  onEditar: (codigo: string) => void;
  onGuardado: (r: MaestrosEscrituraResponse) => void;
}) {
  const datos = useTemporales();
  const fijar = useFijarGruposClientes();
  const [filtro, setFiltro] = useState("");
  const [aQuitar, setAQuitar] = useState<ClienteBase | null>(null);

  const miembros = useMemo(() => {
    if (grupo === null) return [];
    return (datos.data?.base ?? [])
      .filter((c) => c.grupos.includes(grupo))
      .sort((a, b) => a.codigoCliente.localeCompare(b.codigoCliente, "es", { numeric: true }));
  }, [datos.data, grupo]);

  const filtrados = useMemo(() => {
    const f = normalizar(filtro);
    if (f === "") return miembros;
    return miembros.filter(
      (c) => normalizar(c.codigoCliente).includes(f) || normalizar(c.clienteNombre ?? "").includes(f)
    );
  }, [miembros, filtro]);

  const visibles = filtrados.slice(0, MAX_FILAS_VISIBLES);

  function confirmarQuitar() {
    if (aQuitar === null || grupo === null) return;
    fijar.mutate(
      {
        clientes: [
          { codigo_cliente: aQuitar.codigoCliente, grupos: aQuitar.grupos.filter((g) => g !== grupo) },
        ],
      },
      {
        onSuccess: (r) => {
          setAQuitar(null);
          onGuardado(r);
        },
      }
    );
  }

  return (
    <>
      <Dialogo
        abierto={grupo !== null}
        onCerrar={onCerrar}
        titulo={grupo ?? "Grupo"}
        descripcion="Clientes del grupo en el maestro base."
        acento="violet"
        ancho="3xl"
        bloqueado={fijar.isPending}
      >
        {datos.isPending ? (
          <CargandoBase />
        ) : datos.isError ? (
          <ErrorBase mensaje={datos.error.message} onReintentar={() => void datos.refetch()} />
        ) : miembros.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
            Este grupo no tiene clientes.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-foreground">
                <span className={cn(NUM_CLASS, "font-semibold text-violet-700 dark:text-violet-300")}>
                  {fmtEntero.format(miembros.length)}
                </span>{" "}
                {miembros.length === 1 ? "cliente" : "clientes"}
                {filtro.trim() !== "" && (
                  <span className="font-normal text-muted-foreground">
                    {" "}· <span className={NUM_CLASS}>{fmtEntero.format(filtrados.length)}</span> con el filtro
                  </span>
                )}
              </p>
              <div className="relative w-64">
                <Search
                  aria-hidden
                  className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  strokeWidth={1.75}
                />
                <input
                  value={filtro}
                  onChange={(e) => setFiltro(e.target.value)}
                  placeholder="Buscar por código o nombre…"
                  aria-label="Buscar cliente en el grupo"
                  spellCheck={false}
                  className={cn(INPUT_CLASS, "h-8 pl-8")}
                />
              </div>
            </div>

            {filtrados.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                Ningún cliente coincide con la búsqueda.
              </p>
            ) : (
              <div className="max-h-[420px] overflow-auto rounded-lg border border-border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className={THEAD_TR}>
                      <th scope="col" className={TH}>Código</th>
                      <th scope="col" className={TH}>Cliente</th>
                      <th scope="col" className={TH}>Otros grupos</th>
                      <th scope="col" className={cn(TH, "text-right")}>
                        <span className="sr-only">Acciones</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibles.map((c) => {
                      const otros = c.grupos.filter((g) => g !== grupo);
                      return (
                        <tr key={c.codigoCliente} className={TBODY_TR}>
                          <td
                            className={cn(
                              NUM_CLASS,
                              "whitespace-nowrap px-3 py-2 font-semibold text-violet-700 dark:text-violet-300"
                            )}
                          >
                            {c.codigoCliente}
                          </td>
                          <td className="max-w-[220px] truncate px-3 py-2 text-foreground" title={c.clienteNombre ?? undefined}>
                            {c.clienteNombre ?? <span className="text-muted-foreground">—</span>}
                          </td>
                          <td className="px-3 py-2">
                            {otros.length === 0 ? (
                              <span className="text-muted-foreground">—</span>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {otros.map((g) => (
                                  <span key={g} className={cn(PILL, PILL_VIOLETA)}>
                                    {g}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => onEditar(c.codigoCliente)}
                                disabled={fijar.isPending}
                                className={BOTON_CHICO}
                              >
                                <UserPen className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" strokeWidth={1.75} />
                                Editar
                                <span className="sr-only"> {c.codigoCliente}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  fijar.reset();
                                  setAQuitar(c);
                                }}
                                disabled={fijar.isPending}
                                className={BOTON_QUITAR}
                              >
                                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                                Quitar
                                <span className="sr-only"> {c.codigoCliente}</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {filtrados.length > MAX_FILAS_VISIBLES && (
              <p className="text-xs text-muted-foreground">
                Se muestran <span className={NUM_CLASS}>{fmtEntero.format(MAX_FILAS_VISIBLES)}</span> de{" "}
                <span className={NUM_CLASS}>{fmtEntero.format(filtrados.length)}</span>. Usá la búsqueda para
                encontrar el resto.
              </p>
            )}
          </div>
        )}

        <div className="flex justify-end">
          <button type="button" onClick={onCerrar} disabled={fijar.isPending} className={BOTON_SECUNDARIO}>
            Cerrar
          </button>
        </div>
      </Dialogo>

      <Confirmacion
        abierto={aQuitar !== null}
        titulo={`Quitar de ${grupo ?? "grupo"}`}
        mensaje={
          <>
            ¿Quitar a{" "}
            <span className={cn(NUM_CLASS, "font-semibold text-foreground")}>{aQuitar?.codigoCliente}</span>
            {aQuitar?.clienteNombre ? <> {aQuitar.clienteNombre}</> : null} de{" "}
            <span className="font-semibold text-foreground">{grupo}</span>?
            {aQuitar !== null && aQuitar.grupos.length <= 1 && (
              <Aviso tono="amber" className="mt-3">
                El cliente queda sin grupo: sus pedidos no van a tener grupo de cliente.
              </Aviso>
            )}
            {fijar.isError && (
              <Aviso tono="rose" role="alert" className="mt-3">
                {fijar.error.message}
              </Aviso>
            )}
          </>
        }
        textoConfirmar="Quitar"
        pendiente={fijar.isPending}
        onCancelar={() => {
          if (!fijar.isPending) setAQuitar(null);
        }}
        onConfirmar={confirmarQuitar}
      />
    </>
  );
}
