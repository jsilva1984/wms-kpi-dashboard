import { redirect } from "next/navigation";
import { Clock } from "lucide-react";
import { getSesion } from "@/lib/auth/sesion";

/**
 * Guarda de servidor para vistas generales (p. ej. el Resumen): una cuenta
 * recién registrada, sin permisos ni rol admin, ve un aviso de "pendiente".
 * Lee cookies vía `getSesion()`: con cacheComponents va dentro de `<Suspense>`.
 */
export async function RequiereCuentaActiva({ children }: { children: React.ReactNode }) {
  const sesion = await getSesion();
  if (!sesion) redirect("/login");
  if (sesion.esAdmin || sesion.permisos.length > 0) return <>{children}</>;

  return (
    <div
      role="status"
      className="flex flex-col items-start gap-4 rounded-xl border-2 border-dashed border-amber-500/50 bg-amber-500/5 p-6 sm:flex-row sm:items-center"
    >
      <div className="rounded-lg bg-amber-500/15 p-2.5 text-amber-600 dark:text-amber-400">
        <Clock className="h-5 w-5" strokeWidth={1.75} />
      </div>
      <div className="flex-1">
        <h2 className="text-base font-semibold text-foreground">Tu cuenta está pendiente de permisos</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Ya estás registrado como <span className="font-medium text-foreground">{sesion.email}</span>.
          Un administrador tiene que otorgarte acceso a los módulos y marcas que necesitás.
        </p>
      </div>
    </div>
  );
}
