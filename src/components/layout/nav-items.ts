import {
  ArrowLeftRight,
  Building2,
  CalendarDays,
  ChartNoAxesColumn,
  FileSpreadsheet,
  FileCheck,
  Printer,
  ClipboardList,
  Database,
  Factory,
  FilePenLine,
  FileUp,
  Gauge,
  History,
  Hourglass,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  ListChecks,
  MapPin,
  PackageCheck,
  PackageOpen,
  PackageSearch,
  QrCode,
  Recycle,
  Route,
  ScanBarcode,
  ScanSearch,
  ScrollText,
  ClipboardCheck,
  ShoppingCart,
  Store,
  Tag,
  Tags,
  Timer,
  TrendingUp,
  Truck,
  Users,
  UsersRound,
  Waves,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { puede } from "@/lib/auth/permisos";
import type { Permiso, Sesion } from "@/schemas/auth/permisos";

export type NavAccent = "blue" | "emerald" | "violet" | "amber" | "rose" | "teal";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  accent: NavAccent;
  /** Permiso requerido en al menos una marca. Sin permiso: cualquier usuario logueado. */
  permiso?: Permiso;
  /** Visible con cualquiera de estos permisos. No muestra el selector global de marca (ese depende de `permiso`). */
  algunPermiso?: readonly Permiso[];
  /** Solo visible para `sesion.esAdmin`. */
  soloAdmin?: boolean;
}

