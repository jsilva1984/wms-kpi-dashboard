/**
 * Impresión de PDF desde el navegador y modo automático. Solo cliente (usa document, window y localStorage).
 *
 * La PC de impresión abre un acceso directo de Edge con --kiosk-printing y …/expedicion/para-imprimir?automatico=1:
 * ahí `print()` manda directo a la impresora predeterminada, sin diálogo.
 */

const LIMITE_CARGA_MS = 30_000;
/** El visor de PDF dispara `load` antes de tener el documento listo. */
const MARGEN_VISOR_MS = 1_000;
/** Si el iframe se borra antes, se corta la impresión. */
const LIMPIEZA_MS = 60_000;

/**
 * Carga el PDF en un iframe fuera de vista y llama a `print()`. Resuelve cuando la orden salió: el navegador no
 * informa si el papel salió ni si se canceló el diálogo. Si rechaza, no se mandó a imprimir.
 */
export function imprimirBlob(blob: Blob, limpiarTrasMs: number = LIMPIEZA_MS): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement("iframe");
    let cargado = false;
    let fallo = false;

    const limpiar = () => {
      iframe.remove();
      URL.revokeObjectURL(url);
    };
    const fallar = (mensaje: string) => {
      fallo = true;
      limpiar();
      reject(new Error(mensaje));
    };
    const limite = window.setTimeout(
      () => fallar("El PDF no terminó de cargar en el navegador (30 segundos)."),
      LIMITE_CARGA_MS
    );

    iframe.addEventListener("load", () => {
      if (cargado || fallo) return;
      cargado = true;
      window.clearTimeout(limite);
      window.setTimeout(() => {
        try {
          const ventana = iframe.contentWindow;
          if (!ventana) throw new Error("sin ventana");
          ventana.focus();
          ventana.print();
        } catch {
          fallar("El navegador no pudo abrir la impresión del PDF.");
          return;
        }
        window.setTimeout(limpiar, limpiarTrasMs);
        resolve();
      }, MARGEN_VISOR_MS);
    });

    // Fuera de vista, no `display: none`: con el iframe oculto el visor no imprime.
    iframe.title = "Impresión de guías";
    iframe.tabIndex = -1;
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.cssText = "position:fixed;left:-10px;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none";
    iframe.src = url;
    document.body.appendChild(iframe);
  });
}

/* ---------------- Modo automático ---------------- */

const CLAVE = "expedicion.impresion_automatica";
const PARAMETRO = "automatico";

const oyentes = new Set<() => void>();
/** Respaldo de esta pestaña cuando localStorage no se puede escribir. */
let enMemoria: boolean | null = null;

export function leerModoAutomatico(): boolean {
  if (enMemoria !== null) return enMemoria;
  try {
    return window.localStorage.getItem(CLAVE) === "1";
  } catch {
    return false;
  }
}

export function guardarModoAutomatico(activo: boolean): void {
  try {
    if (activo) window.localStorage.setItem(CLAVE, "1");
    else window.localStorage.removeItem(CLAVE);
    enMemoria = null;
  } catch {
    enMemoria = activo;
  }
  oyentes.forEach((avisar) => avisar());
}

/** Para `useSyncExternalStore`: cambios de esta pestaña y de las demás. */
export function suscribirModoAutomatico(avisar: () => void): () => void {
  const alCambiar = (e: StorageEvent) => {
    if (e.key === CLAVE || e.key === null) avisar();
  };
  oyentes.add(avisar);
  window.addEventListener("storage", alCambiar);
  return () => {
    oyentes.delete(avisar);
    window.removeEventListener("storage", alCambiar);
  };
}

/** Si la URL trae ?automatico=1, lo deja guardado en esta PC. */
export function activarAutomaticoDesdeUrl(): void {
  if (new URLSearchParams(window.location.search).get(PARAMETRO) === "1") guardarModoAutomatico(true);
}

/** Apaga el modo y saca el parámetro de la URL, para que no se vuelva a prender al recargar. */
export function desactivarAutomatico(): void {
  guardarModoAutomatico(false);
  const url = new URL(window.location.href);
  if (!url.searchParams.has(PARAMETRO)) return;
  url.searchParams.delete(PARAMETRO);
  window.history.replaceState(null, "", url);
}
