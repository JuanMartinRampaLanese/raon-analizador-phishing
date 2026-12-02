import type { Attachment } from "postal-mime";
import {
  coleccionEnlaces,
  enlacesDeTexto,
  interpretarEnlace,
} from "../leer/enlaces";
import type { Enlace, MensajeLeido } from "../modelo";
import { dimensionesImagen, MAX_PIXELES } from "./dimensiones-imagen";

const MAX_IMAGEN = 5 * 1024 * 1024;
const MAX_IMAGENES = 10;
const PLAZO_QR = 5_000;
const FORMATO_INLINE = /^data:image\/(?:png|jpeg|gif|webp|bmp);base64,/iu;

function leerEnWorker(
  worker: Worker,
  bytes: Uint8Array,
): Promise<string[] | null> {
  return new Promise((resolver) => {
    worker.onmessage = ({ data }: MessageEvent<string[] | null>) =>
      resolver(data);
    worker.onerror = (error) => {
      error.preventDefault();
      resolver(null);
    };
    worker.onmessageerror = () => resolver(null);
    worker.postMessage(bytes);
  });
}

function enlaceDeQr(dato: string): Enlace | null {
  const texto = dato.trim();
  if (
    /^(?:https?|ftp|file|javascript|data):/iu.test(texto) ||
    texto.startsWith("//")
  )
    return interpretarEnlace(texto, "qr");

  for (const { fragmento, enlace } of enlacesDeTexto(texto)) {
    if (fragmento === texto) return { ...enlace, origen: "qr" };
  }
  return null;
}

export function recolectarQr(
  leer?: (bytes: Uint8Array) => Promise<string[] | null>,
) {
  const imagenes: { bytes: Uint8Array; nombre: string }[] = [];
  let incompleto = false;
  const agregar = (bytes: Uint8Array, nombre: string) => {
    const dimensiones = dimensionesImagen(bytes);
    if (!dimensiones) return;
    if (
      dimensiones === "invalida" ||
      dimensiones.ancho <= 0 ||
      dimensiones.alto <= 0 ||
      dimensiones.ancho * dimensiones.alto > MAX_PIXELES ||
      bytes.length > MAX_IMAGEN ||
      imagenes.length >= MAX_IMAGENES
    ) {
      incompleto = true;
      return;
    }
    imagenes.push({ bytes, nombre });
  };

  return {
    adjunto(archivo: Attachment) {
      if (typeof archivo.content !== "string") {
        agregar(
          archivo.content instanceof Uint8Array
            ? archivo.content
            : new Uint8Array(archivo.content),
          archivo.filename || "Imagen adjunta",
        );
      }
    },
    imagen(origen: string) {
      const prefijo = FORMATO_INLINE.exec(origen)?.[0];
      if (!prefijo) return;
      if (
        imagenes.length >= MAX_IMAGENES ||
        origen.length - prefijo.length > 4 * Math.ceil(MAX_IMAGEN / 3)
      ) {
        incompleto = true;
        return;
      }
      try {
        agregar(
          Uint8Array.from(atob(origen.slice(prefijo.length)), (c) =>
            c.charCodeAt(0),
          ),
          "Imagen en el mensaje",
        );
      } catch {
        incompleto = true;
      }
    },
    async incorporar(mensaje: MensajeLeido) {
      const enlaces = coleccionEnlaces();
      for (const enlace of mensaje.enlaces) enlaces.agregar(enlace);
      const destinos = new Map<
        string,
        Pick<Enlace, "href" | "organizacional">
      >();
      const sinEnlace = new Set<string>();
      if (imagenes.length) {
        // El WASM puede bloquear su hilo. El plazo vive en el Worker del análisis.
        let worker: Worker | undefined;
        const decodificar =
          leer ??
          ((bytes: Uint8Array) => {
            worker ??= new Worker(
              new URL("./decodificar-qr.worker.ts", import.meta.url),
              { type: "module" },
            );
            return leerEnWorker(worker, bytes);
          });
        const vence = performance.now() + PLAZO_QR;
        let cancelarPlazo: (() => void) | undefined;
        const plazo = new Promise<undefined>((resolver) => {
          const temporizador = setTimeout(resolver, PLAZO_QR);
          cancelarPlazo = () => clearTimeout(temporizador);
        });
        try {
          for (const { bytes, nombre } of imagenes) {
            if (performance.now() >= vence) {
              incompleto = true;
              break;
            }
            try {
              const resultados = await Promise.race([
                plazo,
                decodificar(bytes),
              ]);
              if (resultados === undefined || performance.now() >= vence) {
                incompleto = true;
                break;
              }
              if (resultados === null) {
                incompleto = true;
                continue;
              }
              for (const dato of resultados) {
                const enlace = enlaceDeQr(dato);
                if (enlace) {
                  enlaces.agregar(enlace);
                  destinos.set(enlace.href, {
                    href: enlace.href,
                    organizacional: enlace.organizacional,
                  });
                } else {
                  sinEnlace.add(nombre);
                }
              }
            } catch {
              incompleto = true;
            }
          }
        } finally {
          cancelarPlazo?.();
          worker?.terminate();
          imagenes.length = 0;
        }
      }
      if (destinos.size || sinEnlace.size) {
        const resultado = enlaces.resultado();
        mensaje.enlaces = resultado.enlaces;
        mensaje.codigosQr = {
          destinos: [...destinos.values()],
          sinEnlace: [...sinEnlace],
        };
        if (
          resultado.truncados &&
          !mensaje.avisos.includes("enlaces_truncados")
        )
          mensaje.avisos.push("enlaces_truncados");
      }
      if (incompleto && !mensaje.avisos.includes("qr_incompleto"))
        mensaje.avisos.push("qr_incompleto");
    },
  };
}
