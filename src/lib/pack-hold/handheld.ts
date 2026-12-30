import { normalizarCodigo, type CodigoResultado, type Plan, type Resultado } from "@/schemas/pack-hold/packHold";

/** Estados de la pantalla del handheld. Todo puro: los pedidos los hacen los componentes. */

/* ---------------- Avisos ---------------- */

/** Un código o número se muestra con otra letra. */
export type Parte = string | { cod: string };
const cod = (v: string | number): Parte => ({ cod: String(v) });

export interface AvisoLectura {
  /** falla = el pedido no terminó (red, sesión, servidor); rechazo = el servidor o la pantalla dijeron que no. */
  tono: "ok" | "rechazo" | "falla";
  titulo: readonly Parte[];
  detalle: readonly Parte[];
  sesionVencida: boolean;
  /** Cambia en cada lectura, así se vuelve a anunciar un mensaje igual al anterior. */
  n: number;
}
type AvisoNuevo = Omit<AvisoLectura, "n" | "sesionVencida"> & { sesionVencida?: boolean };

export const textoPlano = (partes: readonly Parte[]): string =>
  partes.map((p) => (typeof p === "string" ? p : p.cod)).join("");

const numerar = (anterior: AvisoLectura | null, nuevo: AvisoNuevo): AvisoLectura => ({
  sesionVencida: false,
  ...nuevo,
  n: (anterior?.n ?? 0) + 1,
});

const rechazo = (titulo: readonly Parte[], detalle: string): AvisoNuevo => ({ tono: "rechazo", titulo, detalle: [detalle] });

export interface Falla {
  mensaje: string;
  /** 0 = sin respuesta. */
  status: number;
}

/** Un 4xx va a fallar igual otra vez; el 409 es un choque pasajero. */
const sirveReintentar = ({ status }: Falla) => status < 400 || status >= 500 || status === 409;

function avisoDeFalla(falla: Falla, guardaba: boolean): AvisoNuevo {
  const consejo = sirveReintentar(falla)
    ? guardaba
      ? " Reintentá la misma lectura: si había llegado a entrar, no se duplica."
      : " Reintentá."
    : "";
  return {
    tono: "falla",
    titulo: [guardaba ? "No se guardó" : "No se pudo buscar el contenedor"],
    detalle: [`${falla.mensaje}${consejo}`],
    sesionVencida: falla.status === 401,
  };
}

/** Qué hacer con un código: pedirlo al servidor o avisar sin pedir nada. */
export type Lectura<P> = { pedido: P } | { aviso: AvisoNuevo };

/* ---------------- Ubicar ---------------- */

export interface ContenedorLeido {
  codigo: string;
  guia: number | null;
  cliente: string | null;
  posiciones: number;
}

export type PedidoUbicar =
  | { tipo: "buscar"; contenedor: string }
  | { tipo: "guardar"; contenedor: string; posicion: string };

export interface EstadoUbicar {
  /** null = paso 1. */
  contenedor: ContenedorLeido | null;
  aviso: AvisoLectura | null;
  /** Lo último que no llegó, para el botón Reintentar. */
  fallido: PedidoUbicar | null;
}

export type AccionUbicar =
  | { tipo: "aviso"; aviso: AvisoNuevo }
  | { tipo: "respuesta"; pedido: PedidoUbicar; resultado: Resultado }
  | { tipo: "falla"; pedido: PedidoUbicar; falla: Falla }
  | { tipo: "cambiar" };

export const UBICAR_INICIAL: EstadoUbicar = { contenedor: null, aviso: null, fallido: null };

const RECHAZA_POSICION: ReadonlySet<CodigoResultado> = new Set<CodigoResultado>([
  "posicion_invalida",
  "zona_no_habilitada",
  "posicion_ocupada",
]);

export function leerUbicar(estado: EstadoUbicar, leido: string): Lectura<PedidoUbicar> {
  const codigo = normalizarCodigo(leido);
  if (!estado.contenedor) return { pedido: { tipo: "buscar", contenedor: codigo } };
  // El lector suele disparar dos veces sobre la misma etiqueta.
  if (codigo === estado.contenedor.codigo) {
    return { aviso: rechazo([cod(codigo), " es el contenedor"], "Ahora escaneá la posición.") };
  }
  return { pedido: { tipo: "guardar", contenedor: estado.contenedor.codigo, posicion: codigo } };
}

