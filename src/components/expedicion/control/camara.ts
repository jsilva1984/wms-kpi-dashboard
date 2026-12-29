import { codigoAInformar } from "@/lib/expedicion/control";

/** Unas 8 lecturas por segundo: alcanza para escanear y no recalienta el celular. */
const MS_ENTRE_LECTURAS = 125;

/* TypeScript todavía no trae los tipos de BarcodeDetector ni de la linterna. */
interface CodigoDetectado {
  rawValue: string;
  boundingBox: DOMRectReadOnly;
}
interface Detector {
  detect(fuente: HTMLVideoElement): Promise<CodigoDetectado[]>;
}
interface ClaseDetector {
  new (opciones: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
}
type ConLinterna = { torch?: boolean };

/** `message` se muestra tal cual al usuario. */
export class ErrorCamara extends Error {
  /** false = este navegador no va a poder nunca. */
  readonly reintentable: boolean;

  constructor(mensaje: string, reintentable: boolean) {
    super(mensaje);
    this.name = "ErrorCamara";
    this.reintentable = reintentable;
  }
}

export interface Camara {
  /** null = el equipo no tiene linterna. */
  linterna: ((encender: boolean) => Promise<void>) | null;
}

export interface OpcionesCamara {
  video: HTMLVideoElement;
  /** Código → última vez en cuadro. Se conserva entre pausas para no repetir el que quedó a la vista. */
  vistos: Map<string, number>;
  alLeer: (codigo: string) => void;
  /** El sistema cortó la cámara (p. ej. la tomó otra aplicación). */
  alCortarse: (error: ErrorCamara) => void;
  /** Al abortar se suelta la cámara. */
  signal: AbortSignal;
}

async function crearDetector(): Promise<Detector> {
  const Clase = (window as Window & { BarcodeDetector?: ClaseDetector }).BarcodeDetector;
  try {
    if (Clase && (await Clase.getSupportedFormats()).includes("code_128")) return new Clase({ formats: ["code_128"] });
  } catch {
    // Se informa igual que si no existiera.
  }
  throw new ErrorCamara(
    "Este navegador no lee códigos con la cámara: usá Chrome en Android o escribí el código.",
    false
  );
}

async function pedirStream(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (e) {
    const sinPermiso = e instanceof DOMException && e.name === "NotAllowedError";
    throw new ErrorCamara(
      sinPermiso
        ? "No hay permiso para usar la cámara: habilitala en el navegador o escribí el código."
        : "No se pudo abrir la cámara: probá de nuevo o escribí el código.",
      true
    );
  }
}

/** Con varios códigos en cuadro, el más cercano al centro es el que se está apuntando. */
function delCentroAfuera(codigos: readonly CodigoDetectado[], video: HTMLVideoElement): string[] {
  const distancia = ({ boundingBox: b }: CodigoDetectado) =>
    Math.hypot(b.x + b.width / 2 - video.videoWidth / 2, b.y + b.height / 2 - video.videoHeight / 2);
  return [...codigos]
    .sort((a, b) => distancia(a) - distancia(b))
    .map((c) => c.rawValue.trim())
    .filter((c) => c !== "");
}

/** Abre la cámara y lee hasta que se aborta `signal`. null = se abortó antes de abrir. Rechaza con `ErrorCamara`. */
export async function abrirCamara({ video, vistos, alLeer, alCortarse, signal }: OpcionesCamara): Promise<Camara | null> {
  const detector = await crearDetector();
  if (signal.aborted) return null;
  const stream = await pedirStream();
  const soltar = () => {
    for (const t of stream.getTracks()) t.stop();
    if (video.srcObject === stream) video.srcObject = null;
  };
  if (signal.aborted) {
    soltar();
    return null;
  }
  signal.addEventListener("abort", soltar, { once: true });

  const pista = stream.getVideoTracks()[0];
  pista.addEventListener("ended", () => {
    if (!signal.aborted) alCortarse(new ErrorCamara("La cámara se cortó: probá de nuevo o escribí el código.", true));
  });

  video.srcObject = stream;
  // play() rechaza si se suelta la cámara mientras arranca.
  await video.play().catch(() => undefined);
  if (signal.aborted) return null;

  // La pausa no cuenta como tiempo sin ver el código.
  for (const codigo of vistos.keys()) vistos.set(codigo, Date.now());

  const vuelta = async () => {
    if (signal.aborted) return;
    try {
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        const detectados = await detector.detect(video);
        if (signal.aborted) return;
        const codigo = codigoAInformar(vistos, delCentroAfuera(detectados, video), Date.now());
        if (codigo !== null) alLeer(codigo);
      }
    } catch {
      // Un cuadro que no se pudo leer: se sigue con el próximo.
    }
    if (!signal.aborted) window.setTimeout(vuelta, MS_ENTRE_LECTURAS);
  };
  void vuelta();

  const capacidades: MediaTrackCapabilities & ConLinterna = pista.getCapabilities?.() ?? {};
  return {
    linterna: capacidades.torch
      ? (encender) => {
          const pedido: MediaTrackConstraintSet & ConLinterna = { torch: encender };
          return pista.applyConstraints({ advanced: [pedido] });
        }
      : null,
  };
}
