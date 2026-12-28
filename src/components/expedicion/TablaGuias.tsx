"use client";

import { memo, useCallback, useMemo, useState } from "react";
import { CheckCheck, Loader2, OctagonX, Printer, PrinterCheck, RotateCw } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, CheckboxTri } from "@/components/admin/primitivas";
import { BOTON_TEAL, LINK_TEAL, NUM } from "@/components/expedicion/comunes";
import type { Corrida, EstadoFila, FallaGuia, ImpresionGuias } from "@/components/expedicion/useImprimirGuias";
import { BotonLimpiar, BusquedaFiltro, PanelFiltros, SelectFiltro, type OpcionFiltro } from "@/components/noecom/controles";
import { EstadoVacio } from "@/components/noecom/Estados";
import { FILA_CLASS, TABLA_CLASS, Th } from "@/components/noecom/TablaMetricas";
import { FILTROS_VACIOS, filtrarGuias, hojasEstimadas, resumirGuias, type FiltrosGuias } from "@/lib/expedicion/filtrarGuias";
import { desactivarAutomatico } from "@/lib/expedicion/imprimirPdf";
import { fmtEntero, fmtFechaHora, LOCALE } from "@/lib/format";
import { cn } from "@/lib/utils";
import { cotOk, llevaRemito, SIN_GRUPO, type Guia, type VistaGuias } from "@/schemas/expedicion/guias";

const guiasTexto = (n: number) => (n === 1 ? "guía" : "guías");
const fechaHora = (iso: string) => fmtFechaHora.format(new Date(iso));

/* ---------------- Números ---------------- */

export function Num({ children, className }: { children: number | string; className?: string }) {
  return (
    <span className={cn(NUM, "font-semibold", className)}>
      {typeof children === "number" ? fmtEntero.format(children) : children}
    </span>
  );
}

/* ---------------- Distintivo de impresión automática ---------------- */

/** Se muestra solo si esta PC imprime sin diálogo. */
export function DistintivoAutomatico({ impresion }: { impresion: ImpresionGuias }) {
  if (!impresion.automatico) return null;
  return (
    <span
      title="Esta PC manda las guías directo a la impresora, sin preguntar."
      className="inline-flex h-9 items-center gap-2 rounded-lg border border-violet-500/40 bg-violet-500/10 px-3 text-sm font-semibold text-violet-700 dark:text-violet-300"
    >
      <PrinterCheck aria-hidden className="h-4 w-4" strokeWidth={1.75} />
      Impresión automática
      <button type="button" onClick={desactivarAutomatico} disabled={impresion.activa} className={LINK_TEAL}>
        Desactivar
      </button>
    </span>
  );
}

/* ---------------- Progreso y resultado ---------------- */

function ListaFallas({ fallas }: { fallas: readonly FallaGuia[] }) {
  const porMotivo = new Map<string, number[]>();
  for (const f of fallas) porMotivo.set(f.mensaje, [...(porMotivo.get(f.mensaje) ?? []), f.numero]);
  return (
    <ul className="mt-1 flex list-disc flex-col gap-1 pl-4 font-normal">
      {[...porMotivo].map(([motivo, numeros]) => (
        <li key={motivo} className="break-words">
          <span className={cn(NUM, "font-semibold")}>{numeros.join(", ")}</span>: {motivo}
        </li>
      ))}
    </ul>
  );
}

function ResumenFinal({ corrida, onCerrar }: { corrida: Corrida; onCerrar: () => void }) {
  const { enviadas, fallas, noSalieron, sinRegistro } = corrida;
  const sinEmpezar = corrida.total - enviadas - fallas.length - noSalieron;
  return (
    <div className="flex flex-col gap-2">
      <Aviso tono={enviadas > 0 ? "emerald" : "amber"} onCerrar={onCerrar}>
        {enviadas > 0 ? (
          <>
            Listo: <Num>{enviadas}</Num> {guiasTexto(enviadas)} {enviadas === 1 ? "enviada" : "enviadas"} a la impresora.
          </>
        ) : (
          "No se imprimió ninguna guía."
        )}
        {noSalieron > 0 && (
          <span className="block font-normal">
            <Num>{noSalieron}</Num> {guiasTexto(noSalieron)} sin salir bien: no se registró nada.
          </span>
        )}
        {sinEmpezar > 0 && (
          <span className="block font-normal">
            Se detuvo antes de terminar: <Num>{sinEmpezar}</Num> {guiasTexto(sinEmpezar)} sin imprimir.
          </span>
        )}
      </Aviso>
      {sinRegistro.length > 0 && (
        <Aviso tono="amber">
          Salieron en papel pero no quedaron registradas: <span className={NUM}>{sinRegistro.join(", ")}</span>. No las
          vuelvas a imprimir.
        </Aviso>
      )}
      {fallas.length > 0 && (
        <Aviso tono="rose">
          <Num>{fallas.length}</Num> {guiasTexto(fallas.length)} con error:
          <ListaFallas fallas={fallas} />
        </Aviso>
      )}
    </div>
  );
}

