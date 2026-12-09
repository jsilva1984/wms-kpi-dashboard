import { redirect } from "next/navigation";
import { SinAcceso } from "@/components/auth/SinAcceso";
import { getSesion } from "@/lib/auth/sesion";
import { puede } from "@/lib/auth/permisos";
import type { Permiso } from "@/schemas/auth/permisos";

export interface RequierePermisoProps {
  /** Permiso requerido en al menos una marca. */
  permiso?: Permiso;
  /** Solo administradores (`sesion.esAdmin`). */
  soloAdmin?: boolean;
  /** Nombre del submódulo para el mensaje de "Sin acceso". */
  titulo: string;
  children: React.ReactNode;
}

/**
 * Guarda de servidor. Lee cookies vía `getSesion()`: con cacheComponents
 * DEBE renderizarse dentro de un `<Suspense>`.
 */
export async function RequierePermiso({
  permiso,
  soloAdmin,
  titulo,
  children,
}: RequierePermisoProps) {
  const sesion = await getSesion();
  if (!sesion) redirect("/login");

  if (soloAdmin && !sesion.esAdmin) {
    return <SinAcceso titulo={titulo} />;
  }
  if (permiso && !puede(sesion, permiso)) {
    return <SinAcceso titulo={titulo} permiso={permiso} />;
  }
  return <>{children}</>;
}
