import { cn } from "@/lib/utils";

/** Piezas de servidor (sin "use client") para page.tsx / loading.tsx del módulo admin. */

const SKELETON_TONOS = {
  blue: { borde: "border-t-blue-500", chip: "bg-blue-500/15" },
  rose: { borde: "border-t-rose-500", chip: "bg-rose-500/15" },
  violet: { borde: "border-t-violet-500", chip: "bg-violet-500/15" },
  amber: { borde: "border-t-amber-500", chip: "bg-amber-500/15" },
} as const;

export function TablaSkeleton({
  filas = 6,
  columnas = 5,
  tono = "blue",
  etiqueta = "Cargando",
}: {
  filas?: number;
  columnas?: number;
  tono?: keyof typeof SKELETON_TONOS;
  etiqueta?: string;
}) {
  const t = SKELETON_TONOS[tono];
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label={etiqueta}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="h-10 w-full max-w-xs animate-pulse rounded-lg bg-muted" />
        <div className={cn("h-9 w-36 animate-pulse rounded-lg", t.chip)} />
      </div>
      <div
        className={cn(
          "overflow-hidden rounded-xl border border-border/70 border-t-2 bg-card",
          t.borde
        )}
      >
        <div className="flex gap-4 border-b border-border px-4 py-3">
          {Array.from({ length: columnas }, (_, i) => (
            <div key={i} className="h-3 flex-1 animate-pulse rounded bg-muted" />
          ))}
        </div>
        {Array.from({ length: filas }, (_, f) => (
          <div
            key={f}
            className="flex items-center gap-4 border-b border-border/60 px-4 py-3.5 last:border-b-0"
          >
            {Array.from({ length: columnas }, (_, c) => (
              <div
                key={c}
                className={cn(
                  "h-4 flex-1 animate-pulse rounded",
                  c === 1 ? cn(t.chip, "max-w-20 rounded-full") : "bg-muted"
                )}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Encabezado de página admin (título + descripción). */
export function EncabezadoAdmin({
  titulo,
  descripcion,
  children,
}: {
  titulo: string;
  descripcion: string;
  /** Contenido extra (p. ej. link "Volver"). */
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      {children}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{titulo}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{descripcion}</p>
      </div>
    </div>
  );
}

/** Skeleton del encabezado (para loading.tsx). */
export function EncabezadoSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-hidden>
      <div className="h-7 w-64 animate-pulse rounded-md bg-muted" />
      <div className="h-4 w-80 max-w-full animate-pulse rounded-md bg-muted" />
    </div>
  );
}