function PanelImpresion({ impresion }: { impresion: ImpresionGuias }) {
  const { corrida } = impresion;
  if (!corrida) return null;
  if (corrida.fase === "final") return <ResumenFinal corrida={corrida} onCerrar={impresion.cerrarResumen} />;

  const { enCurso, automatico } = corrida;
  const hechas = corrida.enviadas + corrida.fallas.length + corrida.noSalieron;
  const cantidad = enCurso.length;

  if (corrida.fase === "sinRegistrar") {
    return (
      <div role="alert">
        <Aviso tono="rose">
          <p className="font-semibold">
            {cantidad === 1 ? "La guía" : "Las guías"}{" "}
            <span className={NUM}>{enCurso.map((g) => g.numero).join(", ")}</span> SÍ {cantidad === 1 ? "salió" : "salieron"} por
            la impresora, pero no {cantidad === 1 ? "quedó registrada" : "quedaron registradas"}.
          </p>
          <p className="mt-0.5 font-normal">
            {corrida.errorRegistro} Se frenó la impresión. No la mandes a imprimir de nuevo: reintentá solo el registro.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void impresion.reintentarRegistro()}
              disabled={corrida.registrando}
              aria-busy={corrida.registrando}
              className={BOTON_PRIMARIO}
            >
              <RotateCw aria-hidden className={cn("h-4 w-4", corrida.registrando && "animate-spin")} strokeWidth={1.75} />
              Reintentar el registro
            </button>
            <button
              type="button"
              onClick={impresion.descartarRegistro}
              disabled={corrida.registrando}
              className={BOTON_SECUNDARIO}
            >
              Seguir sin registrar
            </button>
          </div>
        </Aviso>
      </div>
    );
  }

  const quedanTandas = corrida.tanda < corrida.tandas;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-teal-500/40 bg-teal-500/5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {corrida.fase === "pregunta" ? (
          <p className="text-sm font-semibold text-foreground">
            {cantidad === 1 ? "¿Salió bien la guía?" : <>¿Salieron bien las <Num>{cantidad}</Num> guías?</>}
            {quedanTandas && (
              <span className="block text-xs font-normal text-muted-foreground">
                {corrida.deteniendo ? (
                  "Se detiene después de tu respuesta."
                ) : (
                  <>
                    Después sigue la tanda <Num>{corrida.tanda + 1}</Num> de <Num>{corrida.tandas}</Num>.
                  </>
                )}
              </span>
            )}
          </p>
        ) : (
          <p className="inline-flex items-center gap-2 text-sm text-foreground">
            <Loader2 aria-hidden className="h-4 w-4 animate-spin text-teal-600 dark:text-teal-400" strokeWidth={1.75} />
            {corrida.deteniendo ? (
              "Deteniendo: no se manda ninguna guía más…"
            ) : automatico ? (
              <span>
                Imprimiendo la guía <Num>{enCurso.map((g) => String(g.numero)).join(", ")}</Num> (<Num>{corrida.tanda}</Num> de{" "}
                <Num>{corrida.tandas}</Num>)
              </span>
            ) : (
              <span>
                Preparando <Num>{cantidad}</Num> {guiasTexto(cantidad)} (tanda <Num>{corrida.tanda}</Num> de{" "}
                <Num>{corrida.tandas}</Num>)
              </span>
            )}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {corrida.fase === "pregunta" && (
            <>
              <button type="button" onClick={() => impresion.responderSalieron(true)} className={cn(BOTON_TEAL, "h-9")}>
                <CheckCheck aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                {cantidad === 1 ? "Sí, salió" : "Sí, salieron"}
              </button>
              <button type="button" onClick={() => impresion.responderSalieron(false)} className={BOTON_SECUNDARIO}>
                No
              </button>
            </>
          )}
          {(corrida.fase === "imprimiendo" || quedanTandas) && (
            <button
              type="button"
              onClick={impresion.detener}
              disabled={corrida.deteniendo}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 text-sm font-semibold text-rose-700 transition-colors duration-150 ease-out hover:bg-rose-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:pointer-events-none disabled:opacity-50 dark:text-rose-300"
            >
              <OctagonX aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              Detener
            </button>
          )}
        </div>
      </div>
      <div
        role="progressbar"
        aria-label="Guías procesadas"
        aria-valuemin={0}
        aria-valuemax={corrida.total}
        aria-valuenow={hechas}
        className="h-2 overflow-hidden rounded-full bg-teal-500/15"
      >
        <div
          className="h-full origin-left rounded-full bg-teal-500 transition-transform duration-150 ease-out"
          style={{ transform: `scaleX(${Math.max(hechas / corrida.total, 0.02)})` }}
        />
      </div>
      {corrida.fallas.length > 0 && (
        <p className="text-xs font-medium text-rose-700 dark:text-rose-300">
          <Num>{corrida.fallas.length}</Num> con error hasta ahora; el detalle sale al final.
        </p>
      )}
    </div>
  );
}

