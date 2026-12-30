"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  CircleStop,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Loader2,
  Plus,
  RotateCw,
  ShieldAlert,
  UserPlus,
  Users,
} from "lucide-react";
import { AltaUsuariosCreados, type CreadoVista } from "@/components/admin/AltaUsuariosCreados";
import { AltaUsuariosPermisos } from "@/components/admin/AltaUsuariosPermisos";
import {
  AltaUsuariosTabla,
  filaVacia,
  type CamposFila,
  type FilaPendiente,
} from "@/components/admin/AltaUsuariosTabla";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, NUM_CLASS } from "@/components/admin/primitivas";
import {
  codigoDeError,
  crearUsuario,
  useMarcasAdmin,
  usePlantillasPermisos,
  useRefrescarUsuarios,
  useUsuariosAdmin,
} from "@/hooks/queries/useAdmin";
import { MAX_FILAS_ALTA, filasDeTabla, nombreDeEmail, revisarFilas } from "@/lib/admin/altaUsuarios";
import { fmtEntero } from "@/lib/format";
import { esXlsx, leerLibroXlsx } from "@/lib/maestros/leerXlsx";
import { cn } from "@/lib/utils";
import type { AdminError, MarcaAdmin } from "@/schemas/admin/admin";

const ORDEN_TIPO: Record<MarcaAdmin["tipo"], number> = { seller: 0, sin_marca: 1, sin_seller: 2 };

/** Con estos errores van a fallar todas las filas: no tiene sentido seguir. */
const FRENAN: ReadonlySet<AdminError["error"] | null> = new Set<AdminError["error"] | null>([
  "SIN_CONFIGURAR",
  "NO_AUTENTICADO",
  "SOLO_ADMIN",
]);

const MENSAJE_MAXIMO = `Se pueden cargar hasta ${MAX_FILAS_ALTA} usuarios por vez.`;

const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : "Algo salió mal. Probá de nuevo.");

const filaNueva = (id: string, enfocar: boolean): FilaPendiente => ({
  id,
  email: "",
  nombre: "",
  password: "",
  incluida: true,
  tocada: false,
  enfocar,
  errorServidor: null,
});

async function leerUsuarios(archivo: File) {
  if (!esXlsx(archivo)) throw new Error("Elegí un Excel .xlsx.");
  let hojas: Awaited<ReturnType<typeof leerLibroXlsx>>;
  try {
    hojas = await leerLibroXlsx(await archivo.arrayBuffer());
  } catch {
    throw new Error("No se pudo leer el Excel. Abrilo, guardalo de nuevo como .xlsx y volvé a elegirlo.");
  }
  const hoja = hojas.find((h) => h.filas.some((f) => f.some((c) => c.trim())));
  if (!hoja) throw new Error("El Excel está vacío.");
  return filasDeTabla(hoja.filas);
}

interface Progreso {
  actual: number;
  total: number;
  filaId: string;
}

interface Resumen {
  creados: number;
  fallidos: number;
  /** Quedaron sin intentar. */
  sinProcesar: number;
}

/**
 * Alta de usuarios con contraseña, de a uno. Las contraseñas viven solo en el estado de `filas`:
 * al crearse la cuenta la fila se descarta.
 */
