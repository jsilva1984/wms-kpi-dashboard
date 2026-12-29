"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Eraser,
  Info,
  Loader2,
  RotateCw,
  Save,
  ShieldCheck,
  Undo2,
  UserRound,
  Wand2,
} from "lucide-react";
import { colorDeMarca } from "@/components/auth/marca-color";
import { GRUPOS_PERMISOS, MODULO_ESTILO } from "@/components/admin/modulo-permisos";
import { MatrizPermisosSkeleton } from "@/components/admin/MatrizPermisosSkeleton";
import {
  Aviso,
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  CheckboxTri,
  Confirmacion,
  INPUT_CLASS,
  NUM_CLASS,
  Switch,
  type EstadoTri,
} from "@/components/admin/primitivas";
import {
  codigoDeError,
  useActualizarUsuario,
  useAplicarPermisos,
  useMarcasAdmin,
  usePlantillasPermisos,
  useUsuarioDetalle,
} from "@/hooks/queries/useAdmin";
import { useSesion } from "@/hooks/queries/useSesion";
import { fmtEntero } from "@/lib/format";
import {
  ETIQUETA_MODULO,
  ETIQUETA_PERMISO,
  ETIQUETA_PERMISO_CORTA,
} from "@/lib/permisos-etiquetas";
import { cambiosDePlantilla, claveCelda as clave, type Cambio } from "@/lib/admin/plantillas";
import { cn } from "@/lib/utils";
import type { MarcaAdmin } from "@/schemas/admin/admin";
import {
  PERMISOS,
  type Permiso,
  type PermisoOtorgado,
} from "@/schemas/auth/permisos";

const INFO_ESPECIAL: Partial<Record<MarcaAdmin["tipo"], string>> = {
  sin_marca: "Sin marca: procesos de Producción sin SKU",
  sin_seller: "Sin seller: cuarentena, solo admin",
};

const ORDEN_TIPO: Record<MarcaAdmin["tipo"], number> = { seller: 0, sin_marca: 1, sin_seller: 2 };

/* ---------------- Borrador ---------------- */

type Celda = PermisoOtorgado;

function estadoTri(marcadas: number, total: number): EstadoTri {
  if (total === 0 || marcadas === 0) return "ninguno";
  return marcadas === total ? "todos" : "algunos";
}

/* ---------------- Componente ---------------- */

export interface MatrizPermisosProps {
  userId: string;
}