export interface NavGroup {
  id: string;
  /** Sin título: el grupo se muestra sin encabezado. */
  title?: string;
  items: readonly NavItem[];
}

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: "general",
    items: [
      { href: "/", label: "Resumen", icon: LayoutDashboard, accent: "blue" },
      { href: "/ciclo-pedido", label: "Ciclo del pedido", icon: Workflow, accent: "violet", permiso: "ciclo.ver" },
    ],
  },
  {
    id: "noecom",
    title: "Status No Ecom",
    items: [
      {
        href: "/status-prep/no-ecom",
        label: "Resumen",
        icon: ClipboardList,
        accent: "emerald",
        permiso: "noecom.resumen",
      },
      {
        href: "/status-prep/no-ecom/por-fecha",
        label: "Por Fecha",
        icon: CalendarDays,
        accent: "emerald",
        permiso: "noecom.por_fecha",
      },
      {
        href: "/status-prep/no-ecom/por-pedidos",
        label: "Por Pedidos",
        icon: PackageSearch,
        accent: "emerald",
        permiso: "noecom.por_pedidos",
      },
      {
        href: "/status-prep/no-ecom/por-clientes",
        label: "Por Clientes",
        icon: Users,
        accent: "emerald",
        permiso: "noecom.por_clientes",
      },
      {
        href: "/status-prep/no-ecom/pendientes",
        label: "Pendientes",
        icon: Hourglass,
        accent: "emerald",
        permiso: "noecom.pendientes",
      },
    ],
  },
  {
    id: "ecom",
    title: "Status Ecom",
    items: [
      {
        href: "/status-prep/ecom",
        label: "Resumen",
        icon: ShoppingCart,
        accent: "violet",
        permiso: "ecom.resumen",
      },
      {
        href: "/status-prep/ecom/por-fecha",
        label: "Por Fecha",
        icon: CalendarDays,
        accent: "violet",
        permiso: "ecom.por_fecha",
      },
      {
        href: "/status-prep/ecom/por-pedidos",
        label: "Por Pedidos",
        icon: PackageSearch,
        accent: "violet",
        permiso: "ecom.por_pedidos",
      },
      {
        href: "/status-prep/ecom/pendientes",
        label: "Pendientes",
        icon: Hourglass,
        accent: "violet",
        permiso: "ecom.pendientes",
      },
    ],
  },
  {
    id: "planeamiento",
    title: "Planeamiento",
    items: [
      {
        href: "/planificar/pedidos",
        label: "Planificar pedidos",
        icon: ListChecks,
        accent: "blue",
        permiso: "noecom.planificar",
      },
      {
        href: "/planificar/pickers",
        label: "Asignar pickers",
        icon: UsersRound,
        accent: "blue",
        permiso: "noecom.planificar",
      },
      {
        href: "/planificar/olas-ecom",
        label: "Olas Ecom",
        icon: Waves,
        accent: "violet",
        permiso: "ecom.planificar",
      },
      {
        // Sin `permiso`: la consulta no trae marca, así que no va el selector global.
        href: "/planificar/status-oleadas",
        label: "Status de oleadas",
        icon: ChartNoAxesColumn,
        accent: "blue",
        algunPermiso: ["noecom.planificar", "ecom.planificar"],
      },
    ],
  },
  {
    id: "produccion",
    title: "Producción",
    items: [
      {
        href: "/produccion",
        label: "Resumen",
        icon: Factory,
        accent: "amber",
        permiso: "produccion.resumen",
      },
      {
        href: "/produccion/importar",
        label: "Importar",
        icon: FileUp,
        accent: "amber",
        permiso: "produccion.importar",
      },
    ],
  },
  {
    id: "productividad",
    title: "Productividad del CD",
    items: [
      {
        href: "/productividad",
        label: "Tablero",
        icon: Gauge,
        // No hay variante cyan en NavAccent: blue es la más cercana.
        accent: "blue",
        permiso: "productividad.ver",
      },
    ],
  },
  {
    id: "carga_inicial",
    title: "Status Carga Inicial",
    items: [
      {
        href: "/carga-inicial/resumen",
        label: "Resumen",
        icon: PackageOpen,
        accent: "amber",
        permiso: "carga_inicial.resumen",
      },
      {
        href: "/carga-inicial/colecciones",
        label: "Colecciones",
        icon: Layers,
        accent: "amber",
        permiso: "carga_inicial.colecciones",
      },
      {
        href: "/carga-inicial/avance",
        label: "Avance Plan",
        icon: TrendingUp,
        accent: "amber",
        permiso: "carga_inicial.avance",
      },
      {
        href: "/carga-inicial/datos",
        label: "Carga Datos",
        icon: FilePenLine,
        accent: "amber",
        permiso: "carga_inicial.datos",
      },
    ],
  },
  {
    id: "remanentes",
    title: "Status Remanentes",
    items: [
      {
        href: "/remanentes/resumen",
        label: "Resumen",
        icon: Recycle,
        // El tema del módulo es teal; emerald es la variante de NavAccent más cercana.
        accent: "emerald",
        permiso: "remanentes.resumen",
      },
      {
        href: "/remanentes/avance",
        label: "Avance Plan",
        icon: TrendingUp,
        accent: "emerald",
        permiso: "remanentes.avance",
      },
      {
        href: "/remanentes/seguimiento",
        label: "Seguimiento",
        icon: Route,
        accent: "emerald",
        permiso: "remanentes.seguimiento",
      },
      {
        href: "/remanentes/predespacho",
        label: "Predespacho",
        icon: ClipboardCheck,
        accent: "emerald",
        permiso: "remanentes.predespacho",
      },
      {
        href: "/remanentes/datos",
        label: "Carga Datos",
        icon: FilePenLine,
        accent: "emerald",
        permiso: "remanentes.datos",
      },
    ],
  },
  {
    id: "despacho",
    title: "Pendiente de Despacho",
    items: [
      {
        href: "/pendiente-despacho/clientes",
        label: "Clientes",
        icon: Truck,
        accent: "emerald",
        permiso: "despacho.clientes",
      },
      {
        href: "/pendiente-despacho/propios",
        label: "Propios",
        icon: Store,
        accent: "emerald",
        permiso: "despacho.propios",
      },
      {
        href: "/pendiente-despacho/predespacho",
        label: "Predespacho",
        icon: ClipboardCheck,
        accent: "emerald",
        permiso: "despacho.predespacho",
      },
    ],
  },
  {
    id: "exportaciones",
    title: "Exportaciones",
    items: [
      {
        href: "/exportaciones/pl",
        label: "Crear PL",
        icon: FileSpreadsheet,
        // El tema del módulo es indigo; no existe en NavAccent y violet es la variante más cercana.
        accent: "violet",
        permiso: "exportaciones.pl",
      },
      {
        href: "/exportaciones/rotulos",
        label: "Crear rótulos",
        icon: Printer,
        accent: "violet",
        permiso: "exportaciones.rotulos",
      },
      {
        href: "/exportaciones/clientes",
        label: "Clientes",
        icon: Building2,
        accent: "violet",
        permiso: "exportaciones.clientes",
      },
    ],
  },
  {
    id: "expedicion",
    title: "Expedición",
    items: [
      {
        href: "/expedicion/etiquetas",
        label: "Etiquetas",
        icon: Tags,
        accent: "teal",
        permiso: "expedicion.etiquetas",
      },
      {
        href: "/expedicion/generador-etiquetas",
        label: "Generador de etiquetas",
        icon: QrCode,
        accent: "teal",
        permiso: "expedicion.generador_etiquetas",
      },
      {
        href: "/expedicion/para-imprimir",
        label: "Para imprimir",
        icon: Printer,
        accent: "teal",
        permiso: "expedicion.para_imprimir",
      },
      {
        href: "/expedicion/guias-impresas",
        label: "Guías impresas",
        icon: FileCheck,
        accent: "teal",
        permiso: "expedicion.guias_impresas",
      },
      {
        href: "/expedicion/interlocales",
        label: "Interlocales",
        icon: ArrowLeftRight,
        accent: "teal",
        permiso: "expedicion.interlocales",
      },
      {
        href: "/expedicion/hoja-ruta",
        label: "Hoja de ruta",
        icon: Route,
        accent: "teal",
        permiso: "expedicion.hoja_ruta",
      },
      {
        href: "/expedicion/historico-despachados",
        label: "Histórico despachados",
        icon: History,
        accent: "teal",
        permiso: "expedicion.historico_despachados",
      },
      {
        href: "/expedicion/control-bultos",
        label: "Control de bultos",
        icon: ScanBarcode,
        accent: "teal",
        permiso: "expedicion.control_bultos",
      },
      {
        href: "/expedicion/historico-escaneos",
        label: "Histórico de escaneos",
        icon: ScanSearch,
        accent: "teal",
        permiso: "expedicion.historico_escaneos",
      },
      {
        href: "/expedicion/kpi-control-guias",
        label: "KPI de control de guías",
        icon: Timer,
        accent: "teal",
        permiso: "expedicion.kpi_control_guias",
      },
    ],
  },
  {
    id: "pack_hold",
    title: "Pack and Hold",
    items: [
      {
        href: "/pack-hold/posiciones",
        label: "Posiciones y guías",
        icon: MapPin,
        accent: "violet",
        permiso: "pack_hold.posiciones",
      },
      {
        href: "/pack-hold/planes",
        label: "Planes de recogida",
        icon: PackageCheck,
        accent: "violet",
        permiso: "pack_hold.planes",
      },
      {
        href: "/pack-hold/handheld",
        label: "Handheld",
        icon: ScanBarcode,
        accent: "violet",
        permiso: "pack_hold.handheld",
      },
      {
        href: "/pack-hold/zonas",
        label: "Zonas habilitadas",
        icon: LayoutGrid,
        accent: "violet",
        permiso: "pack_hold.zonas",
      },
      {
        href: "/pack-hold/eventos",
        label: "Eventos",
        icon: ScrollText,
        accent: "violet",
        permiso: "pack_hold.eventos",
      },
    ],
  },
  {
    id: "precios",
    title: "Precios",
    items: [
      {
        href: "/precios",
        label: "Transferir a precios",
        icon: Tag,
        accent: "amber",
        permiso: "precios.transferir",
      },
    ],
  },
  {
    id: "admin",
    title: "Administración",
    items: [
      {
        // También cubre /admin/usuarios/[id] (prefijo de segmento más largo).
        href: "/admin",
        label: "Usuarios y permisos",
        icon: Users,
        accent: "rose",
        soloAdmin: true,
      },
      {
        href: "/admin/plantillas",
        label: "Plantillas de permisos",
        icon: Layers,
        accent: "rose",
        soloAdmin: true,
      },
      {
        href: "/admin/marcas",
        label: "Marcas",
        icon: Tags,
        accent: "rose",
        soloAdmin: true,
      },
      {
        href: "/admin/maestros",
        label: "Maestros",
        icon: Database,
        accent: "rose",
        soloAdmin: true,
      },
      {
        href: "/admin/auditoria",
        label: "Auditoría",
        icon: History,
        accent: "rose",
        soloAdmin: true,
      },
    ],
  },
];

