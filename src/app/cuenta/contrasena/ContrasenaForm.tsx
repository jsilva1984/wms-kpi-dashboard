"use client";

import { useActionState } from "react";
import { AlertTriangle, CheckCircle2, KeyRound, Loader2, Lock } from "lucide-react";
import { definirContrasena } from "@/app/cuenta/contrasena/actions";
import type { ContrasenaState } from "@/schemas/admin/admin";

const ESTADO_INICIAL: ContrasenaState = { error: null, ok: false };

const INPUT_CLASS =
  "h-10 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground/70 transition-colors duration-150 ease-out focus-visible:border-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 disabled:opacity-60";

export function ContrasenaForm() {
  const [state, formAction, pending] = useActionState(definirContrasena, ESTADO_INICIAL);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="contrasena-nueva" className="text-sm font-medium text-foreground">
          Contraseña
        </label>
        <div className="relative">
          <Lock
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-600 dark:text-violet-400"
            strokeWidth={1.75}
          />
          <input
            id="contrasena-nueva"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={72}
            disabled={pending}
            placeholder="Mínimo 8 caracteres"
            aria-invalid={state.error ? true : undefined}
            aria-describedby={state.error ? "contrasena-error" : "contrasena-ayuda"}
            className={INPUT_CLASS}
          />
        </div>
        <p id="contrasena-ayuda" className="text-xs text-muted-foreground">
          Entre <span className="font-mono tabular-nums tracking-tight">8</span> y{" "}
          <span className="font-mono tabular-nums tracking-tight">72</span> caracteres.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="contrasena-confirmacion" className="text-sm font-medium text-foreground">
          Confirmación
        </label>
        <div className="relative">
          <KeyRound
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600 dark:text-blue-400"
            strokeWidth={1.75}
          />
          <input
            id="contrasena-confirmacion"
            name="confirmacion"
            type="password"
            autoComplete="new-password"
            required
            maxLength={72}
            disabled={pending}
            placeholder="Repetí la contraseña"
            aria-invalid={state.error ? true : undefined}
            aria-describedby={state.error ? "contrasena-error" : undefined}
            className={INPUT_CLASS}
          />
        </div>
      </div>

      {state.error && (
        <p
          id="contrasena-error"
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-sm font-medium text-rose-700 dark:text-rose-300"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{state.error}</span>
        </p>
      )}

      {state.ok && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2.5 text-sm font-medium text-emerald-700 dark:text-emerald-300"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>Contraseña guardada.</span>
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
            Guardando…
          </>
        ) : (
          <>
            <KeyRound className="h-4 w-4" strokeWidth={1.75} />
            Guardar contraseña
          </>
        )}
      </button>
    </form>
  );
}