export function reducirUbicar(estado: EstadoUbicar, accion: AccionUbicar): EstadoUbicar {
  switch (accion.tipo) {
    case "cambiar":
      return UBICAR_INICIAL;
    case "aviso":
      return { ...estado, aviso: numerar(estado.aviso, accion.aviso), fallido: null };
    case "falla":
      return {
        ...estado,
        aviso: numerar(estado.aviso, avisoDeFalla(accion.falla, accion.pedido.tipo === "guardar")),
        fallido: sirveReintentar(accion.falla) ? accion.pedido : null,
      };
    case "respuesta": {
      const { pedido, resultado: r } = accion;
      if (!r.ok) {
        const otraPosicion = pedido.tipo === "guardar" && RECHAZA_POSICION.has(r.codigo);
        return {
          contenedor: otraPosicion ? estado.contenedor : null,
          aviso: numerar(
            estado.aviso,
            rechazo([r.mensaje], otraPosicion ? "Escaneá otra posición." : "Escaneá otro contenedor.")
          ),
          fallido: null,
        };
      }
      if (pedido.tipo === "buscar") {
        return {
          contenedor: { codigo: pedido.contenedor, guia: r.guia, cliente: r.cliente, posiciones: r.posiciones },
          aviso: null,
          fallido: null,
        };
      }
      const guia = r.guia ?? estado.contenedor?.guia ?? null;
      const detalle: Parte[] = [];
      if (r.posiciones > 1) detalle.push("La guía ocupa ", cod(r.posiciones), " posiciones. ");
      if (r.hoy !== null) detalle.push("Hoy guardaste ", cod(r.hoy), r.hoy === 1 ? " posición." : " posiciones.");
      return {
        contenedor: null,
        aviso: numerar(estado.aviso, {
          tono: "ok",
          titulo: [
            ...(guia === null ? ["Guía"] : ["Guía ", cod(guia)]),
            r.codigo === "ya_registrada" ? " ya estaba guardada en " : " guardada en ",
            cod(r.posicion ?? pedido.posicion),
          ],
          detalle,
        }),
        fallido: null,
      };
    }
  }
}

/* ---------------- Despacho ---------------- */

export interface PedidoRecoger {
  planId: number;
  posicion: string;
  contenedor: string;
}

export interface EstadoDespacho {
  /** Como estaba al elegirlo. null = lista de planes. */
  plan: Plan | null;
  /** null = paso 1. */
  posicion: string | null;
  /** Recogidas acá que la lista del servidor todavía puede no traer. */
  recogidas: readonly string[];
  aviso: AvisoLectura | null;
  fallido: PedidoRecoger | null;
  fin: "completo" | "inactivo" | null;
}

export type AccionDespacho =
  | { tipo: "elegir"; plan: Plan }
  | { tipo: "salir" }
  | { tipo: "posicion"; posicion: string }
  | { tipo: "cambiar" }
  | { tipo: "aviso"; aviso: AvisoNuevo }
  | { tipo: "respuesta"; pedido: PedidoRecoger; resultado: Resultado }
  | { tipo: "falla"; pedido: PedidoRecoger; falla: Falla };

export const DESPACHO_INICIAL: EstadoDespacho = {
  plan: null,
  posicion: null,
  recogidas: [],
  aviso: null,
  fallido: null,
  fin: null,
};

const activo = (p: Plan) => p.estado === "pendiente" || p.estado === "en_curso";

export type SituacionDespacho =
  | { tipo: "lista" }
  | { tipo: "completo"; plan: Plan }
  /** Lo cancelaron o lo completó otro: se muestra la lista con el aviso. */
  | { tipo: "inactivo"; plan: Plan }
  | { tipo: "recogiendo"; plan: Plan };

/**
 * Qué mostrar según el estado y los planes activos que trae el servidor.
 * Con una lectura en curso no se da por perdido el plan: puede ser la que lo completa.
 */
