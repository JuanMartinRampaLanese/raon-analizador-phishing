import { MAX_PIXELES } from "./dimensiones-imagen";

let lector: Promise<typeof import("zxing-wasm/reader")> | undefined;

async function decodificar(bytes: Uint8Array): Promise<string[] | null> {
  const imagen = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
  try {
    if (imagen.width * imagen.height > MAX_PIXELES) return null;
    const lienzo = new OffscreenCanvas(imagen.width, imagen.height);
    const contexto = lienzo.getContext("2d");
    if (!contexto) return null;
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

self.onmessage = async ({ data }: MessageEvent<Uint8Array>) => {
  try {
    self.postMessage(await decodificar(data));
  } catch {
    self.postMessage(null);
  }
};
