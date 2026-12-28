"use client";

import { useEffect, useState } from "react";
import { CheckCheck, Clock, FileWarning, Package, Printer, PrinterCheck, RefreshCw } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, Dialogo } from "@/components/admin/primitivas";
import { NUM } from "@/components/expedicion/comunes";
import { GuiasSkeleton } from "@/components/expedicion/GuiasSkeleton";
import { DistintivoAutomatico, Num, TablaGuias } from "@/components/expedicion/TablaGuias";
import { useImprimirGuias } from "@/components/expedicion/useImprimirGuias";
import { KpiCard } from "@/components/kpis/KpiCard";
import { ErrorCarga } from "@/components/noecom/Estados";
import { useActualizarGuias, useGuias, useResultadoGuias } from "@/hooks/queries/useGuias";
import { partirEnTandas, resumirGuias } from "@/lib/expedicion/filtrarGuias";
import { activarAutomaticoDesdeUrl } from "@/lib/expedicion/imprimirPdf";
import { fmtEntero, fmtFecha, fmtFechaHora, fmtHora } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MAX_GUIAS_RESULTADO, type Guia } from "@/schemas/expedicion/guias";

/** "HH:MM" si es de hoy; con fecha si es de otro día. */
function textoActualizado(iso: string, ahoraMs: number): string {
  const fecha = new Date(iso);
  return fmtFecha.format(fecha) === fmtFecha.format(new Date(ahoraMs)) ? fmtHora.format(fecha) : fmtFechaHora.format(fecha);
}

/** "2026-01-05" → "05/01/2026". */
const fechaCorta = (dia: string) => dia.split("-").reverse().join("/");

/* ---------------- Marcar como impresas ---------------- */

function DialogoMarcar({
  guias,
  onCerrar,
  onMarcadas,
}: {
  /** null = cerrado. */
  guias: readonly Guia[] | null;
  onCerrar: () => void;
  onMarcadas: () => void;
}) {
  const marcar = useResultadoGuias();
  const cantidad = guias?.length ?? 0;

  const cerrar = () => {
    marcar.reset();
    onCerrar();
  };

  const confirmar = async () => {
    if (!guias || marcar.isPending) return;
    try {
      for (const tanda of partirEnTandas(guias, MAX_GUIAS_RESULTADO)) {
        await marcar.mutateAsync({ cabIds: tanda.map((g) => g.cabId), tipo: "manual", resultado: "ok", mensaje: null });
      }
    } catch {
      return; // el motivo se muestra en el diálogo
    }
    onMarcadas();
    cerrar();
  };

  return (
    <Dialogo
      abierto={guias !== null}
      onCerrar={cerrar}
      titulo="Marcar como impresas"
      descripcion="Usalo solo si ya salieron en papel por otro lado."
      acento="violet"
      bloqueado={marcar.isPending}
    >
      <p className="text-sm text-foreground">
        <Num>{cantidad}</Num> {cantidad === 1 ? "guía pasa" : "guías pasan"} a Guías impresas sin imprimirse. Queda registrado
        que las marcaste a mano.
      </p>
      {marcar.isError && (
        <Aviso tono="rose" role="alert">
          No se pudieron marcar. {marcar.error.message}
        </Aviso>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={cerrar} disabled={marcar.isPending} className={BOTON_SECUNDARIO}>
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => void confirmar()}
          disabled={marcar.isPending}
          aria-busy={marcar.isPending}
          className={BOTON_PRIMARIO}
        >
          <CheckCheck aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          {marcar.isPending ? "Marcando…" : "Marcar como impresas"}
        </button>
      </div>
    </Dialogo>
  );
}

/* ---------------- Pantalla ---------------- */

export function ParaImprimir() {
  const query = useGuias("imprimir");
  const actualizar = useActualizarGuias();
  const impresion = useImprimirGuias({ reimpresion: false });
  const [paraMarcar, setParaMarcar] = useState<readonly Guia[] | null>(null);

  // El acceso directo de la PC de impresión abre esta pantalla con ?automatico=1.
  useEffect(() => activarAutomaticoDesdeUrl(), []);

  const { data } = query;
  if (query.isPending) return <GuiasSkeleton kpis={4} />;
  if (!data) {
    return (
      <ErrorCarga
        error={query.error ?? new Error("No se recibieron datos.")}
        onReintentar={() => void query.refetch()}
        reintentando={query.isFetching}
        titulo="No se pudieron cargar las guías"
      />
    );
  }

  const resumen = resumirGuias(data.guias);
  const sinPacking = actualizar.data?.sinPacking ?? 0;

  return (
    <div className="flex flex-col gap-6">
      {query.isError && (
        <ErrorCarga error={query.error} onReintentar={() => void query.refetch()} reintentando={query.isFetching} />
      )}

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
            <Clock aria-hidden className="h-4 w-4 text-violet-500" strokeWidth={1.75} />
            Actualizado{" "}
            <span className={cn(NUM, "font-semibold text-foreground")}>
              {data.actualizadoEn ? textoActualizado(data.actualizadoEn, query.dataUpdatedAt) : "Nunca"}
            </span>
            <span>
              · guías creadas desde el <span className={NUM}>{fechaCorta(data.desde)}</span>
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <DistintivoAutomatico impresion={impresion} />
            <button
              type="button"
              onClick={() => actualizar.mutate()}
              disabled={actualizar.isPending || impresion.activa}
              aria-busy={actualizar.isPending}
              className={BOTON_PRIMARIO}
            >
              <RefreshCw aria-hidden className={cn("h-4 w-4", actualizar.isPending && "animate-spin")} strokeWidth={1.75} />
              {actualizar.isPending ? "Actualizando…" : "Actualizar desde WMS"}
            </button>
          </div>
        </div>
        {actualizar.isError && (
          <Aviso tono="rose" role="alert" onCerrar={() => actualizar.reset()}>
            No se pudo actualizar desde el WMS. {actualizar.error.message}
          </Aviso>
        )}
        {sinPacking > 0 && (
          <Aviso tono="amber" role="status">
            Faltan leer los bultos de <Num>{sinPacking}</Num> {sinPacking === 1 ? "guía" : "guías"}. Actualizá de nuevo.
          </Aviso>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard title="Para imprimir" value={fmtEntero.format(resumen.guias)} unit="guías" icon={Printer} />
        <KpiCard
          title="Sin COT todavía"
          value={fmtEntero.format(resumen.sinCot)}
          unit="guías"
          icon={FileWarning}
          status={resumen.sinCot > 0 ? "warning" : "optimal"}
        />
        <KpiCard title="Bultos por salir" value={fmtEntero.format(resumen.bultos)} icon={Package} status="trend" />
        <KpiCard
          title="Impresas hoy"
          value={fmtEntero.format(data.impresasHoy)}
          unit="guías"
          icon={PrinterCheck}
          status="optimal"
        />
      </div>

      <TablaGuias
        guias={data.guias}
        vista="imprimir"
        impresion={impresion}
        mensajeVacio={
          data.actualizadoEn
            ? "No hay guías para imprimir."
            : "Todavía no se leyeron las guías. Tocá «Actualizar desde WMS» para traerlas."
        }
        onMarcar={data.puedeMarcar ? setParaMarcar : undefined}
      />

      <DialogoMarcar
        guias={paraMarcar}
        onCerrar={() => setParaMarcar(null)}
        onMarcadas={() => impresion.setSeleccion(new Set())}
      />
    </div>
  );
}
