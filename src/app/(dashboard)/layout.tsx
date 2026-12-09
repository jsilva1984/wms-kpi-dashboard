import { Suspense } from "react";
import { MarcaProvider } from "@/components/auth/MarcaProvider";
import { Header } from "@/components/layout/Header";
import { HeaderFallback, SidebarFallback } from "@/components/layout/LayoutFallbacks";
import { Sidebar } from "@/components/layout/Sidebar";
import { CerrarDrawerAlNavegar, SidebarProvider } from "@/components/layout/sidebar-context";

/**
 * Sidebar, Header y el cierre del drawer leen la URL (usePathname). Con
 * cacheComponents, en rutas con params dinámicos eso exige `<Suspense>`.
 */
export default function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <MarcaProvider>
      <SidebarProvider>
        <Suspense fallback={null}>
          <CerrarDrawerAlNavegar />
        </Suspense>
        <div className="flex h-dvh overflow-hidden bg-background">
          <Suspense fallback={<SidebarFallback />}>
            <Sidebar />
          </Suspense>
          <div className="flex min-w-0 flex-1 flex-col">
            <Suspense fallback={<HeaderFallback />}>
              <Header />
            </Suspense>
            <main className="flex-1 overflow-y-auto">
              <div className="mx-auto w-full max-w-[1600px] p-4 md:p-6">{children}</div>
            </main>
          </div>
        </div>
      </SidebarProvider>
    </MarcaProvider>
  );
}
