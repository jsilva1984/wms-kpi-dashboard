"use client";

import { useEffect, useMemo, useState } from "react";
import { ConfigDatos } from "@/components/expedicion/generador/ConfigDatos";
import { ConfigDiseno } from "@/components/expedicion/generador/ConfigDiseno";
import {
  armarLista,
  formularioDe,
  hayCambios,
  MODELO_NUEVO,
  normalizarDiseno,
  primerProblema,
  type Formulario,
} from "@/components/expedicion/generador/formulario";
import { EditorSkeleton } from "@/components/expedicion/generador/GeneradorSkeleton";
import { GuardarModelo, type ModeloGuardado } from "@/components/expedicion/generador/GuardarModelo";
import { PanelImpresion } from "@/components/expedicion/generador/PanelImpresion";
import type { Impresion } from "@/components/expedicion/generador/useImpresion";
import { VistaPrevia } from "@/components/expedicion/generador/VistaPrevia";
import { ErrorCarga } from "@/components/noecom/Estados";
import { useModelo } from "@/hooks/queries/useGenerador";
import type { ImpresoraZebra } from "@/hooks/useImpresoraZebra";
import {
  esTextoFijo,
  hojasDe,
  porHoja,
  problemaDeRenglones,
  renglonesDe,
  valoresDeColumna,
  type FiltroLista,
  type RenglonEtiqueta,
} from "@/lib/expedicion/generador";
import {
  DatosModeloSchema,
  DisenoEtiquetaSchema,
  type GuardarModeloBody,
  type ModeloDetalle,
} from "@/schemas/expedicion/generador";

export interface PropsEditor {
  zebra: ImpresoraZebra;
  impresion: Impresion;
  /** Avisa si hay cambios sin guardar. Tiene que ser estable. */
  onSucio: (sucio: boolean) => void;
  onGuardado: (id: number) => void;
  onEliminado: () => void;
  onRecargar: (id: number) => void;
}

const SIN_RENGLONES: { renglones: RenglonEtiqueta[]; sinCodigo: number } = { renglones: [], sinCodigo: 0 };
const SIN_HOJAS: RenglonEtiqueta[][] = [];
const SIN_VALORES: string[] = [];

/** Configuración, vista previa e impresión. Se monta con `key` por cada modelo que se abre; guardar no lo reinicia. */
export function Editor({
  inicial,
  zebra,
  impresion,
  onSucio,
  onGuardado,
  onEliminado,
  onRecargar,
}: PropsEditor & { inicial: ModeloDetalle | null }) {
  const [form, setForm] = useState<Formulario>(() => formularioDe(inicial?.modelo ?? MODELO_NUEVO));
  const [guardado, setGuardado] = useState<ModeloGuardado | null>(inicial);
  const [base, setBase] = useState<GuardarModeloBody>(inicial?.modelo ?? MODELO_NUEVO);
  const [filtro, setFiltro] = useState<FiltroLista>({ valor: null, buscar: "" });

  const datos = form.origen === "serie" ? form.serie : form.lista;
  const diseno = useMemo(() => normalizarDiseno(form.diseno), [form.diseno]);

  const problemaDatos = useMemo(
    () => (datos ? primerProblema(DatosModeloSchema.safeParse(datos)) : "Elegí el Excel con la lista."),
    [datos]
  );
  const problemaDiseno = useMemo(() => primerProblema(DisenoEtiquetaSchema.safeParse(diseno)), [diseno]);

  const valores = useMemo(
    () => (datos?.origen === "lista" && datos.columnaFiltro !== null ? valoresDeColumna(datos.filas, datos.columnaFiltro) : SIN_VALORES),
    [datos]
  );
  // Al reemplazar la lista el valor elegido puede dejar de existir.
  const valor = filtro.valor !== null && valores.includes(filtro.valor) ? filtro.valor : null;
  const { buscar } = filtro;

  const { renglones, sinCodigo } = useMemo(
    () => (datos && !problemaDatos ? renglonesDe(datos, { valor, buscar }) : SIN_RENGLONES),
    [datos, problemaDatos, valor, buscar]
  );
  const problemaRenglones = useMemo(() => problemaDeRenglones(diseno, renglones), [diseno, renglones]);
  const problema =
    problemaDatos ??
    problemaDiseno ??
    (renglones.length === 0 ? "No hay etiquetas para imprimir con lo que elegiste." : problemaRenglones);
  const fijo = datos !== null && esTextoFijo(datos);
  const hojas = useMemo(() => {
    if (problema) return SIN_HOJAS;
    // El texto fijo va en las dos mitades.
    return hojasDe(diseno, fijo && porHoja(diseno) === 2 ? [...renglones, ...renglones] : renglones);
  }, [problema, diseno, renglones, fijo]);

  const sucio = hayCambios(form.nombre, diseno, datos, base);
  useEffect(() => {
    onSucio(sucio);
    return () => onSucio(false);
  }, [sucio, onSucio]);

  const cambiar = (cambio: Partial<Formulario>) => setForm((f) => ({ ...f, ...cambio }));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,23rem)] lg:grid-rows-[auto_1fr]">
      <div className="flex min-w-0 flex-col gap-6">
        <ConfigDatos
          form={form}
          filtro={{ valor, buscar }}
          valores={valores}
          sinCodigo={sinCodigo}
          onCambiar={cambiar}
          onLista={(leida) => setForm((f) => ({ ...f, lista: armarLista(f.lista, leida) }))}
          onFiltro={setFiltro}
        />
        <ConfigDiseno diseno={form.diseno} onCambiar={(d) => cambiar({ diseno: d })} />
      </div>

      <VistaPrevia
        diseno={diseno}
        hojas={hojas}
        problema={problema}
        className="min-w-0 self-start lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1"
      />

      <div className="flex min-w-0 flex-col gap-6 lg:col-start-1">
        <GuardarModelo
          nombre={form.nombre}
          diseno={diseno}
          datos={datos}
          guardado={guardado}
          sucio={sucio}
          onNombre={(nombre) => cambiar({ nombre })}
          onGuardado={(detalle, enviado) => {
            setGuardado(detalle);
            setBase(enviado);
            onGuardado(detalle.id);
          }}
          onEliminado={onEliminado}
          onRecargar={onRecargar}
        />
        <PanelImpresion
          diseno={diseno}
          renglones={renglones}
          hojas={hojas}
          problema={problema}
          zebra={zebra}
          impresion={impresion}
        />
      </div>
    </div>
  );
}

/** Pide el modelo y abre el editor con la primera respuesta fresca; los refetch posteriores no lo tocan. */
export function EditorDeModelo({ id, ...props }: PropsEditor & { id: number }) {
  const query = useModelo(id);
  const [inicial, setInicial] = useState<ModeloDetalle | null>(null);
  if (!inicial && query.isSuccess && query.isFetchedAfterMount && !query.isFetching) setInicial(query.data);

  if (inicial) return <Editor inicial={inicial} {...props} />;
  if (query.isError) {
    return (
      <ErrorCarga
        titulo="No se pudo abrir el modelo"
        error={query.error}
        onReintentar={() => void query.refetch()}
        reintentando={query.isFetching}
      />
    );
  }
  return <EditorSkeleton />;
}
