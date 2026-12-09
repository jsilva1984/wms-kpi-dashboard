"use client";

import { useActionState } from "react";
import Link from "next/link";
import { AlertTriangle, Loader2, Lock, Mail, MailCheck, UserPlus, UserRound } from "lucide-react";
import { registrarse } from "@/app/registro/actions";
import type { RegistroState } from "@/schemas/auth/permisos";

const ESTADO_INICIAL: RegistroState = { error: null, confirmarEmail: false };

const INPUT_CLASS =
  "h-10 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground/70 transition-colors duration-150 ease-out focus-visible:border-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 disabled:opacity-60";

const CAMPOS = [
  { name: "nombre", label: "Nombre y apellido", type: "text", autoComplete: "name", placeholder: "Juan Pérez", Icono: UserRound, tono: "text-blue-600 dark:text-blue-400" },
  { name: "email", label: "Email", type: "email", autoComplete: "email", placeholder: "nombre@empresa.com", Icono: Mail, tono: "text-blue-600 dark:text-blue-400" },
  { name: "password", label: "Contraseña", type: "password", autoComplete: "new-password", placeholder: "Mínimo 8 caracteres", Icono: Lock, tono: "text-violet-600 dark:text-violet-400" },
  { name: "confirmacion", label: "Repetir contraseña", type: "password", autoComplete: "new-password", placeholder: "••••••••", Icono: Lock, tono: "text-violet-600 dark:text-violet-400" },
] as const;

export function RegistroForm() {
  const [state, formAction, pending] = useActionState(registrarse, ESTADO_INICIAL);

  if (state.confirmarEmail) {
    return (
      <div
        role="status"
        className="flex flex-col items-center gap-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-5 text-center"
      >
        <MailCheck className="h-6 w-6 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
        <p className="text-sm font-semibold text-foreground">Revisá tu email</p>
        <p className="text-sm text-muted-foreground">
          Te enviamos un enlace para confirmar la cuenta. Después de confirmarla, un administrador
          tiene que otorgarte permisos.
        </p>
        <Link href="/login" className="text-sm font-semibold text-blue-600 hover:underline dark:text-blue-400">
          Volver al ingreso
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {CAMPOS.map(({ name, label, type, autoComplete, placeholder, Icono, tono }) => (
        <div key={name} className="flex flex-col gap-1.5">
          <label htmlFor={`registro-${name}`} className="text-sm font-medium text-foreground">
            {label}
          </label>
          <div className="relative">
            <Icono
              aria-hidden
              className={`pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 ${tono}`}
              strokeWidth={1.75}
            />
            <input
              id={`registro-${name}`}
              name={name}
              type={type}
              autoComplete={autoComplete}
              required
              disabled={pending}
              placeholder={placeholder}
              aria-invalid={state.error ? true : undefined}
              aria-describedby={state.error ? "registro-error" : undefined}
              className={INPUT_CLASS}
            />
          </div>
        </div>
      ))}

      {state.error && (
        <p
          id="registro-error"
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-sm font-medium text-rose-700 dark:text-rose-300"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{state.error}</span>
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className="mt-1 inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-blue-500 px-4 text-sm font-semibold text-white shadow-sm shadow-blue-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:translate-y-0 disabled:opacity-70"
      >
        {pending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            Creando cuenta…
          </>
        ) : (
          <>
            <UserPlus className="h-4 w-4" strokeWidth={1.75} />
            Crear cuenta
          </>
        )}
      </button>

      <p className="text-center text-sm text-muted-foreground">
        ¿Ya tenés cuenta?{" "}
        <Link href="/login" className="font-semibold text-blue-600 hover:underline dark:text-blue-400">
          Ingresá
        </Link>
      </p>
    </form>
  );
}
