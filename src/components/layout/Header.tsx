"use client";

import { usePathname } from "next/navigation";
import { ChevronRight, Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { ACCENT_STYLES, NAV_GROUPS, findNavItem } from "@/components/layout/nav-items";
import { MarcaSelector } from "@/components/layout/MarcaSelector";
import { UserMenu } from "@/components/layout/UserMenu";
import { useSidebar } from "@/components/layout/sidebar-context";

export function Header() {
  const pathname = usePathname();
  const { mobileOpen, setMobileOpen } = useSidebar();
  const current = findNavItem(pathname);
  const grupo = current
    ? NAV_GROUPS.find((g) => g.items.some((i) => i.href === current.href))
    : undefined;
  const title = current?.label ?? "Panel";
  const accent = ACCENT_STYLES[current?.accent ?? "blue"];

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-4 md:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Abrir menú"
          aria-controls="mobile-sidebar"
          aria-expanded={mobileOpen}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-blue-600 hover:bg-blue-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden dark:text-blue-400"
        >
          <Menu className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </button>

        <div className="flex min-w-0 flex-col leading-tight">
          <nav aria-label="Ruta de navegación" className="hidden sm:block">
            <ol className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
              <li>WMS Pulse</li>
              {grupo?.title && (
                <>
                  <li aria-hidden>
                    <ChevronRight className="h-3 w-3" strokeWidth={1.75} />
                  </li>
                  <li className="truncate">{grupo.title}</li>
                </>
              )}
              <li aria-hidden>
                <ChevronRight className="h-3 w-3" strokeWidth={1.75} />
              </li>
              <li className={cn("truncate", accent.icon)} aria-current="page">
                {title}
              </li>
            </ol>
          </nav>
          <h2 className="truncate text-base font-semibold tracking-tight text-foreground">
            {grupo?.title && current?.label === "Resumen" ? grupo.title : title}
          </h2>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <MarcaSelector />
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  );
}
