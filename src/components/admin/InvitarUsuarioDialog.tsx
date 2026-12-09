"use client";

import { useState } from "react";
import { Loader2, Mail, Send, UserRound } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, Dialogo, INPUT_CLASS } from "@/components/admin/primitivas";
import { codigoDeError, useInvitarUsuario } from "@/hooks/queries/useAdmin";
import { InvitarUsuarioInputSchema } from "@/schemas/admin/admin";

export interface InvitarUsuarioDialogProps {
  abierto: boolean;
  onCerrar: () => void;
  /** Se llama con el email invitado cuando la invitación se envió. */
  onInvitado: (email: string) => void;
}

export function InvitarUsuarioDialog({ abierto, onCerrar, onInvitado }: InvitarUsuarioDialogProps) {
  const invitar = useInvitarUsuario();
  const [email, setEmail] = useState("");
  const [nombre, setNombre] = useState("");
  const [errorLocal, setErrorLocal] = useState<string | null>(null);

  function cerrar() {
    if (invitar.isPending) return;
    setEmail("");
    setNombre("");
    setErrorLocal(null);
    invitar.reset();
    onCerrar();
  }

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorLocal(null);
    invitar.reset();
    const parsed = InvitarUsuarioInputSchema.safeParse({ email, nombre });
    if (!parsed.success) {
      setErrorLocal(parsed.error.issues[0]?.message ?? "Revisá los datos.");
      return;
    }
    invitar.mutate(parsed.data, {
      onSuccess: () => {
        onInvitado(parsed.data.email);
        setEmail("");
        setNombre("");
        invitar.reset();
        onCerrar();
      },
    });
  }

  const codigo = codigoDeError(invitar.error);
  const mensajeError = errorLocal ?? invitar.error?.message ?? null;

  return (
    <Dialogo
      abierto={abierto}
      onCerrar={cerrar}
      titulo="Invitar usuario"
      descripcion="Le llega un email para definir su contraseña. Los permisos se asignan después."
    >
      <form onSubmit={enviar} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="invitar-email" className="text-sm font-medium text-foreground">
            Email
          </label>
          <div className="relative">
            <Mail
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600 dark:text-blue-400"
              strokeWidth={1.75}
            />
            <input
              id="invitar-email"
              type="email"
              autoComplete="off"
              inputMode="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={invitar.isPending}
              placeholder="nombre@empresa.com"
              aria-invalid={mensajeError ? true : undefined}
              aria-describedby={mensajeError ? "invitar-error" : undefined}
              className={`${INPUT_CLASS} pl-9`}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="invitar-nombre" className="text-sm font-medium text-foreground">
            Nombre
          </label>
          <div className="relative">
            <UserRound
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-600 dark:text-violet-400"
              strokeWidth={1.75}
            />
            <input
              id="invitar-nombre"
              type="text"
              autoComplete="off"
              required
              maxLength={120}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              disabled={invitar.isPending}
              placeholder="Nombre y apellido"
              className={`${INPUT_CLASS} pl-9`}
            />
          </div>
        </div>

        {mensajeError &&
          (codigo === "FALTA_SECRET_KEY" ? (
            <Aviso tono="amber" role="alert" id="invitar-error">
              <p>{mensajeError}</p>
              <p className="mt-1 text-xs font-normal opacity-90">
                Un administrador tiene que cargar{" "}
                <code className="rounded bg-amber-500/15 px-1 py-0.5 font-mono text-[11px] font-semibold">
                  SUPABASE_SECRET_KEY
                </code>{" "}
                en Vercel.
              </p>
            </Aviso>
          ) : (
            <Aviso tono="rose" role="alert" id="invitar-error">
              {mensajeError}
            </Aviso>
          ))}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={cerrar} className={BOTON_SECUNDARIO} disabled={invitar.isPending}>
            Cancelar
          </button>
          <button
            type="submit"
            disabled={invitar.isPending}
            aria-busy={invitar.isPending}
            className={BOTON_PRIMARIO}
          >
            {invitar.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                Enviando…
              </>
            ) : (
              <>
                <Send className="h-4 w-4" strokeWidth={1.75} />
                Enviar invitación
              </>
            )}
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
