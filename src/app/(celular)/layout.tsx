/** Pantallas de celular: una columna, sin sidebar ni header. */
export default function CelularLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="min-h-dvh bg-background">
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 p-4">{children}</main>
    </div>
  );
}
