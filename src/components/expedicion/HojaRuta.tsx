"use client";

import { useRef, useState } from "react";
import { Clock, MapPin, MousePointerClick, Package, Printer, RefreshCw } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, Confirmacion } from "@/components/admin/primitivas";
import { ArmarHoja } from "@/components/expedicion/ArmarHoja";
import { CodigoHoja } from "@/components/expedicion/compartidos";
import { NUM, textoActualizado } from "@/components/expedicion/comunes";
import { HojaRutaSkeleton } from "@/components/expedicion/HojaRutaSkeleton";
import { LocalesPendientes } from "@/components/expedicion/LocalesPendientes";
import { TablaHojas } from "@/components/expedicion/TablaHojas";
import { KpiCard } from "@/components/kpis/KpiCard";
import { ErrorCarga } from "@/components/noecom/Estados";
import { useActualizarGuias } from "@/hooks/queries/useGuias";
import {
  pedirDetalleHoja,
  resultadoIncierto,
  useAnularHoja,
  useGuardarHoja,
  useHojas,
  useImprimirHoja,
  useRefrescarHojas,
} from "@/hooks/queries/useHojasRuta";
import { armarPdfHoja } from "@/lib/expedicion/hojaPdf";
import { imprimirBlob } from "@/lib/expedicion/imprimirPdf";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { GuardarHojaBody, GuardarHojaResponse, Hoja, HojasResponse } from "@/schemas/expedicion/hojasRuta";

/** El usuario puede tardar en el diálogo de impresión: el PDF se conserva para no cortársela. */
const LIMPIEZA_PDF_MS = 10 * 60_000;

/** Lo que está abierto a la derecha. */
interface Apertura {
  local: string;
  /** La que se modifica, como estaba al abrirla; null = hoja nueva. */
  hoja: Hoja | null;
}

interface Trabajo {
  paso: "guardando" | "imprimiendo";
  /** null = hoja nueva. */
  id: number | null;
}

interface Mensaje {
  tono: "emerald" | "rose";
  /** Junto al formulario o junto a la tabla, según de dónde salió la acción. */
  lugar: "panel" | "tabla";
  texto: React.ReactNode;
}

/** Sin punto final: se usa en el medio de una frase. */
const motivoDe = (e: unknown): string =>
  (e instanceof Error && e.message ? e.message : "Error desconocido").replace(/\.$/, "");

/* ---------------- Actualizar desde el WMS ---------------- */

function ActualizarWms({ actualizadoEn, leidoEn }: { actualizadoEn: string | null; leidoEn: number }) {
  const actualizar = useActualizarGuias();
  const refrescar = useRefrescarHojas();
  const sinPacking = actualizar.data?.sinPacking ?? 0;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
          <Clock aria-hidden className="h-4 w-4 text-violet-500" strokeWidth={1.75} />
          Última lectura del WMS{" "}
          <span className={cn(NUM, "font-semibold text-foreground")}>
            {actualizadoEn ? textoActualizado(actualizadoEn, leidoEn) : "Nunca"}
          </span>
        </p>
        <button
          type="button"
          onClick={() => actualizar.mutate(undefined, { onSettled: refrescar })}
          disabled={actualizar.isPending}
          aria-busy={actualizar.isPending}
          className={BOTON_PRIMARIO}
        >
          <RefreshCw aria-hidden className={cn("h-4 w-4", actualizar.isPending && "animate-spin")} strokeWidth={1.75} />
          {actualizar.isPending ? "Actualizando…" : "Actualizar desde el WMS"}
        </button>
      </div>
      {actualizar.isError && (
        <Aviso tono="rose" role="alert" onCerrar={() => actualizar.reset()}>
          No se pudo actualizar desde el WMS. {actualizar.error.message}
        </Aviso>
      )}
      {sinPacking > 0 && (
        <Aviso tono="amber" role="status">
          Faltan leer los bultos de <span className={NUM}>{fmtEntero.format(sinPacking)}</span>{" "}
          {sinPacking === 1 ? "guía" : "guías"}. Actualizá de nuevo.
        </Aviso>
      )}
    </div>
  );
}

/* ---------------- Pantalla ---------------- */

