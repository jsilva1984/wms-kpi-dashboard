import { ActualizarWmsBarra } from "@/components/ingesta/ActualizarWmsBarra";

export default function StatusNoEcomLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <ActualizarWmsBarra modulo="noecom" />
      {children}
    </div>
  );
}
