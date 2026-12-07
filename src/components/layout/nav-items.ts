import {
  Boxes,
  LayoutDashboard,
  PackageOpen,
  ScanLine,
  Settings,
  Truck,
  type LucideIcon,
} from "lucide-react";

export type NavAccent = "blue" | "emerald" | "violet" | "amber" | "rose";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  accent: NavAccent;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Resumen", icon: LayoutDashboard, accent: "blue" },
  { href: "/inventario", label: "Inventario", icon: Boxes, accent: "emerald" },
  { href: "/picking", label: "Picking", icon: ScanLine, accent: "violet" },
  { href: "/despachos", label: "Despachos", icon: Truck, accent: "amber" },
  { href: "/recepcion", label: "Recepción", icon: PackageOpen, accent: "rose" },
  { href: "/configuracion", label: "Configuración", icon: Settings, accent: "blue" },
] as const;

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
};

export function isNavActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function findNavItem(pathname: string): NavItem | undefined {
  return NAV_ITEMS.find((item) => isNavActive(pathname, item.href));
}
