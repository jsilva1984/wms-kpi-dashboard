"use client";

import { useId } from "react";
import { usePathname } from "next/navigation";
import { ChevronDown, Store } from "lucide-react";
import { useMarca } from "@/components/auth/MarcaProvider";
import { colorDeMarca } from "@/components/auth/marca-color";
import { findNavItem } from "@/components/layout/nav-items";
import { useSesion } from "@/hooks/queries/useSesion";
import { marcasObjConPermiso } from "@/lib/auth/permisos";

/**
 * Selector global de marca. Solo aparece en pantallas cuyo item de menú
 * declara `permiso`; las opciones son las marcas donde el usuario lo tiene.
 */
export function MarcaSelector() {
  const pathname = usePathname();
  const selectId = useId();
  const { data: sesion } = useSesion();
  const { marcaSeleccionada, setMarcaSeleccionada } = useMarca();

  const permiso = findNavItem(pathname)?.permiso;
  if (!permiso) return null;

  if (!sesion) {
    return <div className="h-9 w-40 animate-pulse rounded-lg bg-muted" aria-hidden />;
  }

  const opciones = marcasObjConPermiso(sesion, permiso);
  if (opciones.length === 0) return null;

  if (opciones.length === 1) {
    const marca = opciones[0]!;
    const color = colorDeMarca(marca);
    return (
      <div
        className="inline-flex h-9 max-w-[200px] items-center gap-2 rounded-lg border px-3 text-sm font-semibold text-foreground"
        style={{ borderColor: `${color}55`, backgroundColor: `${color}14` }}
        title={`Marca: ${marca.nombre}`}
      >
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
        <span className="sr-only">Marca: </span>
        <span className="truncate">{marca.nombre}</span>
      </div>
    );
  }

  // Si la marca guardada no está entre las opciones de esta pantalla, usar "todas".
  const valor = opciones.some((m) => m.id === marcaSeleccionada) ? marcaSeleccionada : "todas";
  const actual = opciones.find((m) => m.id === valor);
  const colorActual = actual ? colorDeMarca(actual) : "#3B82F6";

  return (
    <div className="flex items-center gap-2">
      <label
        htmlFor={selectId}
        className="hidden text-xs font-medium text-muted-foreground lg:inline"
      >
        Marca
      </label>
      <div className="relative">
        <span
          aria-hidden
          className="pointer-events-none absolute left-3 top-1/2 flex -translate-y-1/2 items-center"
        >
          {actual ? (
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: colorActual }}
            />
          ) : (
            <Store className="h-4 w-4 text-blue-600 dark:text-blue-400" strokeWidth={1.75} />
          )}
        </span>
        <select
          id={selectId}
          aria-label="Marca"
          value={valor}
          onChange={(e) => setMarcaSeleccionada(e.target.value)}
          className="h-9 max-w-[220px] cursor-pointer appearance-none truncate rounded-lg border border-blue-500/30 bg-blue-500/5 pl-8 pr-8 text-sm font-semibold text-foreground transition-colors duration-150 ease-out hover:bg-blue-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="todas">Todas mis marcas ({opciones.length})</option>
          {opciones.map((m) => (
            <option key={m.id} value={m.id} style={{ color: colorDeMarca(m) }}>
              ● {m.nombre}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600 dark:text-blue-400"
          strokeWidth={1.75}
        />
      </div>
    </div>
  );
}
