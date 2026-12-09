import type { Metadata } from "next";
import { Activity } from "lucide-react";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { RegistroForm } from "@/app/registro/RegistroForm";

export const metadata: Metadata = {
  title: "Crear cuenta | WMS Pulse",
};

export default function RegistroPage() {
  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-background px-4 py-10">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>

      <section className="w-full max-w-sm rounded-2xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-6 shadow-lg shadow-violet-500/5 sm:p-8">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-linear-to-br from-blue-500 to-violet-500 text-white shadow-md shadow-blue-500/30">
            <Activity className="h-6 w-6" strokeWidth={1.75} />
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Crear cuenta</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Registrate y un administrador te va a dar acceso a tus módulos y marcas.
            </p>
          </div>
        </div>

        <RegistroForm />
      </section>
    </main>
  );
}
