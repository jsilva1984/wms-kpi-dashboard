"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff, Loader2, LockKeyhole } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, Dialogo, INPUT_CLASS } from "@/components/admin/primitivas";
import { cambiarContrasena, useRefrescarUsuarios } from "@/hooks/queries/useAdmin";
import { cn } from "@/lib/utils";
import { CambiarContrasenaInputSchema, type UsuarioAdmin } from "@/schemas/admin/admin";

/** Montar con `key` = usuario y solo mientras está abierto: la contraseña vive nada más que en este estado. */
export function CambiarContrasenaDialog({
  usuario,
  onCerrar,
  onCambiada,
}: {
  usuario: UsuarioAdmin;
  onCerrar: () => void;
  onCambiada: (aviso: string | null) => void;
}) {
  const id = useId();
  const refrescar = useRefrescarUsuarios();
  const [password, setPassword] = useState("");
  const [mostrar, setMostrar] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enviando = useRef(false);
  const campo = useRef<HTMLInputElement>(null);

  // Después de que Dialogo se abre: `showModal` le da el foco a la X.
  useEffect(() => campo.current?.focus(), []);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (enviando.current) return;
    const r = CambiarContrasenaInputSchema.safeParse({ password });
    if (!r.success) {
      setError(r.error.issues[0]?.message ?? "Contraseña inválida.");
      return;
    }
    enviando.current = true;
    setGuardando(true);
    setError(null);
    try {
      const { aviso } = await cambiarContrasena(usuario.userId, password);
      refrescar();
      onCambiada(aviso);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo salió mal. Probá de nuevo.");
      setGuardando(false);
      enviando.current = false;
    }
  }

  return (
    <Dialogo
      abierto
      onCerrar={onCerrar}
      titulo="Cambiar contraseña"
      descripcion={
        <>
          <span className="font-semibold text-foreground">{usuario.nombre ?? "Sin nombre"}</span> · {usuario.email}
        </>
      }
      acento="amber"
      bloqueado={guardando}
    >
      <form onSubmit={(e) => void guardar(e)} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id} className="text-sm font-medium text-foreground">
            Contraseña nueva
          </label>
          <div className="relative">
            <input
              ref={campo}
              id={id}
              type={mostrar ? "text" : "password"}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
              }}
              disabled={guardando}
              autoComplete="new-password"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={error ? true : undefined}
              className={cn(INPUT_CLASS, "pr-10 font-mono")}
            />
            <button
              type="button"
              onClick={() => setMostrar((v) => !v)}
              aria-label={mostrar ? "Ocultar contraseña" : "Mostrar contraseña"}
              className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-amber-600 transition-colors duration-150 ease-out hover:bg-amber-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-amber-400"
            >
              {mostrar ? (
                <EyeOff aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Eye aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              )}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Se le cierra la sesión en todos los equipos y tiene que entrar con la nueva.
          </p>
        </div>
        {error && (
          <Aviso tono="rose" role="alert">
            {error}
          </Aviso>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCerrar} disabled={guardando} className={BOTON_SECUNDARIO}>
            Cancelar
          </button>
          <button type="submit" disabled={guardando || !password} aria-busy={guardando} className={BOTON_PRIMARIO}>
            {guardando ? (
              <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <LockKeyhole aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            )}
            {guardando ? "Cambiando…" : "Cambiar contraseña"}
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
