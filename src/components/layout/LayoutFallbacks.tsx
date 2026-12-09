"use client";

import { cn } from "@/lib/utils";
import { useSidebar } from "@/components/layout/sidebar-context";

/**
 * Fallbacks del shell para rutas con params dinámicos: Sidebar y Header leen la
 * URL (usePathname) y con cacheComponents van dentro de `<Suspense>`. Respetan el
 * ancho colapsado para que no haya salto visual al hidratar.
 */
export function SidebarFallback() {
  const { collapsed } = useSidebar();
  return (
    <aside
      aria-hidden
      className={cn(
        "hidden h-dvh shrink-0 border-r border-border bg-card md:block",
        collapsed ? "w-[72px]" : "w-64",
      )}
    >
      <div className="flex flex-col gap-2 p-3">
        <div className="mb-3 h-10 animate-pulse rounded-lg bg-linear-to-r from-blue-500/20 to-violet-500/20" />
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-9 animate-pulse rounded-lg bg-muted" />
        ))}
      </div>
    </aside>
  );
}

export function HeaderFallback() {
  return (
    <div
      aria-hidden
      className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-4 md:px-6"
    >
      <div className="h-5 w-48 animate-pulse rounded bg-muted" />
      <div className="h-9 w-40 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}
