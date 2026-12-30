"use client";

import { memo } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Trash2, UserCheck } from "lucide-react";
import { CheckboxTri, INPUT_CLASS, NUM_CLASS } from "@/components/admin/primitivas";
import { sinDominio, type EstadoFila, type FilaAlta } from "@/lib/admin/altaUsuarios";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface FilaPendiente extends FilaAlta {
  incluida: boolean;
  /** Ya se escribió algo en la fila: recién ahí se muestran sus errores. */
  tocada: boolean;
  /** Agregada a mano: el email toma el foco al aparecer. */
  enfocar: boolean;
  /** Respuesta del último intento; se limpia al editar la fila. */
  errorServidor: { mensaje: string; yaExiste: boolean } | null;
}

export type CamposFila = Partial<Pick<FilaAlta, "email" | "nombre" | "password">>;

export const filaVacia = (f: FilaAlta) => !f.email.trim() && !f.nombre.trim() && !f.password;

type TipoVista = "creando" | "vacia" | "comprobando" | "lista" | "existe" | "error";

function vistaDe(
  f: FilaPendiente,
  estado: EstadoFila | undefined,
  creando: boolean,
  usuariosListos: boolean
): { tipo: TipoVista; mensaje: string } {
  if (creando) return { tipo: "creando", mensaje: "Creando…" };
  if (f.errorServidor?.yaExiste) return { tipo: "existe", mensaje: f.errorServidor.mensaje };
  if (estado?.tipo === "existe") return { tipo: "existe", mensaje: "Ya tiene cuenta: no se modifica." };
  if (f.errorServidor) return { tipo: "error", mensaje: f.errorServidor.mensaje };
  if (!f.tocada && filaVacia(f)) return { tipo: "vacia", mensaje: "Completá los datos" };
  if (estado?.tipo === "error") return { tipo: "error", mensaje: estado.mensaje };
  return usuariosListos
    ? { tipo: "lista", mensaje: sinDominio(f.email) ? "Lista, sin .com" : "Lista" }
    : { tipo: "comprobando", mensaje: "Comprobando…" };
}

const VISTA: Record<TipoVista, { clase: string; Icono: typeof CheckCircle2 | null }> = {
  creando: { clase: "text-blue-700 dark:text-blue-300", Icono: Loader2 },
  vacia: { clase: "text-muted-foreground", Icono: null },
  comprobando: { clase: "text-blue-700 dark:text-blue-300", Icono: null },
  lista: { clase: "text-emerald-700 dark:text-emerald-300", Icono: CheckCircle2 },
  existe: { clase: "text-amber-700 dark:text-amber-300", Icono: UserCheck },
  error: { clase: "text-rose-700 dark:text-rose-300", Icono: AlertTriangle },
};

interface AccionesFila {
  onIncluir: (id: string, incluir: boolean) => void;
  onEditar: (id: string, campos: CamposFila) => void;
  onSalirDeEmail: (id: string) => void;
  onQuitar: (id: string) => void;
}

interface FilaProps extends AccionesFila {
  fila: FilaPendiente;
  numero: number;
  tipo: TipoVista;
  mensaje: string;
  /** Tiene cuenta según la lista de usuarios: no se puede incluir. */
  bloqueada: boolean;
  mostrar: boolean;
  disabled: boolean;
}