export function AltaUsuarios() {
  const usuarios = useUsuariosAdmin();
  const plantillas = usePlantillasPermisos();
  const marcas = useMarcasAdmin();
  const refrescar = useRefrescarUsuarios();

  // Id fijo: la página se prerenderiza.
  const [filas, setFilas] = useState<FilaPendiente[]>(() => [filaNueva("fila-0", false)]);
  const [creados, setCreados] = useState<CreadoVista[]>([]);
  const [plantillaIds, setPlantillaIds] = useState<Set<string>>(() => new Set());
  const [marcaIds, setMarcaIds] = useState<Set<string>>(() => new Set());
  const [mostrar, setMostrar] = useState(false);
  const [leyendo, setLeyendo] = useState(false);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [progreso, setProgreso] = useState<Progreso | null>(null);
  const [deteniendo, setDeteniendo] = useState(false);
  const [resumen, setResumen] = useState<Resumen | null>(null);

  const raizRef = useRef<HTMLDivElement>(null);
  const corriendoRef = useRef(false);
  const detenerRef = useRef(false);

  const corriendo = progreso !== null;
  const ocupado = corriendo || leyendo;

  /*
   * Al salir de la pantalla termina la que está en curso; `crear` refresca la lista igual.
   * Next puede conservar oculto el estado de esta ruta: se vacía para no dejar contraseñas en memoria.
   */
  useEffect(
    () => () => {
      detenerRef.current = true;
      setFilas([filaNueva("fila-0", false)]);
      setMostrar(false);
    },
    []
  );

  useEffect(() => {
    if (!corriendo) return;
    const avisar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [corriendo]);

  const usuariosListos = usuarios.data !== undefined;
  /** Incluye los recién creados: si se vuelve a importar el mismo Excel, no se repiten. */
  const existentes = useMemo(
    () => new Set([...(usuarios.data ?? []), ...creados].map((u) => u.email.toLowerCase())),
    [usuarios.data, creados]
  );
  const revision = useMemo(() => revisarFilas(filas, existentes), [filas, existentes]);

  const marcasActivas = useMemo(
    () =>
      marcas.data
        ?.filter((m) => m.activa)
        .sort((a, b) => ORDEN_TIPO[a.tipo] - ORDEN_TIPO[b.tipo] || a.nombre.localeCompare(b.nombre, "es")),
    [marcas.data]
  );
  const plantillasElegidas = (plantillas.data ?? []).filter((p) => plantillaIds.has(p.id)).map((p) => p.id);
  const marcasElegidas = (marcasActivas ?? []).filter((m) => marcaIds.has(m.id)).map((m) => m.id);
  const faltanMarcas = plantillasElegidas.length > 0 && marcasElegidas.length === 0;

  const listas = filas.filter((f) => f.incluida && revision.get(f.id)?.tipo === "ok");
  const conError = filas.filter(
    (f) => f.incluida && revision.get(f.id)?.tipo === "error" && (f.tocada || !filaVacia(f))
  ).length;
  const puedeCrear = !ocupado && usuariosListos && !faltanMarcas && listas.length > 0;

  /* ---------- Filas ---------- */

  const editar = useCallback((id: string, campos: CamposFila) => {
    setFilas((prev) =>
      prev.map((f) => (f.id === id ? { ...f, ...campos, tocada: true, errorServidor: null } : f))
    );
  }, []);

  const incluir = useCallback((id: string, incluida: boolean) => {
    setFilas((prev) => prev.map((f) => (f.id === id ? { ...f, incluida } : f)));
  }, []);

  /** Propone el nombre a partir del email si todavía no hay uno. */
  const completarNombre = useCallback((id: string) => {
    setFilas((prev) =>
      prev.map((f) =>
        f.id === id && f.email.trim() && !f.nombre.trim() ? { ...f, nombre: nombreDeEmail(f.email.trim()) } : f
      )
    );
  }, []);

  const quitar = useCallback((id: string) => {
    setErrorCarga(null);
    setFilas((prev) => prev.filter((f) => f.id !== id));
  }, []);

  function agregar() {
    if (filas.length >= MAX_FILAS_ALTA) {
      setErrorCarga(MENSAJE_MAXIMO);
      return;
    }
    setErrorCarga(null);
    setFilas((prev) => [...prev, filaNueva(crypto.randomUUID(), true)]);
  }

  async function importar(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo || corriendoRef.current) return;
    setLeyendo(true);
    setErrorCarga(null);
    try {
      const leidas = await leerUsuarios(archivo);
      // Mientras se lee la tabla está deshabilitada: `filas` sigue vigente.
      const conDatos = filas.filter((f) => !filaVacia(f));
      if (conDatos.length + leidas.length > MAX_FILAS_ALTA) throw new Error(MENSAJE_MAXIMO);
      setFilas([
        ...conDatos,
        ...leidas.map((l) => ({ ...filaNueva(crypto.randomUUID(), false), ...l, tocada: true })),
      ]);
    } catch (err) {
      setErrorCarga(mensajeDe(err));
    }
    setLeyendo(false);
  }

  /* ---------- Crear ---------- */

  async function crear() {
    if (corriendoRef.current || !puedeCrear) return;
    corriendoRef.current = true;
    detenerRef.current = false;
    setErrorGeneral(null);
    setErrorCarga(null);
    setResumen(null);

    const cola = listas;
    let nCreados = 0;
    let nFallidos = 0;
    let freno: string | null = null;

    for (const [i, fila] of cola.entries()) {
      if (detenerRef.current) break;
      setProgreso({ actual: i + 1, total: cola.length, filaId: fila.id });
      const nombre = fila.nombre.trim();
      try {
        const creado = await crearUsuario({
          email: fila.email.trim().toLowerCase(),
          nombre,
          password: fila.password,
          plantillaIds: plantillasElegidas,
          marcaIds: plantillasElegidas.length > 0 ? marcasElegidas : [],
        });
        nCreados++;
        setCreados((prev) => [...prev, { ...creado, nombre }]);
        setFilas((prev) => prev.filter((f) => f.id !== fila.id));
      } catch (err) {
        const codigo = codigoDeError(err);
        const mensaje = mensajeDe(err);
        if (FRENAN.has(codigo)) {
          freno = mensaje;
          break;
        }
        nFallidos++;
        const yaExiste = codigo === "YA_EXISTE";
        setFilas((prev) =>
          prev.map((f) =>
            f.id === fila.id
              ? { ...f, incluida: f.incluida && !yaExiste, errorServidor: { mensaje, yaExiste } }
              : f
          )
        );
      }
    }

    // También si hubo errores: con un corte de red la cuenta pudo quedar creada.
    if (nCreados > 0 || nFallidos > 0) refrescar();
    setProgreso(null);
    setDeteniendo(false);
    setErrorGeneral(freno);
    if (nCreados > 0 || nFallidos > 0) {
      setResumen({ creados: nCreados, fallidos: nFallidos, sinProcesar: cola.length - nCreados - nFallidos });
    }
    corriendoRef.current = false;
    if (freno) raizRef.current?.scrollIntoView({ block: "start" });
  }

  function detener() {
    detenerRef.current = true;
    setDeteniendo(true);
  }

  const n = (valor: number) => <span className={NUM_CLASS}>{fmtEntero.format(valor)}</span>;

  return (
    <div ref={raizRef} className="flex scroll-mt-20 flex-col gap-5">
      {errorGeneral && (
        <Aviso tono="rose" role="alert" onCerrar={() => setErrorGeneral(null)}>
          {errorGeneral}
        </Aviso>
      )}
      {usuarios.isError && !usuariosListos && (
        <Aviso tono="rose" role="alert">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>No se pudo comprobar quién ya tiene cuenta: {usuarios.error.message}</span>
            <button type="button" onClick={() => void usuarios.refetch()} className={cn(BOTON_SECUNDARIO, "h-8")}>
              <RotateCw aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              Reintentar
            </button>
          </div>
        </Aviso>
      )}

      {/* ---------- Paso 1 ---------- */}
      <section
        aria-labelledby="alta-usuarios-titulo"
        className="overflow-hidden rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="flex flex-col gap-1">
            <h2 id="alta-usuarios-titulo" className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Users aria-hidden className="h-4 w-4 text-blue-600 dark:text-blue-400" strokeWidth={1.75} />
              <span>{n(1)}. Usuarios</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              El Excel lleva las columnas Email (o Usuario) y Contraseña. Nombre y Apellido son opcionales. Sirven usuarios
              sin .com, como mariano@cantero.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setMostrar((v) => !v)} disabled={ocupado} className={BOTON_SECUNDARIO}>
              {mostrar ? (
                <EyeOff aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Eye aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              )}
              {mostrar ? "Ocultar contraseñas" : "Mostrar contraseñas"}
            </button>
            <button type="button" onClick={agregar} disabled={ocupado} className={BOTON_SECUNDARIO}>
              <Plus aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              Agregar a mano
            </button>
            <label
              className={cn(
                BOTON_SECUNDARIO,
                "relative cursor-pointer border-emerald-500/40 text-emerald-700 hover:border-emerald-500/60 hover:bg-emerald-500/10 has-focus-visible:ring-2 has-focus-visible:ring-ring dark:text-emerald-300",
                ocupado && "pointer-events-none opacity-60"
              )}
            >
              {leyendo ? (
                <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
              ) : (
                <FileSpreadsheet aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              )}
              {leyendo ? "Leyendo…" : "Elegir Excel"}
              <input
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="sr-only"
                onChange={(e) => void importar(e)}
                disabled={ocupado}
              />
            </label>
          </div>
        </div>

        {errorCarga && (
          <div className="border-b border-border p-3">
            <Aviso tono="rose" role="alert" onCerrar={() => setErrorCarga(null)}>
              {errorCarga}
            </Aviso>
          </div>
        )}

        <AltaUsuariosTabla
          filas={filas}
          revision={revision}
          usuariosListos={usuariosListos}
          creandoId={progreso?.filaId ?? null}
          mostrar={mostrar}
          disabled={ocupado}
          onIncluirTodas={(incluida) => setFilas((prev) => prev.map((f) => ({ ...f, incluida })))}
          onIncluir={incluir}
          onEditar={editar}
          onSalirDeEmail={completarNombre}
          onQuitar={quitar}
        />
      </section>

      {/* ---------- Paso 2 ---------- */}
      <AltaUsuariosPermisos
        plantillas={{
          datos: plantillas.data,
          error: plantillas.error?.message ?? null,
          reintentar: () => void plantillas.refetch(),
        }}
        marcas={{
          datos: marcasActivas,
          error: marcas.error?.message ?? null,
          reintentar: () => void marcas.refetch(),
        }}
        plantillaIds={plantillaIds}
        marcaIds={marcaIds}
        onPlantillas={setPlantillaIds}
        onMarcas={setMarcaIds}
        faltanMarcas={faltanMarcas}
        disabled={ocupado}
      />

      {resumen && (
        <Aviso
          tono={resumen.fallidos === 0 && resumen.sinProcesar === 0 ? "emerald" : "amber"}
          role="status"
          onCerrar={() => setResumen(null)}
        >
          {resumen.creados === 1 ? "Se creó " : "Se crearon "}
          {n(resumen.creados)} {resumen.creados === 1 ? "usuario" : "usuarios"}.
          {resumen.fallidos > 0 && <> No se pudo con {n(resumen.fallidos)}: mirá el motivo en su fila.</>}
          {resumen.sinProcesar > 0 && <> Sin intentar: {n(resumen.sinProcesar)}.</>}
        </Aviso>
      )}

      {/* ---------- Crear ---------- */}
      <div className="sticky bottom-0 z-30 pb-1">
        <div
          role="region"
          aria-label="Crear los usuarios marcados"
          className="flex flex-col gap-3 rounded-xl border border-blue-500/40 border-t-2 border-t-blue-500 bg-card px-4 py-3 shadow-lg shadow-blue-500/10"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p aria-live="polite" className="min-w-0 flex-1 basis-60 text-sm text-foreground">
              {progreso ? (
                <>
                  <span className="font-semibold">
                    Creando {n(progreso.actual)} de {n(progreso.total)}.
                  </span>{" "}
                  {deteniendo ? "Termina este y se detiene." : "No cierres esta pantalla."}
                </>
              ) : faltanMarcas ? (
                <span className="font-medium text-amber-700 dark:text-amber-300">
                  Elegí en qué marcas van los permisos.
                </span>
              ) : !usuariosListos ? (
                <span className="text-muted-foreground">
                  {usuarios.isError ? "Falta comprobar quién ya tiene cuenta." : "Comprobando quién ya tiene cuenta…"}
                </span>
              ) : (
                <>
                  {n(listas.length)} {listas.length === 1 ? "listo" : "listos"} para crear
                  {conError > 0 && (
                    <span className="font-medium text-rose-700 dark:text-rose-300">
                      {" "}
                      · {n(conError)} con errores, no se {conError === 1 ? "crea" : "crean"}
                    </span>
                  )}
                </>
              )}
            </p>
            <div className="flex gap-2">
              {corriendo && (
                <button
                  type="button"
                  onClick={detener}
                  disabled={deteniendo}
                  className={cn(
                    BOTON_SECUNDARIO,
                    "border-rose-500/30 text-rose-700 hover:border-rose-500/50 hover:bg-rose-500/10 dark:text-rose-300"
                  )}
                >
                  <CircleStop aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                  {deteniendo ? "Deteniendo…" : "Detener"}
                </button>
              )}
              <button
                type="button"
                onClick={() => void crear()}
                disabled={!puedeCrear}
                aria-busy={corriendo}
                className={BOTON_PRIMARIO}
              >
                {corriendo ? (
                  <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                ) : (
                  <UserPlus aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                )}
                {corriendo ? (
                  "Creando…"
                ) : listas.length === 0 ? (
                  "Crear usuarios"
                ) : (
                  <span>
                    Crear {n(listas.length)} {listas.length === 1 ? "usuario" : "usuarios"}
                  </span>
                )}
              </button>
            </div>
          </div>
          {progreso && (
            <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-blue-500/15">
              <div
                className="h-full origin-left rounded-full bg-blue-500 transition-transform duration-150 ease-out"
                style={{ transform: `scaleX(${(progreso.actual - 1) / progreso.total})` }}
              />
            </div>
          )}
        </div>
      </div>

      <AltaUsuariosCreados creados={creados} />

      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <ShieldAlert
          aria-hidden
          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
          strokeWidth={1.75}
        />
        Las contraseñas no se guardan en el tablero. Borrá el Excel cuando termines.
      </p>
    </div>
  );
}