/* ---------------- Celdas ---------------- */

const TONOS = {
  emerald: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  amber: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  rose: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  blue: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  violet: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
} as const;

function Etiqueta({ tono, title, children }: { tono: keyof typeof TONOS; title?: string; children: React.ReactNode }) {
  return (
    <span
      title={title}
      className={cn("inline-flex w-fit items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap", TONOS[tono])}
    >
      {children}
    </span>
  );
}

/** Estado durante la impresión o última falla; `null` = nada que destacar. */
function EtiquetaImpresion({ estado, falla }: { estado: EstadoFila | undefined; falla: string | null }) {
  if (estado === "espera") return <Etiqueta tono="violet">En espera</Etiqueta>;
  if (estado === "imprimiendo") {
    return (
      <Etiqueta tono="blue">
        <Loader2 aria-hidden className="h-3 w-3 animate-spin" strokeWidth={1.75} />
        Imprimiendo
      </Etiqueta>
    );
  }
  if (estado === "enviada") return <Etiqueta tono="emerald">Enviada</Etiqueta>;
  if (falla !== null) {
    return (
      <Etiqueta tono="rose" title={falla}>
        Falló<span className="sr-only">: {falla}</span>
      </Etiqueta>
    );
  }
  return null;
}

function CeldaBultos({ guia: g }: { guia: Guia }) {
  if (g.bultosProducto === null || g.bultosInsumos === null) {
    return (
      <>
        <Num>{g.cajas}</Num> {g.cajas === 1 ? "caja" : "cajas"}
      </>
    );
  }
  return (
    <>
      <Num>{g.bultosProducto}</Num> prod. / <Num>{g.bultosInsumos}</Num> insumos
    </>
  );
}

function CeldaImpresa({ guia: g }: { guia: Guia }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className={cn(NUM, "font-semibold text-foreground")}>{g.impresaEn ? fechaHora(g.impresaEn) : "—"}</span>
      <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {g.impresaPor ?? "Sin usuario"}
        {g.aMano && <Etiqueta tono="violet">a mano</Etiqueta>}
        {g.veces > 1 && (
          <Etiqueta tono="blue">
            <Num>{g.veces}</Num> veces
          </Etiqueta>
        )}
      </span>
    </div>
  );
}

