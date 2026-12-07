"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ACCENT_STYLES, NAV_ITEMS, isNavActive } from "@/components/layout/nav-items";
import { useSidebar } from "@/components/layout/sidebar-context";

function Brand({ collapsed }: { collapsed: boolean }) {
  return (
    <Link
      href="/"
      aria-label="WMS Pulse - Resumen"
      className="flex min-w-0 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-blue-500 to-violet-500 text-white shadow-sm shadow-blue-500/30">
        <Activity className="h-5 w-5" strokeWidth={1.75} />
      </span>
      {!collapsed && (
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-sm font-bold tracking-tight text-foreground">
            WMS Pulse
          </span>
          <span className="truncate text-[11px] font-medium text-muted-foreground">
            Control operativo
          </span>
        </span>
      )}
    </Link>
  );
}

function NavList({ collapsed }: { collapsed: boolean }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Navegación principal" className="flex-1 overflow-y-auto px-3 py-4">
      <ul className="flex flex-col gap-1">
        {NAV_ITEMS.map((item) => {
          const active = isNavActive(pathname, item.href);
          const styles = ACCENT_STYLES[item.accent];
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                title={collapsed ? item.label : undefined}
                aria-label={collapsed ? item.label : undefined}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-transform duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  collapsed && "justify-center px-0",
                  active
                    ? cn(styles.activeBg, styles.activeText)
                    : cn("text-muted-foreground hover:text-foreground", styles.hoverBg)
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-y-1.5 left-0 w-1 rounded-r-full transition-opacity duration-150 ease-out",
                    styles.activeBar,
                    active ? "opacity-100" : "opacity-0"
                  )}
                />
                <Icon className={cn("h-[18px] w-[18px] shrink-0", styles.icon)} strokeWidth={1.75} />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function Sidebar() {
  const { collapsed, toggleCollapsed, mobileOpen, setMobileOpen } = useSidebar();

  return (
    <>
      {/* Escritorio (>= md) */}
      <aside
        className={cn(
          "hidden h-full shrink-0 flex-col overflow-hidden border-r border-border bg-card transition-[width] duration-150 ease-out md:flex",
          collapsed ? "w-[72px]" : "w-64"
        )}
      >
        <div
          className={cn(
            "flex h-16 shrink-0 items-center border-b border-border px-4",
            collapsed ? "justify-center px-0" : "justify-between"
          )}
        >
          <Brand collapsed={collapsed} />
        </div>

        <NavList collapsed={collapsed} />

        <div className={cn("shrink-0 border-t border-border p-3", collapsed && "flex justify-center")}>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expandir menú lateral" : "Colapsar menú lateral"}
            title={collapsed ? "Expandir menú" : "Colapsar menú"}
            className={cn(
              "flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-transform duration-150 ease-out hover:bg-blue-500/10 hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-blue-400",
              collapsed ? "w-9 justify-center px-0" : "w-full"
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
            ) : (
              <>
                <PanelLeftClose className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
                <span className="truncate">Colapsar</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Móvil (< md): drawer superpuesto */}
      <div className="md:hidden">
        <div
          aria-hidden
          onClick={() => setMobileOpen(false)}
          className={cn(
            "fixed inset-0 z-40 bg-background/80 transition-opacity duration-150 ease-out",
            mobileOpen ? "opacity-100" : "pointer-events-none opacity-0"
          )}
        />
        <aside
          id="mobile-sidebar"
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación"
          aria-hidden={!mobileOpen}
          inert={!mobileOpen}
          className={cn(
            "fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-border bg-card shadow-xl transition-transform duration-150 ease-out",
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          )}
        >
          <div className="flex h-16 shrink-0 items-center justify-between border-b border-border px-4">
            <Brand collapsed={false} />
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Cerrar menú"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-rose-400"
            >
              <X className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </button>
          </div>
          <NavList collapsed={false} />
        </aside>
      </div>
    </>
  );
}
