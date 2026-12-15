"use client";

import { useId, useState } from "react";
import { CheckCircle2, Link2, Loader2, Search } from "lucide-react";
import {
  Aviso,
  BOTON_PRIMARIO,
  BOTON_SECUNDARIO,
  Dialogo,
  INPUT_CLASS,
} from "@/components/admin/primitivas";
import { entero, NUM } from "@/components/seguimiento/comunes";
import { useAsociarLocal, useCandidatos } from "@/hooks/queries/useSeguimiento";
import { cn } from "@/lib/utils";
import type { CandidatoCliente, LocalSeguimiento } from "@/schemas/seguimiento/seguimiento";

const CODIGO_RE = /^\d+$/;

const ORIGEN_CANDIDATO: Record<CandidatoCliente["origen"], { texto: string; clase: string }> = {
  maestro: {
    texto: "maestro",
    clase: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  },
  pre_despacho: {
    texto: "pre despacho",
    clase: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  },
};

/** Un local sin cliente: buscador de candidatos o código a mano → asociar. */
function FilaAsociar({
  local,
  importacion,
  onVista,
}: {
  local: LocalSeguimiento;
  importacion: string | null;
  onVista: (id: string) => void;
}) {
  const asociar = useAsociarLocal({ onVista });
  const [q, setQ] = useState(local.enviarA);
  const [codigo, setCodigo] = useState("");
  const { candidatos, buscando, error, habilitado, escribiendo } = useCandidatos(q);
  const idBusqueda = useId();
  const idCodigo = useId();

  const codigoLimpio = codigo.trim();
  const codigoValido = CODIGO_RE.test(codigoLimpio);
  const unidades = local.contenedores.reduce((s, c) => s + c.unidades, 0);

  const enviar = () => {
    if (!codigoValido || asociar.isPending) return;
    asociar.mutate({
      enviarA: local.enviarA,
      clienteCodigo: codigoLimpio,
      ...(importacion ? { importacion } : {}),
    });
  };

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border/70 border-l-4 border-l-amber-500 bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold text-foreground">{local.enviarA}</p>
        <p className="text-xs text-muted-foreground">
          <span className={cn(NUM, "font-semibold text-foreground")}>{entero(local.contenedores.length)}</span>{" "}
          cont. · <span className={cn(NUM, "font-semibold text-foreground")}>{entero(unidades)}</span> uds.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_10rem]">
        <div className="flex flex-col gap-1">
          <label htmlFor={idBusqueda} className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Buscar cliente
          </label>
          <div className="relative">
            <Search
              aria-hidden
              strokeWidth={1.75}
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-blue-500"
            />
            <input
              id={idBusqueda}
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Nombre o código (mín. 2 caracteres)"
              className={cn(INPUT_CLASS, "pl-9")}
              disabled={asociar.isPending}
            />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={idCodigo} className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Código de cliente
          </label>
          <input
            id={idCodigo}
            inputMode="numeric"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") enviar();
            }}
            placeholder="Ej.: 5821"
            aria-invalid={codigoLimpio !== "" && !codigoValido}
            className={cn(
              INPUT_CLASS,
              NUM,
              codigoLimpio !== "" && !codigoValido && "border-rose-500 focus-visible:border-rose-500"
            )}
            disabled={asociar.isPending}
          />
        </div>
      </div>

      {habilitado && (
        <div className="rounded-lg border border-border">
          {buscando && candidatos.length === 0 ? (
            <p className="flex items-center gap-2 px-3 py-2.5 text-xs text-muted-foreground">
              <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin text-blue-500" strokeWidth={1.75} />
              Buscando…
            </p>
          ) : error ? (
            <p className="px-3 py-2.5 text-xs text-rose-600 dark:text-rose-400">{error.message}</p>
          ) : candidatos.length === 0 ? (
            <p className="px-3 py-2.5 text-xs text-muted-foreground">
              {escribiendo ? "Buscando…" : "Sin coincidencias. Podés ingresar el código a mano."}
            </p>
          ) : (
            <ul
              aria-label={`Candidatos para ${local.enviarA}`}
              className={cn("max-h-48 overflow-y-auto", buscando && "opacity-70")}
            >
              {candidatos.map((c) => {
                const elegido = c.codigo === codigoLimpio;
                return (
                  <li key={`${c.origen}-${c.codigo}`}>
                    <button
                      type="button"
                      onClick={() => setCodigo(c.codigo)}
                      aria-pressed={elegido}
                      disabled={asociar.isPending}
                      className={cn(
                        "flex w-full items-center gap-2 border-b border-border/60 px-3 py-2 text-left text-sm last:border-b-0 hover:bg-blue-500/5 focus-visible:bg-blue-500/10 focus-visible:outline-none",
                        elegido && "bg-blue-500/10"
                      )}
                    >
                      <span className={cn(NUM, "w-14 shrink-0 font-semibold text-blue-600 dark:text-blue-400")}>
                        {c.codigo}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-foreground">{c.nombre}</span>
                      <span
                        className={cn(
                          "shrink-0 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold",
                          ORIGEN_CANDIDATO[c.origen].clase
                        )}
                      >
                        {ORIGEN_CANDIDATO[c.origen].texto}
                      </span>
                      {elegido && (
                        <CheckCircle2 aria-hidden className="h-4 w-4 shrink-0 text-emerald-500" strokeWidth={1.75} />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {asociar.error && (
        <Aviso tono="rose" role="alert">
          {asociar.error.message}
        </Aviso>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={enviar}
          disabled={!codigoValido || asociar.isPending}
          aria-busy={asociar.isPending}
          className={BOTON_PRIMARIO}
        >
          {asociar.isPending ? (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <Link2 aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          )}
          {asociar.isPending ? "Asociando…" : "Asociar"}
          {codigoValido && !asociar.isPending && <span className={NUM}>{codigoLimpio}</span>}
        </button>
      </div>
    </li>
  );
}

/** Diálogo con un buscador por cada local de ENVIAR A sin cliente asociado. */
export function AsociarLocalesDialog({
  abierto,
  onCerrar,
  locales,
  importacion,
  onVista,
}: {
  abierto: boolean;
  onCerrar: () => void;
  /** Locales con `clienteCodigo === null` (se actualiza solo al asociar). */
  locales: readonly LocalSeguimiento[];
  importacion: string | null;
  /** Fija la vista en la importación de la respuesta. */
  onVista: (id: string) => void;
}) {
  return (
    <Dialogo
      abierto={abierto}
      onCerrar={onCerrar}
      titulo="Asociar locales a clientes"
      descripcion="Elegí el cliente del maestro o del Pre despacho, o ingresá el código a mano. Se guarda y se usa en los próximos Excel."
      acento="amber"
      ancho="3xl"
    >
      <div className="flex max-h-[65vh] flex-col gap-3 overflow-y-auto pr-1">
        {locales.length === 0 ? (
          <Aviso tono="emerald" role="status">
            Todos los locales de ENVIAR A tienen cliente asociado.
          </Aviso>
        ) : (
          <ul className="flex flex-col gap-3">
            {locales.map((l) => (
              <FilaAsociar key={l.enviarA} local={l} importacion={importacion} onVista={onVista} />
            ))}
          </ul>
        )}
      </div>
      <div className="flex justify-end">
        <button type="button" onClick={onCerrar} className={BOTON_SECUNDARIO}>
          Cerrar
        </button>
      </div>
    </Dialogo>
  );
}