export function situacionDespacho(
  { plan, recogidas, fin }: EstadoDespacho,
  planes: readonly Plan[] | undefined,
  enviando: boolean
): SituacionDespacho {
  if (!plan) return { tipo: "lista" };
  if (fin) return { tipo: fin, plan };
  const vigente = planes?.find((p) => p.id === plan.id && activo(p));
  if (planes && !vigente && !enviando) return { tipo: "inactivo", plan };
  const actual = vigente ?? plan;
  return {
    tipo: "recogiendo",
    plan: {
      ...actual,
      posiciones: actual.posiciones.map((p) =>
        !p.ok && recogidas.includes(normalizarCodigo(p.posicion)) ? { ...p, ok: true } : p
      ),
    },
  };
}

export const contarRecogidas = (plan: Plan): number => plan.posiciones.filter((p) => p.ok).length;
export const siguientePosicion = (plan: Plan) => plan.posiciones.find((p) => !p.ok) ?? null;
export const buscarPosicion = (plan: Plan, codigo: string) =>
  plan.posiciones.find((p) => normalizarCodigo(p.posicion) === codigo) ?? null;

/** `plan` es el que está en pantalla (el de `situacionDespacho`). */
export function leerDespacho(
  posicion: string | null,
  plan: Plan,
  leido: string
): Lectura<PedidoRecoger> | { posicion: string } {
  const codigo = normalizarCodigo(leido);
  if (posicion === null) {
    const fila = buscarPosicion(plan, codigo);
    if (!fila) return { aviso: rechazo([cod(codigo), " no está en este plan"], "Escaneá una posición de la lista.") };
    if (fila.ok) return { aviso: rechazo([cod(codigo), " ya se recogió"], "Escaneá una posición pendiente.") };
    return { posicion: codigo };
  }
  if (codigo === posicion) {
    return { aviso: rechazo([cod(codigo), " es la posición"], "Ahora escaneá un contenedor de la guía.") };
  }
  return { pedido: { planId: plan.id, posicion, contenedor: codigo } };
}

export function reducirDespacho(estado: EstadoDespacho, accion: AccionDespacho): EstadoDespacho {
  switch (accion.tipo) {
    case "elegir":
      return { ...DESPACHO_INICIAL, plan: accion.plan };
    case "salir":
      return DESPACHO_INICIAL;
    case "posicion":
      return { ...estado, posicion: accion.posicion, aviso: null, fallido: null };
    case "cambiar":
      return { ...estado, posicion: null, aviso: null, fallido: null };
    case "aviso":
      return { ...estado, aviso: numerar(estado.aviso, accion.aviso), fallido: null };
    case "falla":
      return {
        ...estado,
        aviso: numerar(estado.aviso, avisoDeFalla(accion.falla, true)),
        fallido: sirveReintentar(accion.falla) ? accion.pedido : null,
      };
    case "respuesta":
      return responderDespacho(estado, accion.pedido, accion.resultado);
  }
}

function responderDespacho(estado: EstadoDespacho, pedido: PedidoRecoger, r: Resultado): EstadoDespacho {
  const base: EstadoDespacho = { ...estado, fallido: null };
  const recogida = (): EstadoDespacho => ({
    ...base,
    posicion: null,
    recogidas: [...estado.recogidas, pedido.posicion],
    aviso: numerar(estado.aviso, {
      tono: "ok",
      titulo: [cod(pedido.posicion), " recogida"],
      detalle: r.guia === null ? [] : ["Guía ", cod(r.guia)],
    }),
  });

  if (r.codigo === "plan_completo") return { ...base, posicion: null, aviso: null, fin: "completo" };
  if (r.ok) return recogida();

  const rechazar = (posicion: string | null, detalle: string): EstadoDespacho => ({
    ...base,
    posicion,
    aviso: numerar(estado.aviso, rechazo([r.mensaje], detalle)),
  });

  switch (r.codigo) {
    case "plan_no_activo":
      return { ...base, posicion: null, aviso: null, fin: "inactivo" };
    case "contenedor_otra_guia":
    case "contenedor_desconocido":
      return rechazar(estado.posicion, "Escaneá otro contenedor de la guía.");
    case "posicion_ya_recogida":
      // El intento anterior se cortó, pero había entrado.
      if (estado.fallido?.posicion === pedido.posicion) return recogida();
      return { ...rechazar(null, "Escaneá otra posición."), recogidas: [...estado.recogidas, pedido.posicion] };
    default:
      return rechazar(null, "Escaneá otra posición.");
  }
}
