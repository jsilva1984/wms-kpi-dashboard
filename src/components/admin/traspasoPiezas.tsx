"use client";

import { CheckCircle2, FileJson, XCircle } from "lucide-react";
import type { z } from "zod";

import { Aviso, NUM_CLASS } from "@/components/admin/primitivas";
import type { FilaComparacion } from "@/lib/expedicion/traspaso";
import { fmtEntero, fmtFechaHora } from "@/lib/format";
import { cn } from "@/lib/utils";

export const fechaHora = (iso: string) => fmtFechaHora.format(new Date(iso)).replace(",", "");

export type Eleccion<T> =
  | { fase: "vacio" }
  | { fase: "leyendo"; nombre: string }
  | { fase: "error"; nombre: string; mensaje: string }
  | { fase: "listo"; nombre: string; datos: T };

export async function leerArchivo<T>(archivo: File, schema: z.ZodType<T>): Promise<Eleccion<T>> {
  const nombre = archivo.name;
  let json: unknown;
  try {
    json = JSON.parse(await archivo.text());
  } catch {
    return { fase: "error", nombre, mensaje: "No se pudo leer como JSON. Puede estar incompleto o ser otro archivo." };
  }
  const r = schema.safeParse(json);
  if (r.success) return { fase: "listo", nombre, datos: r.data };
  const lugar = r.error.issues[0]?.path.join(".");
  return {
    fase: "error",
    nombre,
    mensaje: `No es un archivo de traspaso válido${lugar ? ` (revisá "${lugar}")` : ""}.`,
  };
}

export function SelectorArchivo<T>({
  eleccion,
  leidoEn,
  bloqueado,
  onElegir,
}: {
  eleccion: Eleccion<T>;
  leidoEn: string | null;
  bloqueado: boolean;
  onElegir: (archivo: File) => Promise<void>;
}) {
  const bloquearArchivo = bloqueado || eleccion.fase === "leyendo";
  return (
    <>
      <label
        className={cn(
          "flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border bg-card px-4 py-6 text-center transition-colors duration-150 ease-out focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/30",
          bloquearArchivo ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-blue-500/50 hover:bg-blue-500/5"
        )}
      >
        <FileJson aria-hidden className="h-5 w-5 text-blue-600 dark:text-blue-400" strokeWidth={1.75} />
        <span className="text-sm font-medium text-foreground">
          {eleccion.fase === "vacio"
            ? "Elegí el archivo .json del traspaso"
            : eleccion.fase === "leyendo"
              ? `Leyendo ${eleccion.nombre}…`
              : eleccion.nombre}
        </span>
        {leidoEn && (
          <span className="text-xs text-muted-foreground">
            Leído del Panel el <span className={NUM_CLASS}>{fechaHora(leidoEn)}</span>
          </span>
        )}
        <input
          type="file"
          accept=".json,application/json"
          className="sr-only"
          disabled={bloquearArchivo}
          onChange={(e) => {
            const archivo = e.target.files?.[0];
            // Permite volver a elegir el mismo archivo ya corregido.
            e.target.value = "";
            if (archivo) void onElegir(archivo);
          }}
        />
      </label>

      {eleccion.fase === "error" && (
        <Aviso tono="rose" role="alert">
          {eleccion.mensaje}
        </Aviso>
      )}
    </>
  );
}

export function TablaCantidades({
  filas,
  conArchivo,
  conTablero = true,
}: {
  filas: readonly FilaComparacion[];
  conArchivo: boolean;
  /** false = todavía no hay con qué comparar. */
  conTablero?: boolean;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-muted-foreground">
            <th scope="col" className="px-4 py-2.5 text-left font-semibold">
              Dato
            </th>
            {conArchivo && (
              <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                En el archivo
              </th>
            )}
            <th scope="col" className="px-4 py-2.5 text-right font-semibold">
              En el tablero
            </th>
            {conArchivo && conTablero && (
              <th scope="col" className="px-4 py-2.5 text-left font-semibold">
                Resultado
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => {
            const Icono = f.coincide ? CheckCircle2 : XCircle;
            return (
              <tr key={f.clave} className="border-b border-border/60 last:border-b-0">
                <th scope="row" className="px-4 py-2.5 text-left font-medium text-foreground">
                  {f.etiqueta}
                </th>
                {conArchivo && (
                  <td className={cn(NUM_CLASS, "px-4 py-2.5 text-right text-foreground")}>
                    {f.archivo === null ? "" : fmtEntero.format(f.archivo)}
                  </td>
                )}
                <td className={cn(NUM_CLASS, "px-4 py-2.5 text-right font-semibold text-foreground")}>
                  {f.tablero === null ? "" : fmtEntero.format(f.tablero)}
                </td>
                {conArchivo && conTablero && (
                  <td className="px-4 py-2.5">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 whitespace-nowrap font-medium",
                        f.coincide ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"
                      )}
                    >
                      <Icono aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                      {f.coincide ? "Coincide" : "No coincide"}
                    </span>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
