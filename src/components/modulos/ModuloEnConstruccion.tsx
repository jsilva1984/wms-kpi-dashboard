"use client";

import {
  Construction,
  Factory,
  ShieldCheck,
  ShoppingCart,
  Truck,
  type LucideIcon,
  Gauge,
  MapPin,
  PackageCheck,
  PackageOpen,
  Recycle,
  Ship,
  Tag,
  Workflow,
} from "lucide-react";
import { useMarca } from "@/components/auth/MarcaProvider";
import { colorDeMarca } from "@/components/auth/marca-color";
import { useSesion } from "@/hooks/queries/useSesion";
import { marcasObjConPermiso } from "@/lib/auth/permisos";
import { cn } from "@/lib/utils";
import { moduloDePermiso, type Modulo, type Permiso } from "@/schemas/auth/permisos";

type Tema = Modulo | "admin";

const TEMAS: Record<Tema, { icon: LucideIcon; iconBox: string; borde: string }> = {
  noecom: {
    icon: Truck,
    iconBox: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    borde: "border-t-emerald-500",
  },
  ecom: {
    icon: ShoppingCart,
    iconBox: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
    borde: "border-t-violet-500",
  },
  produccion: {
    icon: Factory,
    iconBox: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
    borde: "border-t-amber-500",
  },
  productividad: {
    icon: Gauge,
    iconBox: "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400",
    borde: "border-t-cyan-500",
  },
  remanentes: {
    icon: Recycle,
    iconBox: "bg-teal-500/15 text-teal-600 dark:text-teal-400",
    borde: "border-t-teal-500",
  },
  carga_inicial: {
    icon: PackageOpen,
    iconBox: "bg-orange-500/15 text-orange-600 dark:text-orange-400",
    borde: "border-t-orange-500",
  },
  despacho: {
    icon: PackageCheck,
    iconBox: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
    borde: "border-t-sky-500",
  },
  exportaciones: {
    icon: Ship,
    iconBox: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400",
    borde: "border-t-indigo-500",
  },
  expedicion: {
    icon: Truck,
    iconBox: "bg-teal-500/15 text-teal-600 dark:text-teal-400",
    borde: "border-t-teal-500",
  },
  precios: {
    icon: Tag,
    iconBox: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
    borde: "border-t-amber-500",
  },
  ciclo: {
    icon: Workflow,
    iconBox: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
    borde: "border-t-violet-500",
  },
  pack_hold: {
    icon: MapPin,
    iconBox: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
    borde: "border-t-violet-500",
  },
  admin: {
    icon: ShieldCheck,
    iconBox: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
    borde: "border-t-rose-500",
  },
};

export interface ModuloEnConstruccionProps {
  titulo: string;
  /** Fase del roadmap en la que se construye (p. ej. "F4"). */
  fase: string;
  descripcion: string;
  /** Permiso del submódulo: define el tema y las marcas listadas. Sin permiso = admin. */
  permiso?: Permiso;
}

function MarcasHabilitadas({ permiso }: { permiso?: Permiso }) {
  const { data: sesion, isPending } = useSesion();
  const { marcaSeleccionada } = useMarca();

  if (isPending) {
    return (
      <div className="flex flex-wrap gap-2" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-7 w-24 animate-pulse rounded-full bg-muted" />
        ))}
      </div>
    );
  }
  if (!sesion) return null;

  if (!permiso) {
    return (
      <p className="text-sm text-muted-foreground">
        Acceso total como administrador sobre{" "}
        <span className="font-mono font-semibold tabular-nums tracking-tight text-violet-600 dark:text-violet-400">
          {sesion.marcas.length}
        </span>{" "}
        marcas.
      </p>
    );
  }

  const marcas = marcasObjConPermiso(sesion, permiso);
  if (marcas.length === 0) {
    return <p className="text-sm text-muted-foreground">No tenés marcas habilitadas.</p>;
  }

  return (
    <ul className="flex flex-wrap gap-2" aria-label="Marcas habilitadas">
      {marcas.map((m) => {
        const color = colorDeMarca(m);
        const seleccionada = marcaSeleccionada === m.id;
        return (
          <li
            key={m.id}
            className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold text-foreground"
            style={{
              borderColor: seleccionada ? color : `${color}66`,
              backgroundColor: `${color}1A`,
              boxShadow: seleccionada ? `0 0 0 1px ${color}` : undefined,
            }}
            aria-current={seleccionada ? "true" : undefined}
          >
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
            {m.nombre}
          </li>
        );
      })}
    </ul>
  );
}

export function ModuloEnConstruccion({
  titulo,
  fase,
  descripcion,
  permiso,
}: ModuloEnConstruccionProps) {
  const tema = TEMAS[permiso ? moduloDePermiso(permiso) : "admin"];
  const Icon = tema.icon;

  return (
    <section
      className={cn(
        "rounded-xl border border-border/70 border-t-2 bg-card p-6 shadow-xs",
        tema.borde
      )}
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        <div className={cn("w-fit rounded-xl p-3", tema.iconBox)}>
          <Icon className="h-6 w-6" strokeWidth={1.75} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight text-foreground">{titulo}</h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-400">
                <Construction className="h-3 w-3" strokeWidth={1.75} />
                En construcción ·{" "}
                <span className="font-mono tabular-nums tracking-tight">{fase}</span>
              </span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{descripcion}</p>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
              {permiso ? "Tus marcas habilitadas" : "Alcance"}
            </h3>
            <MarcasHabilitadas permiso={permiso} />
          </div>
        </div>
      </div>
    </section>
  );
}