const FilaGuia = memo(function FilaGuia({
  guia: g,
  vista,
  elegida,
  deshabilitada,
  estado,
  falla,
  onAlternar,
}: {
  guia: Guia;
  vista: VistaGuias;
  elegida: boolean;
  deshabilitada: boolean;
  estado: EstadoFila | undefined;
  falla: string | null;
  onAlternar: (cabId: number) => void;
}) {
  const impresion = estado || falla !== null ? <EtiquetaImpresion estado={estado} falla={falla} /> : null;
  const td = "px-3 py-2 align-middle";
  return (
    <tr className={cn(FILA_CLASS, elegida && "bg-teal-500/[0.06]", estado === "imprimiendo" && "bg-blue-500/10")}>
      <td className={cn(td, "w-10")}>
        <input
          type="checkbox"
          aria-label={`Elegir la guía ${g.numero}`}
          checked={elegida}
          disabled={deshabilitada}
          onChange={() => onAlternar(g.cabId)}
          className="h-4 w-4 cursor-pointer accent-teal-500 disabled:cursor-not-allowed"
        />
      </td>
      <th scope="row" className={cn(td, "text-left font-normal whitespace-nowrap")}>
        <span className={cn(NUM, "block font-semibold text-foreground")}>{g.numero}</span>
        <span className={cn(NUM, "block text-xs text-muted-foreground")}>{fechaHora(g.creadaEn)}</span>
      </th>
      <td className={cn(td, "min-w-48 text-foreground")}>
        {g.cliente}
        {g.transporte && <span className="block text-xs text-muted-foreground">{g.transporte}</span>}
      </td>
      <td className={td}>
        <span className="block font-medium text-blue-700 dark:text-blue-300">{g.tipo}</span>
        <span className="block text-xs text-muted-foreground">{g.grupos.length > 0 ? g.grupos.join(", ") : SIN_GRUPO}</span>
      </td>
      <td className={cn(td, "whitespace-nowrap text-muted-foreground")}>
        <CeldaBultos guia={g} />
      </td>
      <td className={cn(td, NUM, "text-right font-semibold whitespace-nowrap text-blue-600 dark:text-blue-400")}>
        {fmtEntero.format(g.unidades)}
      </td>
      <td className={cn(td, "whitespace-nowrap text-muted-foreground")}>
        <span className="block">
          {g.copias === null ? (
            <span className="text-amber-700 dark:text-amber-300">Copias sin leer: actualizá</span>
          ) : (
            <>
              <Num>{g.copias}</Num> {guiasTexto(g.copias)}
            </>
          )}
        </span>
        <span className="block text-xs">
          {llevaRemito(g.tipo) ? (
            <>
              <Num>{g.cajas}</Num> {g.cajas === 1 ? "remito" : "remitos"}
            </>
          ) : (
            "sin remito (GACI)"
          )}
        </span>
      </td>
      <td className={td}>
        {vista === "impresas" ? (
          <div className="flex flex-col gap-1">
            <CeldaImpresa guia={g} />
            {impresion}
          </div>
        ) : (
          (impresion ?? (
            <Etiqueta tono={cotOk(g.estado) ? "emerald" : "amber"} title={`Estado en el WMS: ${g.estado}`}>
              {cotOk(g.estado) ? "COT OK" : "No definitiva"}
            </Etiqueta>
          ))
        )}
      </td>
    </tr>
  );
});

/* ---------------- Filtros + barra + tabla ---------------- */

/** Opciones ordenadas; conserva la elegida aunque ya no haya guías con ese valor. */
function opcionesDe(valores: readonly string[], elegida: string): OpcionFiltro[] {
  const unicos = new Set(valores);
  if (elegida !== "") unicos.add(elegida);
  return [...unicos].sort((a, b) => a.localeCompare(b, LOCALE)).map((v) => ({ valor: v, etiqueta: v }));
}