export function MatrizPermisos({ userId }: MatrizPermisosProps) {
  const detalle = useUsuarioDetalle(userId);
  const marcas = useMarcasAdmin();
  const plantillas = usePlantillasPermisos();
  const { data: sesion } = useSesion();
  const aplicar = useAplicarPermisos(userId);
  const actualizar = useActualizarUsuario(userId);

  /** Cambios respecto del servidor (solo celdas que difieren). */
  const [cambios, setCambios] = useState<Map<string, Cambio>>(() => new Map());
  const [confirmarQuitarAdmin, setConfirmarQuitarAdmin] = useState(false);
  const [guardado, setGuardado] = useState(false);
  const [plantillaId, setPlantillaId] = useState("");
  const [destino, setDestino] = useState<Set<string>>(() => new Set());
  const [reemplazar, setReemplazar] = useState(false);

  const servidor = useMemo(
    () => new Set((detalle.data?.permisos ?? []).map((p) => clave(p.marcaId, p.permiso))),
    [detalle.data]
  );

  const columnas = useMemo(
    () =>
      (marcas.data ?? [])
        .filter((m) => m.activa)
        .sort(
          (a, b) => ORDEN_TIPO[a.tipo] - ORDEN_TIPO[b.tipo] || a.nombre.localeCompare(b.nombre, "es")
        ),
    [marcas.data]
  );
  /** Columnas alcanzadas por toggles masivos (fila / grupo): "Sin seller" queda afuera. */
  const columnasMasivas = useMemo(
    () => columnas.filter((m) => m.tipo !== "sin_seller"),
    [columnas]
  );

  const valor = useCallback(
    (marcaId: string, permiso: Permiso): boolean => {
      const c = cambios.get(clave(marcaId, permiso));
      return c ? c.valor : servidor.has(clave(marcaId, permiso));
    },
    [cambios, servidor]
  );

  const setCeldas = useCallback(
    (celdas: readonly Celda[], nuevo: boolean) => {
      setGuardado(false);
      setCambios((prev) => {
        const sig = new Map(prev);
        for (const { marcaId, permiso } of celdas) {
          const k = clave(marcaId, permiso);
          if (servidor.has(k) === nuevo) sig.delete(k);
          else sig.set(k, { marcaId, permiso, valor: nuevo });
        }
        return sig;
      });
    },
    [servidor]
  );

  const contar = (celdas: readonly Celda[]) =>
    celdas.reduce((n, c) => n + (valor(c.marcaId, c.permiso) ? 1 : 0), 0);

  const celdasDe = (permisos: readonly Permiso[], cols: readonly MarcaAdmin[]): Celda[] =>
    permisos.flatMap((permiso) => cols.map((m) => ({ marcaId: m.id, permiso })));

  const otorgar = useMemo(
    () =>
      [...cambios.values()]
        .filter((c) => c.valor)
        .map(({ marcaId, permiso }) => ({ marcaId, permiso })),
    [cambios]
  );
  const revocar = useMemo(
    () =>
      [...cambios.values()]
        .filter((c) => !c.valor)
        .map(({ marcaId, permiso }) => ({ marcaId, permiso })),
    [cambios]
  );
  const hayCambios = cambios.size > 0;

  /* Aviso al salir con cambios sin guardar (recarga/cierre y links internos). */
  useEffect(() => {
    if (!hayCambios) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (!(a instanceof HTMLAnchorElement) || a.target === "_blank") return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      if (!window.confirm("Tenés cambios sin guardar en los permisos. ¿Salir igual?")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [hayCambios]);

  useEffect(() => {
    if (!guardado) return;
    const t = window.setTimeout(() => setGuardado(false), 5000);
    return () => window.clearTimeout(t);
  }, [guardado]);

  /* ---------- Estados de carga / error ---------- */

  if (detalle.isPending || marcas.isPending) return <MatrizPermisosSkeleton />;

  if (detalle.isError) {
    const noEncontrado = codigoDeError(detalle.error) === "NO_ENCONTRADO";
    return (
      <div className="flex flex-col gap-4">
        <Aviso tono={noEncontrado ? "amber" : "rose"} role="alert">
          {noEncontrado ? "No encontramos este usuario." : detalle.error.message}
        </Aviso>
        <div className="flex gap-2">
          <Link href="/admin" className={BOTON_SECUNDARIO}>
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
            Volver a usuarios
          </Link>
          {!noEncontrado && (
            <button type="button" onClick={() => void detalle.refetch()} className={BOTON_SECUNDARIO}>
              <RotateCw className="h-4 w-4" strokeWidth={1.75} />
              Reintentar
            </button>
          )}
        </div>
      </div>
    );
  }

  if (marcas.isError) {
    return (
      <Aviso tono="rose" role="alert">
        No se pudieron cargar las marcas: {marcas.error.message}
      </Aviso>
    );
  }

  const usuario = detalle.data.usuario;
  const esPropio = sesion?.userId === usuario.userId;
  const ocupado = aplicar.isPending;
  const plantilla = plantillas.data?.find((p) => p.id === plantillaId) ?? null;
  const destinoActivo = columnas.filter((m) => destino.has(m.id));
  const totalOtorgados = PERMISOS.reduce(
    (n, p) => n + columnas.reduce((k, m) => k + (valor(m.id, p) ? 1 : 0), 0),
    0
  );

  function cambiarAdmin(nuevo: boolean) {
    actualizar.reset();
    if (!nuevo) {
      setConfirmarQuitarAdmin(true);
      return;
    }
    actualizar.mutate({ esAdmin: true });
  }

  function guardar() {
    aplicar.mutate(
      { otorgar, revocar },
      {
        onSuccess: () => {
          setCambios(new Map());
          setPlantillaId("");
          setGuardado(true);
        },
      }
    );
  }

  /** Con una plantilla elegida, el borrador es siempre el de esa plantilla en esas marcas. */
  function usarPlantilla(p: typeof plantilla, marcasDestino: Set<string>, quitarResto: boolean) {
    setPlantillaId(p?.id ?? "");
    setDestino(marcasDestino);
    setReemplazar(quitarResto);
    if (!p) return;
    setGuardado(false);
    aplicar.reset();
    setCambios(
      cambiosDePlantilla({
        permisos: p.permisos,
        marcaIds: columnas.filter((m) => marcasDestino.has(m.id)).map((m) => m.id),
        visibles: columnas.map((m) => m.id),
        actuales: servidor,
        quitarResto,
      })
    );
  }

  function elegirPlantilla(id: string) {
    const p = plantillas.data?.find((x) => x.id === id) ?? null;
    if (!p) {
      setCambios(new Map());
      usarPlantilla(null, new Set(), reemplazar);
      return;
    }
    usarPlantilla(p, p.marcaIds.length > 0 ? new Set(p.marcaIds) : destino, reemplazar);
  }

  function toggleDestino(id: string) {
    const sig = new Set(destino);
    if (sig.has(id)) sig.delete(id);
    else sig.add(id);
    usarPlantilla(plantilla, sig, reemplazar);
  }

  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/admin"
        className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-blue-700 transition-colors duration-150 ease-out hover:text-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-blue-300"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
        Volver a usuarios
      </Link>

      {/* ---------- Cabecera ---------- */}
      <section className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-blue-500 to-violet-500 text-white"
            >
              <UserRound className="h-5 w-5" strokeWidth={1.75} />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold tracking-tight text-foreground">
                {usuario.nombre ?? "Sin nombre"}
                {esPropio && (
                  <span className="ml-2 align-middle text-xs font-medium text-muted-foreground">
                    (vos)
                  </span>
                )}
              </h2>
              <p className="truncate text-sm text-muted-foreground">{usuario.email}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <div className="flex flex-col items-end leading-tight">
              <span className={cn(NUM_CLASS, "text-xl font-bold text-emerald-600 dark:text-emerald-400")}>
                {fmtEntero.format(totalOtorgados)}
              </span>
              <span className="text-[11px] font-medium text-muted-foreground">permisos (borrador)</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <ShieldCheck className="h-4 w-4 text-violet-600 dark:text-violet-400" strokeWidth={1.75} />
                Administrador
              </span>
              <span title={esPropio ? "No podés quitarte tu propio rol" : undefined}>
                <Switch
                  tono="violet"
                  etiqueta="Administrador"
                  activo={usuario.esAdmin}
                  onCambiar={cambiarAdmin}
                  disabled={esPropio || actualizar.isPending}
                  title={esPropio ? "No podés quitarte tu propio rol" : undefined}
                />
              </span>
              {actualizar.isPending && (
                <Loader2 className="h-4 w-4 animate-spin text-violet-500" strokeWidth={1.75} aria-label="Guardando rol" />
              )}
            </div>
          </div>
        </div>

        {actualizar.isError && (
          <Aviso tono="rose" role="alert" onCerrar={() => actualizar.reset()}>
            {actualizar.error.message}
          </Aviso>
        )}
        {usuario.esAdmin && (
          <Aviso tono="violet" role="status">
            Los administradores tienen acceso total a todas las marcas; los permisos de abajo se
            conservan pero no hacen falta.
          </Aviso>
        )}
        {guardado && (
          <Aviso tono="emerald" role="status" onCerrar={() => setGuardado(false)}>
            Permisos guardados.
          </Aviso>
        )}
      </section>

      {/* ---------- Plantillas ---------- */}
      <section
        aria-labelledby="plantillas-titulo"
        className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card p-5 shadow-xs"
      >
        <h3 id="plantillas-titulo" className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Wand2 className="h-4 w-4 text-blue-600 dark:text-blue-400" strokeWidth={1.75} />
          Asignar una plantilla
          <Link
            href="/admin/plantillas"
            className="ml-auto text-xs font-semibold text-blue-700 hover:underline dark:text-blue-300"
          >
            Administrar plantillas
          </Link>
        </h3>

        <div className="grid gap-4 lg:grid-cols-[minmax(220px,280px)_1fr]">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="plantilla" className="text-xs font-medium text-muted-foreground">
              Plantilla
            </label>
            <select
              id="plantilla"
              value={plantillaId}
              onChange={(e) => elegirPlantilla(e.target.value)}
              disabled={ocupado || !plantillas.data}
              className={cn(INPUT_CLASS, "cursor-pointer")}
            >
              <option value="">
                {plantillas.isPending ? "Cargando…" : "Elegí una plantilla"}
              </option>
              {plantillas.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre} ({p.permisos.length})
                </option>
              ))}
            </select>
            {plantilla?.descripcion && (
              <p className="text-xs text-muted-foreground">{plantilla.descripcion}</p>
            )}
            {plantillas.isError && (
              <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">
                {plantillas.error.message}{" "}
                <button type="button" onClick={() => void plantillas.refetch()} className="font-semibold underline">
                  Reintentar
                </button>
              </p>
            )}
          </div>

          <fieldset className="flex min-w-0 flex-col gap-1.5" disabled={ocupado}>
            <legend className="mb-1.5 flex w-full items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
              <span>
                Marcas destino{" "}
                <span className={cn(NUM_CLASS, "font-semibold text-blue-600 dark:text-blue-400")}>
                  ({destinoActivo.length})
                </span>
              </span>
              <span className="flex gap-3">
                <button
                  type="button"
                  onClick={() =>
                    usarPlantilla(plantilla, new Set(columnasMasivas.map((m) => m.id)), reemplazar)
                  }
                  className="font-semibold text-blue-700 hover:underline dark:text-blue-300"
                >
                  Todas
                </button>
                <button
                  type="button"
                  onClick={() => usarPlantilla(plantilla, new Set(), reemplazar)}
                  className="font-semibold text-muted-foreground hover:underline"
                >
                  Ninguna
                </button>
              </span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {columnas.map((m) => {
                const color = colorDeMarca(m);
                const sel = destino.has(m.id);
                return (
                  <label
                    key={m.id}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold text-foreground transition-colors duration-150 ease-out has-focus-visible:ring-2 has-focus-visible:ring-ring",
                      m.tipo !== "seller" && "opacity-75"
                    )}
                    style={{
                      borderColor: sel ? color : `${color}55`,
                      backgroundColor: sel ? `${color}26` : "transparent",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={sel}
                      onChange={() => toggleDestino(m.id)}
                      className="sr-only"
                    />
                    <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
                    {m.nombre}
                  </label>
                );
              })}
            </div>
          </fieldset>
        </div>

        <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            checked={reemplazar}
            disabled={ocupado}
            onChange={(e) => usarPlantilla(plantilla, destino, e.target.checked)}
            className="h-4 w-4 cursor-pointer accent-blue-500 disabled:cursor-not-allowed"
          />
          Quitar los permisos que no estén en la plantilla
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <p role="status" className="text-sm text-muted-foreground">
            {!plantilla
              ? "Elegí la plantilla y guardá."
              : destinoActivo.length === 0
                ? "Elegí en qué marcas darle estos permisos."
                : hayCambios
                  ? "Revisá los cambios marcados abajo y guardá."
                  : "El usuario ya tiene estos permisos."}
          </p>
          <button
            type="button"
            disabled={ocupado || destinoActivo.length === 0}
            onClick={() => {
              setPlantillaId("");
              setCeldas(celdasDe(PERMISOS, destinoActivo), false);
            }}
            className={cn(
              BOTON_SECUNDARIO,
              "border-rose-500/30 text-rose-700 hover:border-rose-500/50 hover:bg-rose-500/10 dark:text-rose-300"
            )}
          >
            <Eraser className="h-4 w-4" strokeWidth={1.75} />
            Quitar todo en estas marcas
          </button>
        </div>
      </section>

      {/* ---------- Matriz ---------- */}
      {columnas.length === 0 ? (
        <Aviso tono="amber" role="status">
          No hay marcas activas. Creá o activá una en{" "}
          <Link href="/admin/marcas" className="font-semibold underline">
            Marcas
          </Link>
          .
        </Aviso>
      ) : (
        <section
          aria-label="Matriz de permisos por marca"
          className="overflow-x-auto rounded-xl border border-border/70 border-t-2 border-t-rose-500 bg-card shadow-xs"
        >
          <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th
                  scope="col"
                  className="sticky left-0 z-20 min-w-[280px] border-b border-r border-border bg-card px-4 py-3 text-left align-bottom text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  Permiso
                </th>
                {columnas.map((m) => {
                  const color = colorDeMarca(m);
                  const info = INFO_ESPECIAL[m.tipo];
                  const celdas = celdasDe(PERMISOS, [m]);
                  const n = contar(celdas);
                  return (
                    <th
                      key={m.id}
                      scope="col"
                      className={cn(
                        "min-w-[104px] border-b border-border px-2 py-3 align-bottom",
                        info && "bg-muted/40"
                      )}
                    >
                      <div className="flex flex-col items-center gap-1.5">
                        <span
                          className={cn(
                            "flex max-w-[120px] items-center gap-1.5 text-xs font-semibold text-foreground",
                            info && "text-muted-foreground"
                          )}
                          title={m.nombre}
                        >
                          <span
                            aria-hidden
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: color }}
                          />
                          <span className="truncate">{m.nombre}</span>
                          {info && (
                            <span title={info} className="shrink-0 text-blue-600 dark:text-blue-400">
                              <Info className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                              <span className="sr-only">{info}</span>
                            </span>
                          )}
                        </span>
                        <span className={cn(NUM_CLASS, "text-[11px] text-muted-foreground")}>
                          {n}/{PERMISOS.length}
                        </span>
                        <CheckboxTri
                          estado={estadoTri(n, celdas.length)}
                          onCambiar={(v) => setCeldas(celdas, v)}
                          etiqueta={`Todos los permisos en marca ${m.nombre}`}
                          disabled={ocupado}
                          className="accent-blue-500"
                        />
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {GRUPOS_PERMISOS.map(({ modulo, permisos }) => {
                const estilo = MODULO_ESTILO[modulo];
                const celdasGrupo = celdasDe(permisos, columnasMasivas);
                return (
                  <Fragment key={modulo}>
                    <tr>
                      <th
                        scope="rowgroup"
                        className="sticky left-0 z-10 border-b border-r border-border bg-card p-0 text-left"
                      >
                        <div className={cn("flex items-center gap-2.5 px-4 py-2", estilo.fondo)}>
                          <CheckboxTri
                            estado={estadoTri(contar(celdasGrupo), celdasGrupo.length)}
                            onCambiar={(v) => setCeldas(celdasGrupo, v)}
                            etiqueta={`Todo ${ETIQUETA_MODULO[modulo]} en todas las marcas`}
                            disabled={ocupado}
                            className={estilo.accent}
                          />
                          <span aria-hidden className={cn("h-4 w-1 rounded-full", estilo.barra)} />
                          <span className={cn("text-xs font-bold uppercase tracking-wider", estilo.texto)}>
                            {ETIQUETA_MODULO[modulo]}
                          </span>
                        </div>
                      </th>
                      {columnas.map((m) => {
                        const celdas = celdasDe(permisos, [m]);
                        return (
                          <td
                            key={m.id}
                            className={cn("border-b border-border px-2 py-2 text-center", estilo.fondo)}
                          >
                            <CheckboxTri
                              estado={estadoTri(contar(celdas), celdas.length)}
                              onCambiar={(v) => setCeldas(celdas, v)}
                              etiqueta={`Todo ${ETIQUETA_MODULO[modulo]} en marca ${m.nombre}`}
                              disabled={ocupado}
                              className={estilo.accent}
                            />
                          </td>
                        );
                      })}
                    </tr>

                    {permisos.map((permiso) => {
                      const celdasFila = celdasDe([permiso], columnasMasivas);
                      const nFila = columnas.reduce((k, m) => k + (valor(m.id, permiso) ? 1 : 0), 0);
                      return (
                        <tr key={permiso} className="group">
                          <th
                            scope="row"
                            className="sticky left-0 z-10 border-b border-r border-border bg-card px-4 py-1.5 text-left font-normal"
                          >
                            <div className="flex items-center gap-2.5 pl-3">
                              <CheckboxTri
                                estado={estadoTri(contar(celdasFila), celdasFila.length)}
                                onCambiar={(v) => setCeldas(celdasFila, v)}
                                etiqueta={`${ETIQUETA_PERMISO[permiso]} en todas las marcas`}
                                disabled={ocupado}
                                className={estilo.accent}
                              />
                              <div className="flex min-w-0 flex-1 flex-col leading-tight">
                                <span className="truncate text-sm font-medium text-foreground">
                                  {ETIQUETA_PERMISO_CORTA[permiso]}
                                </span>
                                <code className="truncate font-mono text-[10px] text-muted-foreground">
                                  {permiso}
                                </code>
                              </div>
                              <span
                                className={cn(
                                  NUM_CLASS,
                                  "text-xs font-semibold",
                                  nFila > 0 ? estilo.texto : "text-muted-foreground"
                                )}
                                title={`${nFila} de ${columnas.length} marcas`}
                              >
                                {nFila}
                              </span>
                            </div>
                          </th>
                          {columnas.map((m) => {
                            const k = clave(m.id, permiso);
                            const cambiado = cambios.has(k);
                            const checked = valor(m.id, permiso);
                            return (
                              <td
                                key={m.id}
                                className={cn(
                                  "border-b border-border/60 px-2 py-1.5 text-center transition-colors duration-150 ease-out group-hover:bg-blue-500/5",
                                  m.tipo !== "seller" && "bg-muted/40"
                                )}
                              >
                                <label
                                  className={cn(
                                    "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border-2 transition-colors duration-150 ease-out",
                                    cambiado
                                      ? "border-amber-500 bg-amber-500/10"
                                      : "border-transparent hover:bg-blue-500/10"
                                  )}
                                  title={
                                    cambiado ? (checked ? "Se va a otorgar" : "Se va a revocar") : undefined
                                  }
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={ocupado}
                                    onChange={(e) =>
                                      setCeldas([{ marcaId: m.id, permiso }], e.target.checked)
                                    }
                                    aria-label={`Permiso ${ETIQUETA_PERMISO[permiso]} en marca ${m.nombre}`}
                                    className={cn("h-4 w-4 cursor-pointer disabled:cursor-not-allowed", estilo.accent)}
                                  />
                                </label>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" strokeWidth={1.75} />
        Los toggles de fila y de módulo no incluyen la columna “Sin seller” (cuarentena); marcala
        celda por celda si hace falta.
      </p>

      {/* ---------- Barra de cambios ---------- */}
      {(hayCambios || aplicar.isError) && (
        <div className="sticky bottom-0 z-30 -mx-1 pb-1">
          <div
            role="region"
            aria-label="Cambios sin guardar"
            className="flex flex-col gap-3 rounded-xl border border-amber-500/50 border-t-2 border-t-amber-500 bg-card px-4 py-3 shadow-lg shadow-amber-500/10 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex flex-col gap-1">
              <p className="text-sm font-semibold text-foreground" aria-live="polite">
                <span className={NUM_CLASS}>{fmtEntero.format(cambios.size)}</span>{" "}
                {cambios.size === 1 ? "cambio" : "cambios"}:{" "}
                <span className={cn(NUM_CLASS, "text-emerald-600 dark:text-emerald-400")}>
                  +{fmtEntero.format(otorgar.length)}
                </span>{" "}
                otorgados,{" "}
                <span className={cn(NUM_CLASS, "text-rose-600 dark:text-rose-400")}>
                  −{fmtEntero.format(revocar.length)}
                </span>{" "}
                revocados
              </p>
              {aplicar.isError && (
                <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">
                  {aplicar.error.message}
                </p>
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={ocupado || !hayCambios}
                onClick={() => {
                  setCambios(new Map());
                  setPlantillaId("");
                  aplicar.reset();
                }}
                className={BOTON_SECUNDARIO}
              >
                <Undo2 className="h-4 w-4" strokeWidth={1.75} />
                Descartar
              </button>
              <button
                type="button"
                disabled={ocupado || !hayCambios}
                aria-busy={ocupado}
                onClick={guardar}
                className={BOTON_PRIMARIO}
              >
                {ocupado ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                    Guardando…
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" strokeWidth={1.75} />
                    Guardar cambios
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <Confirmacion
        abierto={confirmarQuitarAdmin}
        titulo="Quitar rol de administrador"
        mensaje={
          <>
            <span className="font-semibold text-foreground">{usuario.nombre ?? usuario.email}</span>{" "}
            pierde el acceso total y pasa a ver solo las marcas y submódulos que tenga otorgados en
            la matriz.
          </>
        }
        textoConfirmar="Quitar rol"
        pendiente={actualizar.isPending}
        onCancelar={() => setConfirmarQuitarAdmin(false)}
        onConfirmar={() =>
          actualizar.mutate(
            { esAdmin: false },
            { onSettled: () => setConfirmarQuitarAdmin(false) }
          )
        }
      />
    </div>
  );
}
