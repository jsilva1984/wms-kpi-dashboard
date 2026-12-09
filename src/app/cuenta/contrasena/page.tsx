import type { Metadata } from "next";
import { KeyRound } from "lucide-react";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { ContrasenaForm } from "@/app/cuenta/contrasena/ContrasenaForm";

export const metadata: Metadata = {
  title: "Definí tu contraseña | WMS Pulse",
};

export default function ContrasenaPage() {
  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-background px-4 py-10">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>

      <section className="w-full max-w-sm rounded-2xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-6 shadow-lg shadow-violet-500/5 sm:p-8">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-linear-to-br from-blue-500 to-violet-500 text-white shadow-md shadow-violet-500/30">
            <KeyRound className="h-6 w-6" strokeWidth={1.75} />
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Definí tu contraseña</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Elegí la contraseña con la que vas a ingresar a WMS Pulse.
            </p>
          </div>
        </div>

        <ContrasenaForm />
      </section>
    </main>
  );
}
