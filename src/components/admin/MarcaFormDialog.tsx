"use client";

import { useState } from "react";
import { Loader2, Save } from "lucide-react";
import { colorDeMarca } from "@/components/auth/marca-color";
import {
  Aviso,
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  Dialogo,
  INPUT_CLASS,
} from "@/components/admin/primitivas";
import { codigoDeError, useActualizarMarca, useCrearMarca } from "@/hooks/queries/useAdmin";
import { cn } from "@/lib/utils";
import {
  ActualizarMarcaInputSchema,
  CrearMarcaInputSchema,
  type MarcaAdmin,
} from "@/schemas/admin/admin";

const HEX = /^#[0-9A-Fa-f]{6}$/;

const MENSAJE_CAMPO: Record<string, string> = {
  nombre: "Ingresá el nombre (máximo 60 caracteres).",
  nombreWms: "Ingresá el nombre WMS exacto (máximo 120 caracteres).",
  wmsSellerId: "El seller ID tiene que ser un número entero positivo.",
  color: "El color tiene que tener el formato #RRGGBB.",
};

function primerError(error: {
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>;
}): string {
  const issue = error.issues[0];
  const campo = typeof issue?.path[0] === "string" ? issue.path[0] : "";
  return MENSAJE_CAMPO[campo] ?? issue?.message ?? "Revisá los datos.";
}

export interface MarcaFormDialogProps {
  abierto: boolean;
  onCerrar: () => void;
  /** null = crear nueva marca (tipo seller). */
  marca: MarcaAdmin | null;
  onGuardada: (nombre: string) => void;
}

/** Montar con `key` distinta por marca para reiniciar el formulario. */
export function MarcaFormDialog({ abierto, onCerrar, marca, onGuardada }: MarcaFormDialogProps) {
  const crear = useCrearMarca();
  const actualizar = useActualizarMarca();
  const mutacion = marca ? actualizar : crear;

  /** Marcas de sistema (sin_marca / sin_seller): solo se edita el color. */
  const soloColor = marca !== null && marca.tipo !== "seller";
  const [nombre, setNombre] = useState(marca?.nombre ?? "");
  const [nombreWms, setNombreWms] = useState(marca?.nombreWms ?? "");
  const [sellerId, setSellerId] = useState(marca?.wmsSellerId?.toString() ?? "");
  const [color, setColor] = useState(marca?.color ?? "");
  const [errorLocal, setErrorLocal] = useState<string | null>(null);

  const colorValido = HEX.test(color);
  const colorMuestra = colorValido
    ? color
    : marca
      ? colorDeMarca({ id: marca.id, color: null })
      : "#3B82F6";

  function cerrar() {
    if (mutacion.isPending) return;
    setErrorLocal(null);
    crear.reset();
    actualizar.reset();
    onCerrar();
  }

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorLocal(null);
    crear.reset();
    actualizar.reset();

    const colorFinal = color.trim() === "" ? null : color.trim();
    const sellerFinal = sellerId.trim() === "" ? null : Number(sellerId.trim());

    if (marca) {
      const parsed = ActualizarMarcaInputSchema.safeParse(
        soloColor
          ? { color: colorFinal }
          : { nombre, nombreWms, wmsSellerId: sellerFinal, color: colorFinal }
      );
      if (!parsed.success) {
        setErrorLocal(primerError(parsed.error));
        return;
      }
      actualizar.mutate(
        { id: marca.id, ...parsed.data },
        { onSuccess: (m) => onGuardada(m.nombre) }
      );
    } else {
      const parsed = CrearMarcaInputSchema.safeParse({
        nombre,
        nombreWms,
        wmsSellerId: sellerFinal,
        color: colorFinal,
      });
      if (!parsed.success) {
        setErrorLocal(primerError(parsed.error));
        return;
      }
      crear.mutate(parsed.data, { onSuccess: (m) => onGuardada(m.nombre) });
    }
  }

  const mensajeError = errorLocal ?? mutacion.error?.message ?? null;
  const yaExiste = codigoDeError(mutacion.error) === "YA_EXISTE";

  return (
    <Dialogo
      abierto={abierto}
      onCerrar={cerrar}
      titulo={marca ? `Editar ${marca.nombre}` : "Nueva marca"}
      descripcion={
        soloColor
          ? "Marca de sistema: solo se puede cambiar el color."
          : "El nombre WMS tiene que coincidir exactamente con la razón social del WMS."
      }
    >
      <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="marca-nombre" className="text-sm font-medium text-foreground">
            Nombre
          </label>
          <input
            id="marca-nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            maxLength={60}
            required={!soloColor}
            readOnly={soloColor}
            aria-readonly={soloColor}
            aria-describedby={soloColor ? "marca-nombre-nota" : undefined}
            autoFocus={!soloColor}
            disabled={mutacion.isPending}
            className={cn(INPUT_CLASS, soloColor && "cursor-not-allowed bg-muted/50 text-muted-foreground")}
          />
          {soloColor && (
            <p id="marca-nombre-nota" className="text-xs text-amber-700 dark:text-amber-300">
              Marca de sistema: solo se puede cambiar el color.
            </p>
          )}
        </div>

        {!soloColor && (
          <>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="marca-wms" className="text-sm font-medium text-foreground">
                Nombre WMS <span className="font-normal text-muted-foreground">(razón social)</span>
              </label>
              <input
                id="marca-wms"
                value={nombreWms}
                onChange={(e) => setNombreWms(e.target.value)}
                maxLength={120}
                required
                spellCheck={false}
                disabled={mutacion.isPending}
                className={cn(INPUT_CLASS, "font-mono")}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="marca-seller" className="text-sm font-medium text-foreground">
                Seller ID <span className="font-normal text-muted-foreground">(opcional)</span>
              </label>
              <input
                id="marca-seller"
                value={sellerId}
                onChange={(e) => setSellerId(e.target.value.replace(/[^\d]/g, ""))}
                inputMode="numeric"
                disabled={mutacion.isPending}
                className={cn(INPUT_CLASS, "font-mono tabular-nums tracking-tight")}
              />
            </div>
          </>
        )}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="marca-color-hex" className="text-sm font-medium text-foreground">
            Color <span className="font-normal text-muted-foreground">(vacío = automático)</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              aria-label="Elegir color"
              value={colorMuestra.toLowerCase()}
              onChange={(e) => setColor(e.target.value.toUpperCase())}
              disabled={mutacion.isPending}
              className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-border bg-background p-1"
            />
            <input
              id="marca-color-hex"
              value={color}
              onChange={(e) => setColor(e.target.value.trim())}
              placeholder={colorMuestra}
              maxLength={7}
              spellCheck={false}
              disabled={mutacion.isPending}
              className={cn(INPUT_CLASS, "font-mono uppercase")}
            />
            {color !== "" && (
              <button
                type="button"
                onClick={() => setColor("")}
                disabled={mutacion.isPending}
                className={cn(BOTON_SECUNDARIO, "h-10 shrink-0")}
              >
                Automático
              </button>
            )}
          </div>
        </div>

        {mensajeError && (
          <Aviso tono={yaExiste ? "amber" : "rose"} role="alert">
            {mensajeError}
          </Aviso>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={cerrar} disabled={mutacion.isPending} className={BOTON_SECUNDARIO}>
            Cancelar
          </button>
          <button
            type="submit"
            disabled={mutacion.isPending}
            aria-busy={mutacion.isPending}
            className={BOTON_PRIMARIO}
          >
            {mutacion.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <Save className="h-4 w-4" strokeWidth={1.75} />
            )}
            {marca ? "Guardar" : "Crear marca"}
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