export function TablaGuias({
  guias,
  vista,
  impresion,
  mensajeVacio,
  onMarcar,
}: {
  guias: readonly Guia[];
  vista: VistaGuias;
  impresion: ImpresionGuias;
  /** Texto cuando no hay ninguna guía (sin filtros). */
  mensajeVacio: string;
  /** Si se pasa, muestra "Marcar como impresas". */
  onMarcar?: (elegidas: readonly Guia[]) => void;
}) {
  const [filtros, setFiltros] = useState<FiltrosGuias>(FILTROS_VACIOS);
  const { activa, corrida, seleccion, setSeleccion } = impresion;

  const filtradas = useMemo(() => filtrarGuias(guias, filtros), [guias, filtros]);
  const filas = activa && corrida ? corrida.filas : filtradas;
  const elegidas = useMemo(() => filas.filter((g) => seleccion.has(g.cabId)), [filas, seleccion]);
  const resumen = resumirGuias(elegidas);

  const tipos = opcionesDe(guias.map((g) => g.tipo), filtros.tipo);
  const grupos = opcionesDe(
    guias.flatMap((g) => (g.grupos.length > 0 ? g.grupos : [SIN_GRUPO])),
    filtros.grupo
  );
  const fallas = useMemo(() => new Map((corrida?.fallas ?? []).map((f) => [f.cabId, f.mensaje])), [corrida?.fallas]);

  const filtrar = (cambio: Partial<FiltrosGuias>) => {
    setFiltros((f) => ({ ...f, ...cambio }));
    setSeleccion(new Set());
  };
  const limpiar = () => filtrar(FILTROS_VACIOS);
  const hayFiltros = filtros.texto !== "" || filtros.tipo !== "" || filtros.grupo !== "";

  const alternar = useCallback(
    (cabId: number) =>
      setSeleccion((s) => {
        const copia = new Set(s);
        if (!copia.delete(cabId)) copia.add(cabId);
        return copia;
      }),
    [setSeleccion]
  );

  const reimprimir = vista === "impresas";
  const estadoTodas = elegidas.length === 0 ? "ninguno" : elegidas.length === filas.length ? "todos" : "algunos";

  return (
    <div className="flex flex-col gap-6">
      <fieldset disabled={activa} className={cn("min-w-0", activa && "opacity-60")}>
        <legend className="sr-only">Filtrar guías</legend>
        <PanelFiltros>
          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <BusquedaFiltro
              etiqueta="Guía o local"
              valor={filtros.texto}
              onCambiar={(texto) => filtrar({ texto })}
              placeholder="Número o nombre…"
            />
            <SelectFiltro etiqueta="Tipo" valor={filtros.tipo} onCambiar={(tipo) => filtrar({ tipo })} opciones={tipos} />
            <SelectFiltro etiqueta="Grupo" valor={filtros.grupo} onCambiar={(grupo) => filtrar({ grupo })} opciones={grupos} />
            <div>
              <BotonLimpiar onClick={limpiar} disabled={!hayFiltros} />
            </div>
          </div>
        </PanelFiltros>
      </fieldset>

      {/* Siempre montado: los lectores de pantalla solo anuncian cambios dentro de una región que ya existía. */}
      <div aria-live="polite" className={cn(!corrida && "sr-only")}>
        <PanelImpresion impresion={impresion} />
      </div>

      <section
        aria-label={reimprimir ? "Guías impresas" : "Guías para imprimir"}
        className="rounded-xl border border-border/70 border-t-2 border-t-teal-500 bg-card shadow-xs"
      >
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-t-xl border-b border-border/70 bg-card px-5 py-3">
          <p className="text-sm text-muted-foreground">
            {elegidas.length === 0 ? (
              <>
                <Num className="text-foreground">{filas.length}</Num> {guiasTexto(filas.length)} en la lista. Elegí las que
                querés {reimprimir ? "reimprimir" : "imprimir"}.
              </>
            ) : (
              <>
                <Num className="text-foreground">{resumen.guias}</Num> {guiasTexto(resumen.guias)}, unas{" "}
                <Num className="text-foreground">{hojasEstimadas(elegidas)}</Num> hojas
                {resumen.sinCot > 0 && (
                  <span className="text-amber-700 dark:text-amber-300">
                    {" "}
                    · <Num>{resumen.sinCot}</Num> sin COT: {resumen.sinCot === 1 ? "sale" : "salen"} como No definitiva
                  </span>
                )}
              </>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {onMarcar && (
              <button
                type="button"
                onClick={() => onMarcar(elegidas)}
                disabled={activa || elegidas.length === 0}
                className={cn(BOTON_SECUNDARIO, "h-10")}
              >
                <CheckCheck aria-hidden className="h-4 w-4 text-violet-500" strokeWidth={1.75} />
                Marcar como impresas
              </button>
            )}
            <button
              type="button"
              onClick={() => void impresion.imprimir(elegidas, filas)}
              disabled={activa || elegidas.length === 0}
              className={BOTON_TEAL}
            >
              <Printer aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              {reimprimir ? "Reimprimir" : "Imprimir"} <Num>{elegidas.length}</Num>
            </button>
          </div>
        </div>

        {filas.length === 0 ? (
          <EstadoVacio
            mensaje={hayFiltros ? "No hay guías que coincidan con los filtros." : mensajeVacio}
            onLimpiar={hayFiltros ? limpiar : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className={cn(TABLA_CLASS, "min-w-[980px]")}>
              <thead>
                <tr>
                  <Th className="w-10">
                    <CheckboxTri
                      estado={estadoTodas}
                      onCambiar={(valor) => setSeleccion(new Set(valor ? filas.map((g) => g.cabId) : []))}
                      etiqueta="Elegir todas las guías filtradas"
                      disabled={activa}
                      className="accent-teal-500"
                    />
                  </Th>
                  <Th>Guía</Th>
                  <Th>Local</Th>
                  <Th>Tipo y grupo</Th>
                  <Th>Bultos</Th>
                  <Th numerico>Unidades</Th>
                  <Th>Se imprime</Th>
                  <Th>{reimprimir ? "Impresa" : "Estado"}</Th>
                </tr>
              </thead>
              <tbody>
                {filas.map((g) => (
                  <FilaGuia
                    key={g.cabId}
                    guia={g}
                    vista={vista}
                    elegida={seleccion.has(g.cabId)}
                    deshabilitada={activa}
                    estado={activa ? corrida?.estados.get(g.cabId) : undefined}
                    falla={fallas.get(g.cabId) ?? g.ultimoError}
                    onAlternar={alternar}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