/** Lista plana de todos los items (en orden de menú). */
export const NAV_ITEMS: readonly NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

/** Clases literales (Tailwind v4 necesita strings completos para detectarlas). */
export const ACCENT_STYLES: Record<
  NavAccent,
  { icon: string; activeBg: string; activeBar: string; activeText: string; hoverBg: string }
> = {
  blue: {
    icon: "text-blue-600 dark:text-blue-400",
    activeBg: "bg-blue-500/10",
    activeBar: "bg-blue-500",
    activeText: "text-blue-700 dark:text-blue-300",
    hoverBg: "hover:bg-blue-500/5",
  },
  emerald: {
    icon: "text-emerald-600 dark:text-emerald-400",
    activeBg: "bg-emerald-500/10",
    activeBar: "bg-emerald-500",
    activeText: "text-emerald-700 dark:text-emerald-300",
    hoverBg: "hover:bg-emerald-500/5",
  },
  violet: {
    icon: "text-violet-600 dark:text-violet-400",
    activeBg: "bg-violet-500/10",
    activeBar: "bg-violet-500",
    activeText: "text-violet-700 dark:text-violet-300",
    hoverBg: "hover:bg-violet-500/5",
  },
  amber: {
    icon: "text-amber-600 dark:text-amber-400",
    activeBg: "bg-amber-500/10",
    activeBar: "bg-amber-500",
    activeText: "text-amber-700 dark:text-amber-300",
    hoverBg: "hover:bg-amber-500/5",
  },
  rose: {
    icon: "text-rose-600 dark:text-rose-400",
    activeBg: "bg-rose-500/10",
    activeBar: "bg-rose-500",
    activeText: "text-rose-700 dark:text-rose-300",
    hoverBg: "hover:bg-rose-500/5",
  },
  teal: {
    icon: "text-teal-600 dark:text-teal-400",
    activeBg: "bg-teal-500/10",
    activeBar: "bg-teal-500",
    activeText: "text-teal-700 dark:text-teal-300",
    hoverBg: "hover:bg-teal-500/5",
  },
};

/** ¿El usuario puede ver `item` en el menú? */
export function itemPermitido(sesion: Sesion, item: NavItem): boolean {
  if (item.soloAdmin) return sesion.esAdmin;
  if (item.permiso && !puede(sesion, item.permiso)) return false;
  if (item.algunPermiso) return item.algunPermiso.some((p) => puede(sesion, p));
  return true;
}

/** ¿`href` cubre `pathname` (igual o prefijo de segmento)? */
function matchesPrefix(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Item más específico (href más largo) que cubre `pathname`.
 * En `/status-prep/no-ecom/por-fecha` devuelve "Por Fecha", no el Resumen de No Ecom.
 */
export function findNavItem(pathname: string): NavItem | undefined {
  let best: NavItem | undefined;
  for (const item of NAV_ITEMS) {
    if (matchesPrefix(pathname, item.href) && (!best || item.href.length > best.href.length)) {
      best = item;
    }
  }
  return best;
}

/** Activo solo si es el item más específico para `pathname`. */
export function isNavActive(pathname: string, href: string): boolean {
  return findNavItem(pathname)?.href === href;
}
