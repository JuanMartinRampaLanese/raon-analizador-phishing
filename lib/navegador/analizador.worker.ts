import { armarInforme, dominiosAConsultar } from "../informe";
import { leerEntrada } from "../leer";
import { ErrorEntrada } from "../leer/entrada";
import type { MensajeLeido } from "../modelo";
import type { PedidoWorker, RespuestaWorker } from "./protocolo";
import { recolectarQr } from "./qr";

let mensaje: MensajeLeido | undefined;

function responder(respuesta: RespuestaWorker) {
  self.postMessage(respuesta);
}

self.onmessage = async ({ data }: MessageEvent<PedidoWorker>) => {
  try {
    if (data.tipo === "leer") {
      const { archivo, ...entrada } = data.entrada;
      const imagenes = recolectarQr();
      mensaje = await leerEntrada(
        {
          ...entrada,
          archivo: archivo ? new Uint8Array(archivo) : undefined,
        },
        imagenes,
      );
      await imagenes.incorporar(mensaje);
      responder({
        tipo: "leido",
        mensaje,
        dominios: dominiosAConsultar(mensaje),
      });
    } else if (mensaje) {
      const leido = mensaje;
      mensaje = undefined;
      responder({
        tipo: "informe",
        informe: armarInforme(
          leido,
          data.dominios,
          new Date(data.ahora),
          data.duracionMs,
        ),
      });
    } else {
      responder({ tipo: "error", codigo: "inesperado" });
    }
  } catch (error) {
    mensaje = undefined;
    responder({
      tipo: "error",
      codigo: error instanceof ErrorEntrada ? error.codigo : "inesperado",
    });
  }
};
