"use client";

import { useId } from "react";
import { Database } from "lucide-react";
import { Aviso } from "@/components/admin/primitivas";
import { NUM, TARJETA } from "@/components/expedicion/comunes";
import type { DatosSerie, Formulario } from "@/components/expedicion/generador/formulario";
import { ImportarLista, type ListaLeida } from "@/components/expedicion/generador/ImportarLista";
import { CAMPO, Campo, Encabezado, Segmentado } from "@/components/expedicion/generador/piezas";
import type { FiltroLista } from "@/lib/expedicion/generador";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MAX_TEXTO, type DatosLista } from "@/schemas/expedicion/generador";

const ORIGENES = [
  { valor: "serie", texto: "Texto y números" },
  { valor: "lista", texto: "Lista importada" },
] as const;

function CamposSerie({ serie, onCambiar }: { serie: DatosSerie; onCambiar: (s: DatosSerie) => void }) {
  const numero = (texto: string) => texto.replace(/\D/g, "");
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
      <Campo etiqueta="Texto" opcional className="col-span-2 sm:col-span-1">
        {(id) => (
          <input
            id={id}
            value={serie.prefijo}
            maxLength={MAX_TEXTO}
            autoComplete="off"
            onChange={(e) => onCambiar({ ...serie, prefijo: e.target.value })}
            className={CAMPO}
          />
        )}
      </Campo>
      <Campo etiqueta="Desde" opcional>
        {(id) => (
          <input
            id={id}
            inputMode="numeric"
            autoComplete="off"
            value={serie.desde}
            onChange={(e) => onCambiar({ ...serie, desde: numero(e.target.value) })}
            className={cn(CAMPO, NUM)}
          />
        )}
      </Campo>
      <Campo etiqueta="Hasta" opcional>
        {(id) => (
          <input
            id={id}
            inputMode="numeric"
            autoComplete="off"
            value={serie.hasta}
            onChange={(e) => onCambiar({ ...serie, hasta: numero(e.target.value) })}
            className={cn(CAMPO, NUM)}
          />
        )}
      </Campo>
      <p className="col-span-full text-xs text-muted-foreground">
        Para imprimir solo el texto, dejá vacíos Desde y Hasta.
      </p>
    </div>
  );
}

function SelectorColumna({
  etiqueta,
  columnas,
  valor,
  sinValor,
  onCambiar,
}: {
  etiqueta: string;
  columnas: readonly string[];
  valor: number | null;
  /** Texto de la opción vacía; sin esto la columna es obligatoria. */
  sinValor?: string;
  onCambiar: (columna: number | null) => void;
}) {
  return (
    <Campo etiqueta={etiqueta}>
      {(id) => (
        <select
          id={id}
          value={valor ?? ""}
          onChange={(e) => onCambiar(e.target.value === "" ? null : Number(e.target.value))}
          className={CAMPO}
        >
          {sinValor && <option value="">{sinValor}</option>}
          {columnas.map((c, i) => (
            <option key={i} value={i}>
              {c}
            </option>
          ))}
        </select>
      )}
    </Campo>
  );
}

function QueImprimir({
  lista,
  filtro,
  valores,
  sinCodigo,
  onFiltro,
}: {
  lista: DatosLista;
  filtro: FiltroLista;
  valores: readonly string[];
  sinCodigo: number;
  onFiltro: (f: FiltroLista) => void;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-4 border-t border-border/60 pt-4">
      <legend className="sr-only">Qué imprimir esta vez</legend>
      <p aria-hidden className="text-sm font-semibold text-foreground">
        Qué imprimir esta vez <span className="font-normal text-muted-foreground">· no se guarda en el modelo</span>
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {lista.columnaFiltro !== null && (
          <Campo etiqueta={lista.columnas[lista.columnaFiltro] ?? "Elegir por"}>
            {(id) => (
              <select
                id={id}
                // El índice evita confundir "Todos" con un valor de la lista.
                value={filtro.valor === null ? "" : valores.indexOf(filtro.valor)}
                onChange={(e) =>
                  onFiltro({ ...filtro, valor: e.target.value === "" ? null : (valores[Number(e.target.value)] ?? null) })
                }
                className={CAMPO}
              >
                <option value="">Todos</option>
                {valores.map((v, i) => (
                  <option key={v} value={i}>
                    {v}
                  </option>
                ))}
              </select>
            )}
          </Campo>
        )}
        <Campo etiqueta="Buscar en el código">
          {(id) => (
            <input
              id={id}
              type="search"
              autoComplete="off"
              value={filtro.buscar}
              onChange={(e) => onFiltro({ ...filtro, buscar: e.target.value })}
              className={CAMPO}
            />
          )}
        </Campo>
      </div>
      {sinCodigo > 0 && (
        <Aviso tono="amber" role="status">
          <span className={NUM}>{fmtEntero.format(sinCodigo)}</span>{" "}
          {sinCodigo === 1 ? "fila sin código no se imprime." : "filas sin código no se imprimen."}
        </Aviso>
      )}
    </fieldset>
  );
}

export function ConfigDatos({
  form,
  filtro,
  valores,
  sinCodigo,
  onCambiar,
  onLista,
  onFiltro,
}: {
  form: Formulario;
  filtro: FiltroLista;
  /** Valores de la columna "Elegir por". */
  valores: readonly string[];
  sinCodigo: number;
  onCambiar: (cambio: Partial<Formulario>) => void;
  onLista: (l: ListaLeida) => void;
  onFiltro: (f: FiltroLista) => void;
}) {
  const idTitulo = useId();
  const { lista } = form;
  return (
    <section className={cn(TARJETA, "border-t-teal-500")} aria-labelledby={idTitulo}>
      <Encabezado icono={Database} titulo="Datos" id={idTitulo} />
      <Segmentado etiqueta="Origen" opciones={ORIGENES} valor={form.origen} onCambiar={(origen) => onCambiar({ origen })} />

      {form.origen === "serie" ? (
        <CamposSerie serie={form.serie} onCambiar={(serie) => onCambiar({ serie })} />
      ) : (
        <>
          <ImportarLista lista={lista} onLeida={onLista} />
          {lista && (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <SelectorColumna
                  etiqueta="Código"
                  columnas={lista.columnas}
                  valor={lista.columnaCodigo}
                  onCambiar={(c) => onCambiar({ lista: { ...lista, columnaCodigo: c ?? 0 } })}
                />
                <SelectorColumna
                  etiqueta="Segunda línea"
                  columnas={lista.columnas}
                  valor={lista.columnaSegunda}
                  sinValor="Sin segunda línea"
                  onCambiar={(c) => onCambiar({ lista: { ...lista, columnaSegunda: c } })}
                />
                <SelectorColumna
                  etiqueta="Elegir por"
                  columnas={lista.columnas}
                  valor={lista.columnaFiltro}
                  sinValor="Sin filtro"
                  onCambiar={(c) => {
                    onCambiar({ lista: { ...lista, columnaFiltro: c } });
                    onFiltro({ ...filtro, valor: null });
                  }}
                />
              </div>
              <QueImprimir lista={lista} filtro={filtro} valores={valores} sinCodigo={sinCodigo} onFiltro={onFiltro} />
            </>
          )}
        </>
      )}
    </section>
  );
}
