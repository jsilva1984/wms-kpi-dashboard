"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Aviso } from "@/components/admin/primitivas";
import { CodigoHoja, NombreLocal } from "@/components/expedicion/compartidos";
import { BOTON_TEAL_SUAVE, fechaCorta, NUM, textoActualizado } from "@/components/expedicion/comunes";
import { FILA_CLASS, TABLA_CLASS, Th } from "@/components/noecom/TablaMetricas";
import {
  estadoDe,
  ETIQUETA_ESTADO_ESCANEO,
  minutosDe,
  separarBultos,
  textoSinEscanear,
  type BultoEscaneo,
  type EstadoEscaneo,
} from "@/lib/expedicion/escaneos";
import { fmtEntero, fmtFechaHora } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ETIQUETA_TIPO_BULTO, type Escaneo } from "@/schemas/expedicion/controlBultos";

const TD = "px-3 py-2.5 align-top";
const COLUMNAS = 6;

type Tono = "emerald" | "amber" | "blue" | "rose";

const CHIP: Record<Tono, string> = {
  emerald: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  amber: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  blue: "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  rose: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
};
const TITULO: Record<Tono, string> = {
  emerald: "text-emerald-700 dark:text-emerald-300",
  amber: "text-amber-800 dark:text-amber-300",
  blue: "text-blue-700 dark:text-blue-300",
  rose: "text-rose-700 dark:text-rose-300",
};
const TONO_ESTADO: Record<EstadoEscaneo, Tono> = { completo: "emerald", incompleto: "amber", abierto: "blue" };

function Chip({ tono, children }: { tono: Tono; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold", CHIP[tono])}>
      {children}
    </span>
  );
}

/* ---------------- Detalle ---------------- */

function Grupo({ titulo, cantidad, tono, children }: { titulo: string; cantidad: number; tono: Tono; children: React.ReactNode }) {
  if (cantidad === 0) return null;
  return (
    <section>
      <h3 className={cn("text-xs font-semibold tracking-wide uppercase", TITULO[tono])}>
        {titulo} <span className={NUM}>({fmtEntero.format(cantidad)})</span>
      </h3>
      <ul className="mt-2 grid grid-cols-2 gap-2 xl:grid-cols-3">{children}</ul>
    </section>
  );
}

function Item({ codigo, tono, children }: { codigo: string; tono: Tono; children: React.ReactNode }) {
  return (
    <li className={cn("rounded-lg border px-3 py-2", CHIP[tono])}>
      <span className={cn(NUM, "block text-sm font-semibold break-all text-foreground")}>{codigo}</span>
      <span className="flex flex-wrap gap-x-2 text-xs">{children}</span>
    </li>
  );
}

function Referencia({ bulto }: { bulto: BultoEscaneo }) {
  return (
    <span className="text-muted-foreground">
      {ETIQUETA_TIPO_BULTO[bulto.tipo]} <span className={NUM}>{bulto.referencia}</span>
    </span>
  );
}

/** Hora (con fecha si fue otro día que el inicio) y quién, si no fue el que inició el control. */
function Lectura({ escaneo, leidoEn, leidoPor }: { escaneo: Escaneo; leidoEn: string; leidoPor: string | null }) {
  return (
    <>
      <span className={NUM}>{textoActualizado(leidoEn, Date.parse(escaneo.iniciadoEn))}</span>
      {leidoPor && leidoPor !== escaneo.iniciadoPor && <span>{leidoPor}</span>}
    </>
  );
}

function Detalle({ escaneo: e }: { escaneo: Escaneo }) {
  const { sinEscanear, escaneados } = separarBultos(e);
  const texto = textoSinEscanear(e);
  const tonoSinEscanear: Tono = texto === "Falta" ? "amber" : "blue";
  return (
    <div className="flex flex-col gap-4">
      {e.avisos.length > 0 && (
        <Aviso tono="amber">
          <ul className="flex flex-col gap-1">
            {e.avisos.map((a, i) => (
              <li key={`${i}-${a}`}>{a}</li>
            ))}
          </ul>
        </Aviso>
      )}
      <Grupo titulo={texto === "Falta" ? "Faltan" : "Pendientes"} cantidad={sinEscanear.length} tono={tonoSinEscanear}>
        {sinEscanear.map((b) => (
          <Item key={`${b.tipo}-${b.referencia}-${b.codigo}`} codigo={b.codigo} tono={tonoSinEscanear}>
            <Referencia bulto={b} />
            <span className="font-semibold">{texto}</span>
          </Item>
        ))}
      </Grupo>
      <Grupo titulo="Escaneados" cantidad={escaneados.length} tono="emerald">
        {escaneados.map((b) => (
          <Item key={`${b.tipo}-${b.referencia}-${b.codigo}`} codigo={b.codigo} tono="emerald">
            <Referencia bulto={b} />
            {b.leidoEn && <Lectura escaneo={e} leidoEn={b.leidoEn} leidoPor={b.leidoPor} />}
          </Item>
        ))}
      </Grupo>
      <Grupo titulo="Ajenos" cantidad={e.ajenos.length} tono="rose">
        {e.ajenos.map((a, i) => (
          <Item key={`${i}-${a.codigo}`} codigo={a.codigo} tono="rose">
            <span className="font-semibold">No es de esta hoja</span>
            <Lectura escaneo={e} leidoEn={a.leidoEn} leidoPor={a.leidoPor} />
          </Item>
        ))}
      </Grupo>
    </div>
  );
}

