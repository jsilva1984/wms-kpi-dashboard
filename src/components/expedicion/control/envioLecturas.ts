import { esRechazo, mandarFinalizar, mandarLecturas } from "@/hooks/queries/useControlBultos";
import type { InterlocalesApiError } from "@/hooks/queries/useInterlocales";
import { claveCola, leerCola, siguienteTanda, sinConfirmadas } from "@/lib/expedicion/control";
import { MAX_LECTURAS_POR_ENVIO, type FinalizarControlResponse, type Lectura } from "@/schemas/expedicion/controlBultos";

const AGRUPAR_MS = 1_000;
const REINTENTO_MS = 5_000;
const LARGO_CODIGO = 100;

export interface EstadoEnvio {
  /** Lecturas que el servidor todavía no confirmó. */
  pendientes: number;
  /** El último envío falló y se va a reintentar. */
  fallando: boolean;
  /** El servidor rechazó las lecturas: no se reintenta. La cola queda guardada por si se puede retomar. */
  rechazo: InterlocalesApiError | null;
  /** Todo lo que el servidor informó como escaneado, por cualquier celular. */
  escaneados: readonly string[];
}

/* Sin localStorage (modo privado, lleno) se sigue con la cola en memoria. */
function leerGuardada(controlId: number): Lectura[] {
  try {
    return leerCola(window.localStorage.getItem(claveCola(controlId)));
  } catch {
    return [];
  }
}

function guardar(controlId: number, cola: readonly Lectura[]): void {
  try {
    if (cola.length === 0) window.localStorage.removeItem(claveCola(controlId));
    else window.localStorage.setItem(claveCola(controlId), JSON.stringify(cola));
  } catch {
    // Ver arriba.
  }
}

/**
 * Cola de lecturas de un control: un envío a la vez, en tandas y con reintentos. Vive fuera de React para que un render no
 * corte ni duplique un envío; la pantalla la lee con `useSyncExternalStore`.
 */
export class EnvioLecturas {
  private readonly controlId: number;
  private cola: Lectura[];
  private estado: EstadoEnvio;
  private readonly oyentes = new Set<() => void>();
  private enCurso: Promise<boolean> | null = null;
  private reloj: number | null = null;
  private activo = false;
  private finalizando = false;

  constructor(controlId: number) {
    this.controlId = controlId;
    this.cola = leerGuardada(controlId);
    this.estado = { pendientes: this.cola.length, fallando: false, rechazo: null, escaneados: [] };
  }

  suscribir = (oyente: () => void): (() => void) => {
    this.oyentes.add(oyente);
    return () => this.oyentes.delete(oyente);
  };

  leer = (): EstadoEnvio => this.estado;

  /** Códigos en la cola, en orden de lectura. */
  codigosPendientes = (): string[] => this.cola.map((l) => l.codigo);

  /** Empieza a mandar. Devuelve cómo detenerlo. */
  arrancar = (): (() => void) => {
    this.activo = true;
    window.addEventListener("online", this.mandarYa);
    this.programar(0);
    return () => {
      this.activo = false;
      window.removeEventListener("online", this.mandarYa);
      this.cancelarReloj();
    };
  };

  agregar = (codigo: string): void => {
    const limpio = codigo.trim().slice(0, LARGO_CODIGO);
    if (!limpio) return;
    const lectura: Lectura = { id: crypto.randomUUID(), codigo: limpio, leidoEn: new Date().toISOString() };
    this.cola = [...this.cola, lectura];
    // Se parte de lo guardado, no de la memoria: puede haber otra pestaña con el mismo control.
    guardar(this.controlId, [...leerGuardada(this.controlId), lectura]);
    this.cambiar({ pendientes: this.cola.length });
    this.programar(AGRUPAR_MS);
  };

  /** Último intento al salir de la pantalla. Si falla, la cola queda guardada para cuando se retome. */
  despedir = async (): Promise<void> => {
    this.cancelarReloj();
    // Lo leído durante un envío en curso no va en ese envío.
    if (this.enCurso && !(await this.enCurso)) return;
    this.cancelarReloj();
    if (this.cola.length > 0 && !this.estado.rechazo) await this.enviarTanda();
  };

  finalizar = async (aceptarFaltante: boolean): Promise<FinalizarControlResponse> => {
    this.finalizando = true;
    this.cancelarReloj();
    try {
      if (this.enCurso) await this.enCurso;
      while (this.cola.length > MAX_LECTURAS_POR_ENVIO) {
        const tanda = siguienteTanda(this.cola);
        this.confirmar(tanda, (await mandarLecturas(this.controlId, tanda)).escaneados);
      }
      const ultimas = [...this.cola];
      const respuesta = await mandarFinalizar(this.controlId, ultimas, aceptarFaltante);
      this.confirmar(ultimas, respuesta.escaneados);
      if (respuesta.resultado !== null) {
        this.cola = [];
        guardar(this.controlId, []);
      }
      return respuesta;
    } catch (e) {
      this.anotarFalla(e);
      throw e;
    } finally {
      this.finalizando = false;
      this.programar(this.estado.fallando ? REINTENTO_MS : AGRUPAR_MS);
    }
  };

  private cambiar(cambios: Partial<EstadoEnvio>): void {
    this.estado = { ...this.estado, ...cambios };
    for (const oyente of this.oyentes) oyente();
  }

  private cancelarReloj(): void {
    if (this.reloj !== null) window.clearTimeout(this.reloj);
    this.reloj = null;
  }

  /** Si ya hay un envío en curso o programado, no hace nada: ese se encarga de lo que falte. */
  private programar(ms: number): void {
    if (!this.activo || this.finalizando || this.enCurso || this.reloj !== null) return;
    if (this.cola.length === 0 || this.estado.rechazo) return;
    this.reloj = window.setTimeout(() => {
      this.reloj = null;
      void this.enviarTanda();
    }, ms);
  }

  private mandarYa = (): void => {
    this.cancelarReloj();
    this.programar(0);
  };

  /** Nunca rechaza. */
  private enviarTanda(): Promise<boolean> {
    if (this.enCurso) return this.enCurso;
    const tanda = siguienteTanda(this.cola);
    this.enCurso = mandarLecturas(this.controlId, tanda)
      .then(
        ({ escaneados }) => {
          this.confirmar(tanda, escaneados);
          return true;
        },
        (e: unknown) => {
          this.anotarFalla(e);
          return false;
        }
      )
      .then((ok) => {
        this.enCurso = null;
        this.programar(!ok ? REINTENTO_MS : this.cola.length >= MAX_LECTURAS_POR_ENVIO ? 0 : AGRUPAR_MS);
        return ok;
      });
    return this.enCurso;
  }

  private confirmar(confirmadas: readonly Lectura[], escaneados: readonly string[]): void {
    this.cola = sinConfirmadas(this.cola, confirmadas);
    guardar(this.controlId, sinConfirmadas(leerGuardada(this.controlId), confirmadas));
    this.cambiar({
      pendientes: this.cola.length,
      fallando: false,
      escaneados: [...new Set([...this.estado.escaneados, ...escaneados])],
    });
  }

  private anotarFalla(e: unknown): void {
    if (esRechazo(e)) this.cambiar({ fallando: false, rechazo: e });
    else this.cambiar({ fallando: this.cola.length > 0 });
  }
}