/** Memoizada y con props simples: con cientos de filas, escribir en una no vuelve a dibujar las demás. */
const Fila = memo(function Fila({
  fila,
  numero,
  tipo,
  mensaje,
  bloqueada,
  mostrar,
  disabled,
  onIncluir,
  onEditar,
  onSalirDeEmail,
  onQuitar,
}: FilaProps) {
  const { clase, Icono } = VISTA[tipo];
  const estadoId = `${fila.id}-estado`;
  const input = cn(INPUT_CLASS, "h-9");
  return (
    <tr
      className={cn(
        "border-b border-border/60 transition-colors duration-150 ease-out last:border-b-0 hover:bg-blue-500/5",
        tipo === "creando" && "bg-blue-500/10"
      )}
    >
      <td className="py-2 pl-4 pr-2">
        <input
          type="checkbox"
          checked={fila.incluida && !bloqueada}
          disabled={disabled || bloqueada}
          onChange={(e) => onIncluir(fila.id, e.target.checked)}
          aria-label={`Incluir la fila ${numero}`}
          className="h-4 w-4 cursor-pointer accent-blue-500 disabled:cursor-not-allowed"
        />
      </td>
      <td className="px-2 py-2">
        <input
          type="text"
          inputMode="email"
          value={fila.email}
          onChange={(e) => onEditar(fila.id, { email: e.target.value })}
          onBlur={() => onSalirDeEmail(fila.id)}
          disabled={disabled}
          autoFocus={fila.enfocar}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="nombre@empresa.com"
          aria-label={`Email o usuario, fila ${numero}`}
          aria-describedby={estadoId}
          className={input}
        />
      </td>
      <td className="px-2 py-2">
        <input
          type="text"
          value={fila.nombre}
          onChange={(e) => onEditar(fila.id, { nombre: e.target.value })}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          aria-label={`Nombre, fila ${numero}`}
          aria-describedby={estadoId}
          className={input}
        />
      </td>
      <td className="px-2 py-2">
        <input
          type={mostrar ? "text" : "password"}
          value={fila.password}
          onChange={(e) => onEditar(fila.id, { password: e.target.value })}
          disabled={disabled}
          autoComplete="new-password"
          autoCapitalize="none"
          spellCheck={false}
          aria-label={`Contraseña, fila ${numero}`}
          aria-describedby={estadoId}
          className={cn(input, "font-mono")}
        />
      </td>
      <td className="px-2 py-2">
        <span id={estadoId} className={cn("flex items-start gap-1.5 text-xs font-semibold", clase)}>
          {Icono && (
            <Icono
              aria-hidden
              className={cn("mt-px h-3.5 w-3.5 shrink-0", tipo === "creando" && "animate-spin")}
              strokeWidth={1.75}
            />
          )}
          {mensaje}
        </span>
      </td>
      <td className="py-2 pl-2 pr-4 text-right">
        <button
          type="button"
          onClick={() => onQuitar(fila.id)}
          disabled={disabled}
          aria-label={`Quitar la fila ${numero}`}
          title="Quitar"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-rose-600 transition-colors duration-150 ease-out hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 dark:text-rose-400"
        >
          <Trash2 aria-hidden className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </td>
    </tr>
  );
});

export interface AltaUsuariosTablaProps extends AccionesFila {
  filas: readonly FilaPendiente[];
  revision: ReadonlyMap<string, EstadoFila>;
  /** false = todavía no se sabe quién ya tiene cuenta. */
  usuariosListos: boolean;
  /** Fila que se está creando ahora. */
  creandoId: string | null;
  mostrar: boolean;
  disabled: boolean;
  onIncluirTodas: (incluir: boolean) => void;
}

export function AltaUsuariosTabla({
  filas,
  revision,
  usuariosListos,
  creandoId,
  mostrar,
  disabled,
  onIncluirTodas,
  ...acciones
}: AltaUsuariosTablaProps) {
  const incluibles = filas.filter((f) => revision.get(f.id)?.tipo !== "existe");
  const marcadas = incluibles.filter((f) => f.incluida).length;

  if (filas.length === 0) {
    return (
      <p className="px-4 py-10 text-center text-sm text-muted-foreground">
        No quedan usuarios por crear. Elegí un Excel o agregá uno a mano.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[920px] table-fixed text-sm">
        <colgroup>
          <col className="w-12" />
          <col className="w-[28%]" />
          <col className="w-[22%]" />
          <col className="w-[20%]" />
          <col />
          <col className="w-16" />
        </colgroup>
        <thead>
          <tr className="border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <th scope="col" className="py-2.5 pl-4 pr-2">
              <CheckboxTri
                estado={marcadas === 0 ? "ninguno" : marcadas === incluibles.length ? "todos" : "algunos"}
                onCambiar={onIncluirTodas}
                etiqueta="Incluir todas las filas"
                disabled={disabled || incluibles.length === 0}
                className="accent-blue-500"
              />
            </th>
            <th scope="col" className="px-2 py-2.5">Email o usuario</th>
            <th scope="col" className="px-2 py-2.5">Nombre</th>
            <th scope="col" className="px-2 py-2.5">Contraseña</th>
            <th scope="col" className="px-2 py-2.5">
              Estado{" "}
              <span className={cn(NUM_CLASS, "normal-case text-blue-700 dark:text-blue-300")}>
                ({fmtEntero.format(marcadas)}/{fmtEntero.format(filas.length)})
              </span>
              <span className="sr-only"> filas marcadas</span>
            </th>
            <th scope="col" className="py-2.5 pl-2 pr-4">
              <span className="sr-only">Quitar</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => {
            const estado = revision.get(f.id);
            const { tipo, mensaje } = vistaDe(f, estado, f.id === creandoId, usuariosListos);
            return (
              <Fila
                key={f.id}
                fila={f}
                numero={i + 1}
                tipo={tipo}
                mensaje={mensaje}
                bloqueada={estado?.tipo === "existe"}
                mostrar={mostrar}
                disabled={disabled}
                {...acciones}
              />
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
