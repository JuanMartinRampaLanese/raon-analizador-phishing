import type { DatosDominio, Informe, MensajeLeido } from "../modelo";
import { erroresEntrada } from "../leer/entrada";

export const erroresAnalisis = {
  ...erroresEntrada,
  tiempo: "El análisis tardó demasiado. Probá con otro formato o escribinos.",
  inesperado: "No pudimos analizar el mensaje. Volvé a intentar.",
} as const;

export type CodigoError = keyof typeof erroresAnalisis;

export class ErrorAnalisis extends Error {
  constructor(public readonly codigo: CodigoError) {
    super(erroresAnalisis[codigo]);
  }
}

export type EntradaNavegador = {
  texto?: string;
  remitenteManual?: string;
  archivo?: ArrayBuffer;
  nombreArchivo?: string;
};

export type PedidoWorker =
  | { tipo: "leer"; entrada: EntradaNavegador }
  | {
      tipo: "informar";
      dominios: Record<string, DatosDominio>;
      ahora: string;
      duracionMs: number;
    };

export type RespuestaWorker =
  | { tipo: "leido"; mensaje: MensajeLeido; dominios: string[] }
  | { tipo: "informe"; informe: Informe }
  | { tipo: "error"; codigo: CodigoError };

export type ResultadoNavegador = { mensaje: MensajeLeido; informe: Informe };
