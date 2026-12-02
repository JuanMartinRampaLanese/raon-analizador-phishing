import type { Attachment } from "postal-mime";
import { firmaDe } from "../leer/adjuntos";
import {
  coleccionEnlaces,
  enlacesDeTexto,
  interpretarEnlace,
} from "../leer/enlaces";
import type { MensajeLeido } from "../modelo";

const MAX_IMAGEN = 5 * 1024 * 1024;
const MAX_IMAGENES = 10;
const MAX_PIXELES = 16_000_000;
const FORMATO_INLINE = /^data:image\/(?:png|jpeg|gif|webp|bmp);base64,/iu;

function esImagen(bytes: Uint8Array) {
  const firma = firmaDe(bytes);
  return (
    firma === "png" ||
    firma === "jpeg" ||
    firma === "gif" ||
    (bytes[0] === 0x42 && bytes[1] === 0x4d) ||
    (bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50)
  );
}

let lector: Promise<typeof import("zxing-wasm/reader")> | undefined;

async function decodificar(bytes: Uint8Array): Promise<string[]> {
  const imagen = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
  try {
    if (imagen.width * imagen.height > MAX_PIXELES) return [];
    const lienzo = new OffscreenCanvas(imagen.width, imagen.height);
    const contexto = lienzo.getContext("2d");
    if (!contexto) return [];
    contexto.drawImage(imagen, 0, 0);
    lector ??= import("zxing-wasm/reader").then((modulo) => {
      modulo.prepareZXingModule({
        overrides: {
          locateFile: () =>
            new URL("/zxing_reader.wasm", self.location.origin).href,
        },
      });
      return modulo;
    });
    const { readBarcodes } = await lector;
    const resultados = await readBarcodes(
      contexto.getImageData(0, 0, imagen.width, imagen.height),
      {
        formats: ["QRCode", "MicroQRCode", "RMQRCode"],
        textMode: "Plain",
        maxNumberOfSymbols: 100,
      },
    );
    return resultados
      .filter((resultado) => resultado.isValid)
      .map((resultado) => resultado.text);
  } finally {
    imagen.close();
  }
}

export function recolectarQr(leer = decodificar) {
  const imagenes: { bytes: Uint8Array; nombre: string }[] = [];
  const agregar = (bytes: Uint8Array, nombre: string) => {
    if (
      imagenes.length < MAX_IMAGENES &&
      bytes.length <= MAX_IMAGEN &&
      esImagen(bytes)
    )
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
      if (imagenes.length >= MAX_IMAGENES) return;
      const prefijo = FORMATO_INLINE.exec(origen)?.[0];
      if (
        !prefijo ||
        origen.length - prefijo.length > 4 * Math.ceil(MAX_IMAGEN / 3)
      )
        return;
      try {
        agregar(
          Uint8Array.from(atob(origen.slice(prefijo.length)), (c) =>
            c.charCodeAt(0),
          ),
          "Imagen en el mensaje",
        );
      } catch {
        // Una imagen con Base64 inválido no aporta datos.
      }
    },
    async incorporar(mensaje: MensajeLeido) {
      const enlaces = coleccionEnlaces();
      for (const enlace of mensaje.enlaces) enlaces.agregar(enlace);
      const codigosQr = new Set<string>();
      for (const { bytes, nombre } of imagenes) {
        try {
          for (const dato of await leer(bytes)) {
            const texto = dato.trim();
            const enlace =
              /^(?:https?|ftp|file|javascript|data):/iu.test(texto) ||
              texto.startsWith("//")
                ? interpretarEnlace(texto, "qr")
                : Array.from(enlacesDeTexto(texto)).find(
                    (encontrado) => encontrado.fragmento === texto,
                  )?.enlace;
            if (enlace) enlaces.agregar({ ...enlace, origen: "qr" });
            if (codigosQr.size < 5) codigosQr.add(enlace?.href ?? nombre);
          }
        } catch {
          // Una imagen inválida no impide revisar el resto del mensaje.
        }
      }
      if (codigosQr.size) {
        const resultado = enlaces.resultado();
        mensaje.enlaces = resultado.enlaces;
        mensaje.codigosQr = [...codigosQr];
        if (
          resultado.truncados &&
          !mensaje.avisos.includes("enlaces_truncados")
        )
          mensaje.avisos.push("enlaces_truncados");
      }
      imagenes.length = 0;
    },
  };
}
