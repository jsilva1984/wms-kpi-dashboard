import { ActualizarWmsBarra } from "@/components/ingesta/ActualizarWmsBarra";

export default function ProduccionLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <ActualizarWmsBarra modulo="produccion" />
      {children}
    </div>
  );
}