function Pantalla({ datos, leidoEn }: { datos: HojasResponse; leidoEn: number }) {
  const { locales, hojas, actualizadoEn } = datos;
  const guardar = useGuardarHoja();
  const imprimir = useImprimirHoja();
  const anular = useAnularHoja();

  const [abierto, setAbierto] = useState<Apertura | null>(null);
  /** Se tocó algo en el formulario: cerrarlo pide confirmación. */
  const [sucio, setSucio] = useState(false);
  /** Confirmación de descartar; `destino` = lo que se abre después (null = nada). */
  const [descarte, setDescarte] = useState<{ destino: Apertura | null } | null>(null);
  const [porAnular, setPorAnular] = useState<Hoja | null>(null);
  const [trabajo, setTrabajo] = useState<Trabajo | null>(null);
  const [mensaje, setMensaje] = useState<Mensaje | null>(null);
  const refPanel = useRef<HTMLDivElement>(null);
  // Candado síncrono contra doble clic (el estado de React llega un render tarde).
  const ocupado = useRef(false);

  const enCurso = trabajo !== null || anular.isPending;
  const sinImprimir = hojas.filter((h) => h.estado === "borrador").length;

  const irAlPanel = () =>
    requestAnimationFrame(() => {
      refPanel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      refPanel.current?.focus({ preventScroll: true });
    });

  /* ---- Abrir y cerrar ---- */

  const abrir = (destino: Apertura | null) => {
    setAbierto(destino);
    setSucio(false);
    setDescarte(null);
    setMensaje(null);
    // En escritorio el panel ya está a la vista al elegir un local.
    if (destino && (destino.hoja || !window.matchMedia("(min-width: 1024px)").matches)) irAlPanel();
  };

  const pedirAbrir = (destino: Apertura | null) => {
    if (ocupado.current) return;
    if (sucio) setDescarte({ destino });
    else abrir(destino);
  };

  const elegirLocal = (codigo: string) => {
    if (abierto && abierto.hoja === null && abierto.local === codigo) return;
    pedirAbrir({ local: codigo, hoja: null });
  };

  /* ---- Guardar e imprimir ---- */

  /** Registra la impresión y saca el papel. Nunca rechaza: deja el resultado en `mensaje`. */
  const mandarAImprimir = async (id: number, version: number, recienGuardada: boolean) => {
    const lugar = recienGuardada ? "panel" : "tabla";
    let registrada = false;
    setTrabajo({ paso: "imprimiendo", id });
    try {
      // El papel se arma antes de registrar: si falla, nada queda despachado.
      const pdf = await armarPdfHoja(await pedirDetalleHoja(id));
      await imprimir.mutateAsync({ id, version });
      registrada = true;
      await imprimirBlob(pdf, LIMPIEZA_PDF_MS);
    } catch (e) {
      const motivo = motivoDe(e);
      const codigo = <CodigoHoja id={id} />;
      setMensaje({
        tono: "rose",
        lugar,
        texto: recienGuardada ? (
          <>
            Se guardó la hoja {codigo}, pero no se imprimió: {motivo}.{" "}
            {registrada
              ? "Ya figura como impresa: reimprimila desde Hojas creadas."
              : "Imprimila desde Hojas creadas."}
          </>
        ) : (
          <>
            No se imprimió la hoja {codigo}: {motivo}.
            {registrada && " Ya figura como impresa: usá Reimprimir."}
          </>
        ),
      });
      return;
    }
    setMensaje({
      tono: "emerald",
      lugar,
      texto: (
        <>
          {recienGuardada ? "Se guardó y se mandó a imprimir" : "Se mandó a imprimir"} la hoja <CodigoHoja id={id} />. Si no
          salió, reimprimila desde Hojas creadas.
        </>
      ),
    });
  };

  const terminar = () => {
    setTrabajo(null);
    ocupado.current = false;
  };

  const confirmarGuardado = async (body: GuardarHojaBody, conImpresion: boolean) => {
    if (ocupado.current || !abierto) return;
    ocupado.current = true;
    const edicion = abierto.hoja && { id: abierto.hoja.id, version: abierto.hoja.version };
    setMensaje(null);
    setTrabajo({ paso: "guardando", id: edicion?.id ?? null });

    let guardada: GuardarHojaResponse;
    try {
      guardada = await guardar.mutateAsync({ datos: body, edicion });
    } catch (e) {
      const aviso = resultadoIncierto(e)
        ? "No se sabe si se guardó. Fijate en Hojas creadas antes de intentar de nuevo."
        : "No se guardó.";
      setMensaje({ tono: "rose", lugar: "panel", texto: `${aviso} ${motivoDe(e)}.` });
      terminar();
      irAlPanel();
      return;
    }

    // Ya quedó guardada: se cierra el formulario para que no se pueda crear otra vez.
    setAbierto(null);
    setSucio(false);
    irAlPanel();
    if (conImpresion) {
      await mandarAImprimir(guardada.id, guardada.version, true);
    } else {
      setMensaje({
        tono: "emerald",
        lugar: "panel",
        texto: (
          <>
            Se guardó la hoja <CodigoHoja id={guardada.id} />, sin imprimir.
          </>
        ),
      });
    }
    terminar();
  };

  const imprimirDesdeTabla = async (h: Hoja) => {
    if (ocupado.current) return;
    ocupado.current = true;
    setMensaje(null);
    await mandarAImprimir(h.id, h.version, false);
    terminar();
  };

  /* ---- Anular ---- */

  const confirmarAnulacion = () => {
    if (!porAnular || ocupado.current) return;
    ocupado.current = true;
    const { id, version } = porAnular;
    setMensaje(null);
    anular.mutate(
      { id, version },
      {
        onSuccess: () =>
          setMensaje({
            tono: "emerald",
            lugar: "tabla",
            texto: (
              <>
                Se anuló la hoja <CodigoHoja id={id} />. Sus envíos quedaron libres.
              </>
            ),
          }),
        onError: (e) =>
          setMensaje({
            tono: "rose",
            lugar: "tabla",
            texto: (
              <>
                {resultadoIncierto(e) ? "No se sabe si se anuló" : "No se anuló"} la hoja <CodigoHoja id={id} />.{" "}
                {motivoDe(e)}.
              </>
            ),
          }),
        onSettled: () => {
          ocupado.current = false;
          setPorAnular(null);
        },
      }
    );
  };

  const avisoEn = (lugar: Mensaje["lugar"]) => {
    const visible = mensaje?.lugar === lugar ? mensaje : null;
    return (
      // Siempre montado: los lectores solo anuncian cambios dentro de una región que ya existía.
      <div aria-live="polite" className={cn(!visible && "sr-only")}>
        {visible && (
          <Aviso tono={visible.tono} onCerrar={() => setMensaje(null)}>
            {visible.texto}
          </Aviso>
        )}
      </div>
    );
  };

  return (
    <>
      <ActualizarWms actualizadoEn={actualizadoEn} leidoEn={leidoEn} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard title="Locales con envíos" value={fmtEntero.format(locales.length)} icon={MapPin} />
        <KpiCard
          title="Bultos sin hoja"
          value={fmtEntero.format(locales.reduce((total, l) => total + l.bultos, 0))}
          icon={Package}
          status="trend"
        />
        <KpiCard
          title="Hojas sin imprimir"
          value={fmtEntero.format(sinImprimir)}
          icon={Printer}
          status={sinImprimir > 0 ? "warning" : "optimal"}
        />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <LocalesPendientes
          locales={locales}
          elegido={abierto && abierto.hoja === null ? abierto.local : null}
          deshabilitado={enCurso}
          onElegir={elegirLocal}
        />
        <div
          ref={refPanel}
          tabIndex={-1}
          role="group"
          aria-label="Armar hoja de ruta"
          className="flex min-w-0 scroll-mt-20 flex-col gap-4 focus:outline-none"
        >
          {avisoEn("panel")}
          {abierto ? (
            <ArmarHoja
              key={`${abierto.local}:${abierto.hoja?.id ?? "nueva"}`}
              local={abierto.local}
              hoja={abierto.hoja}
              guardando={trabajo?.paso === "guardando"}
              ocupado={enCurso}
              onEditar={() => setSucio(true)}
              onGuardar={(body, conImpresion) => void confirmarGuardado(body, conImpresion)}
              onCancelar={() => pedirAbrir(null)}
            />
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-teal-500/40 bg-teal-500/5 px-6 py-16 text-center">
              <MousePointerClick aria-hidden className="h-6 w-6 text-teal-600 dark:text-teal-400" strokeWidth={1.75} />
              <p role="status" className="text-sm text-muted-foreground">
                {trabajo?.paso === "imprimiendo" ? "Imprimiendo la hoja…" : "Elegí un local para armar su hoja."}
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4">
        {avisoEn("tabla")}
        <TablaHojas
          hojas={hojas}
          editandoId={abierto?.hoja?.id ?? null}
          imprimiendoId={trabajo?.paso === "imprimiendo" ? trabajo.id : null}
          ocupado={enCurso}
          onImprimir={(h) => void imprimirDesdeTabla(h)}
          onModificar={(h) => pedirAbrir({ local: h.local.codigo, hoja: h })}
          onAnular={setPorAnular}
        />
      </div>

      <Confirmacion
        abierto={descarte !== null}
        titulo="Hay cambios sin guardar"
        mensaje="Si seguís, se pierde lo que cargaste en la hoja."
        textoConfirmar="Descartar"
        onConfirmar={() => descarte && abrir(descarte.destino)}
        onCancelar={() => setDescarte(null)}
      />
      <Confirmacion
        abierto={porAnular !== null}
        titulo="Anular hoja"
        mensaje={
          porAnular && (
            <>
              Se anula la hoja <CodigoHoja id={porAnular.id} />. Sus envíos quedan libres para usarlos en otra.
            </>
          )
        }
        textoConfirmar={anular.isPending ? "Anulando…" : "Anular hoja"}
        pendiente={anular.isPending}
        onConfirmar={confirmarAnulacion}
        onCancelar={() => setPorAnular(null)}
      />
    </>
  );
}

export function HojaRuta() {
  const query = useHojas();
  if (query.isPending) return <HojaRutaSkeleton />;
  return (
    <div className="flex flex-col gap-6">
      {query.isError && (
        <ErrorCarga
          error={query.error}
          onReintentar={() => void query.refetch()}
          reintentando={query.isFetching}
          titulo="No se pudieron cargar las hojas de ruta"
        />
      )}
      {query.data && <Pantalla datos={query.data} leidoEn={query.dataUpdatedAt} />}
    </div>
  );
}