/* ---------------- Tabla ---------------- */

function Fila({ escaneo: e }: { escaneo: Escaneo }) {
  const idDetalle = useId();
  const [abierto, setAbierto] = useState(false);
  const estado = estadoDe(e);
  const minutos = minutosDe(e);
  const escaneados = separarBultos(e).escaneados.length;

  return (
    <>
      <tr className={FILA_CLASS}>
        <th scope="row" className={cn(TD, "text-left font-normal whitespace-nowrap")}>
          <CodigoHoja id={e.hojaId} className="block text-foreground" />
          <span className={cn(NUM, "block text-xs text-muted-foreground")}>{fechaCorta(e.hojaFecha)}</span>
        </th>
        <td className={cn(TD, "min-w-52 text-foreground")}>
          <NombreLocal local={e.local} />
        </td>
        <td className={cn(TD, "whitespace-nowrap")}>
          <span className={cn(NUM, "block text-foreground")}>{fmtFechaHora.format(new Date(e.iniciadoEn))}</span>
          <span className="block text-xs text-muted-foreground">
            {e.iniciadoPor ?? "Sin usuario"}
            {minutos !== null && (
              <>
                {" · "}
                <span className={NUM}>{minutos === 0 ? "<1" : fmtEntero.format(minutos)}</span> min
              </>
            )}
          </span>
        </td>
        <td className={cn(TD, NUM, "text-right whitespace-nowrap")}>
          <span className={cn("font-semibold", TITULO[TONO_ESTADO[estado]])}>{fmtEntero.format(escaneados)}</span>
          <span className="text-muted-foreground"> / {fmtEntero.format(e.bultos.length)}</span>
        </td>
        <td className={TD}>
          <span className="flex flex-wrap gap-1.5">
            <Chip tono={TONO_ESTADO[estado]}>{ETIQUETA_ESTADO_ESCANEO[estado]}</Chip>
            {e.ajenos.length > 0 && (
              <Chip tono="rose">
                <span className={NUM}>{fmtEntero.format(e.ajenos.length)}</span> {e.ajenos.length === 1 ? "ajeno" : "ajenos"}
              </Chip>
            )}
          </span>
        </td>
        <td className={cn(TD, "text-right")}>
          <button
            type="button"
            onClick={() => setAbierto((v) => !v)}
            aria-expanded={abierto}
            aria-controls={idDetalle}
            className={BOTON_TEAL_SUAVE}
          >
            Detalle
            <span className="sr-only"> de HDR-{e.hojaId}</span>
            <ChevronDown
              aria-hidden
              strokeWidth={1.75}
              className={cn("h-3.5 w-3.5 transition-transform duration-150 ease-out", abierto && "rotate-180")}
            />
          </button>
        </td>
      </tr>
      <tr id={idDetalle} hidden={!abierto} className="border-b border-border/60 bg-teal-500/5">
        {abierto && (
          <td colSpan={COLUMNAS} className="px-5 py-4">
            <Detalle escaneo={e} />
          </td>
        )}
      </tr>
    </>
  );
}

export function TablaEscaneos({ escaneos }: { escaneos: readonly Escaneo[] }) {
  return (
    <div className="overflow-x-auto">
      <table className={cn(TABLA_CLASS, "min-w-[920px]")}>
        <thead>
          <tr>
            <Th>Hoja</Th>
            <Th>Local</Th>
            <Th>Control</Th>
            <Th numerico>Bultos</Th>
            <Th>Resultado</Th>
            <Th>
              <span className="sr-only">Detalle</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {escaneos.map((e) => (
            <Fila key={e.id} escaneo={e} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
