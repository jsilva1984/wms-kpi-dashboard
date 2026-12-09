import { Lock } from "lucide-react";

export interface SinAccesoProps {
  /** Nombre visible del submódulo (p. ej. "Status No Ecom · Por Fecha"). */
  titulo: string;
  /** Clave del permiso requerido; si se omite, se asume acceso solo de administrador. */
  permiso?: string;
}

export function SinAcceso({ titulo, permiso }: SinAccesoProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-4 rounded-xl border-2 border-dashed border-rose-500/50 bg-rose-500/5 p-6 sm:flex-row sm:items-center"
    >
      <div className="rounded-lg bg-rose-500/15 p-2.5 text-rose-600 dark:text-rose-400">
        <Lock className="h-5 w-5" strokeWidth={1.75} />
      </div>
      <div className="flex-1">
        <h2 className="text-base font-semibold text-foreground">Sin acceso a {titulo}</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {permiso ? (
            <>
              Pedile a un administrador el permiso{" "}
              <code className="rounded bg-rose-500/10 px-1.5 py-0.5 font-mono text-xs font-semibold text-rose-700 dark:text-rose-300">
                {permiso}
              </code>{" "}
              para alguna marca.
            </>
          ) : (
            <>Esta sección es exclusiva para administradores.</>
          )}
        </p>
      </div>
    </div>
  );
}
