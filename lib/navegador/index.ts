import { z } from "zod";
import { dominioPublico } from "../dominios";
import type { DatosDominio } from "../modelo";
import {
  ErrorAnalisis,
  type EntradaNavegador,
  type PedidoWorker,
  type RespuestaWorker,
  type ResultadoNavegador,
} from "./protocolo";

const fallo = z.object({
  ok: z.literal(false),
  motivo: z.enum(["error", "timeout"]),
});
const esquemaDominio = z.object({
  existe: z.union([
    fallo,
    z.object({ ok: z.literal(true), valor: z.boolean() }),
  ]),
  registrado: z
    .union([
      fallo,
      z.object({
        ok: z.literal(true),
        valor: z.iso.datetime({ offset: true }).nullable(),
      }),
    ])
    .nullable(),
});
const esquemaRespuesta = z.object({
  resultados: z.record(z.string(), esquemaDominio),
});
const PLAZO_WORKER = 15_000;

function crearWorker() {
  return new Worker(new URL("./analizador.worker.ts", import.meta.url), {
    type: "module",
  });
}

function conversar<T extends RespuestaWorker["tipo"]>(
  worker: Worker,
  pedido: PedidoWorker,
  esperado: T,
  signal: AbortSignal,
  plazo: number,
): Promise<Extract<RespuestaWorker, { tipo: T }>> {
  if (signal.aborted) return Promise.reject(signal.reason);
  if (plazo <= 0) return Promise.reject(new ErrorAnalisis("tiempo"));
  return new Promise((resolve, reject) => {
    const limpiar = () => {
      clearTimeout(timer);
      worker.removeEventListener("message", recibir);
      worker.removeEventListener("error", fallar);
      worker.removeEventListener("messageerror", fallar);
      signal.removeEventListener("abort", abortar);
    };
    const fallar = () => {
      limpiar();
      reject(new ErrorAnalisis("inesperado"));
    };
    const abortar = () => {
      limpiar();
      reject(signal.reason);
    };
    const recibir = ({ data }: MessageEvent<RespuestaWorker>) => {
      limpiar();
      if (data.tipo === "error") reject(new ErrorAnalisis(data.codigo));
      else if (data.tipo === esperado)
        resolve(data as Extract<RespuestaWorker, { tipo: T }>);
      else fallar();
    };
    const timer = setTimeout(() => {
      limpiar();
      reject(new ErrorAnalisis("tiempo"));
    }, plazo);
    worker.addEventListener("message", recibir);
    worker.addEventListener("error", fallar);
    worker.addEventListener("messageerror", fallar);
    signal.addEventListener("abort", abortar, { once: true });
    try {
      const bytes = pedido.tipo === "leer" ? pedido.entrada.archivo : undefined;
      worker.postMessage(pedido, bytes ? [bytes] : []);
    } catch {
      fallar();
    }
  });
}

async function consultar(
  dominios: string[],
  signal: AbortSignal,
  pedir: typeof fetch,
): Promise<Record<string, DatosDominio>> {
  const publicos = [...new Set(dominios.filter(dominioPublico))].slice(0, 10);
  if (!publicos.length || signal.aborted) return {};

  const limite = new AbortController();
  const timer = setTimeout(() => limite.abort(), 10_000);
  const senal = AbortSignal.any([signal, limite.signal]);
  let alAbortar: (() => void) | undefined;
  try {
    const abortado = new Promise<Record<string, DatosDominio>>((resolve) => {
      alAbortar = () => resolve({});
      senal.addEventListener("abort", alAbortar, { once: true });
    });
    const pedido = (async () => {
      const respuesta = await pedir("/api/dominios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dominios: publicos }),
        signal: senal,
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
      });
      if (!respuesta.ok) return {};
      const datos = esquemaRespuesta.safeParse(await respuesta.json());
      if (!datos.success) return {};
      return Object.fromEntries(
        publicos
          .filter((d) => Object.hasOwn(datos.data.resultados, d))
          .map((d) => [d, datos.data.resultados[d]]),
      );
    })();
    return await Promise.race([pedido, abortado]);
  } catch {
    return {};
  } finally {
    clearTimeout(timer);
    if (alAbortar) senal.removeEventListener("abort", alAbortar);
  }
}

export async function analizarEnNavegador(
  entrada: EntradaNavegador,
  opciones: {
    signal?: AbortSignal;
    crearWorker?: () => Worker;
    fetch?: typeof fetch;
  } = {},
): Promise<ResultadoNavegador> {
  const inicio = performance.now();
  const ahora = new Date().toISOString();
  const signal = opciones.signal ?? new AbortController().signal;
  signal.throwIfAborted();
  const worker = (opciones.crearWorker ?? crearWorker)();
  const inicioLectura = performance.now();
  try {
    const leido = await conversar(
      worker,
      { tipo: "leer", entrada },
      "leido",
      signal,
      PLAZO_WORKER,
    );
    const restante = PLAZO_WORKER - (performance.now() - inicioLectura);
    const dominios = await consultar(
      leido.dominios,
      signal,
      opciones.fetch ?? fetch,
    );
    const resultado = await conversar(
      worker,
      {
        tipo: "informar",
        dominios,
        ahora,
        duracionMs: Math.round(performance.now() - inicio),
      },
      "informe",
      signal,
      restante,
    );
    return { mensaje: leido.mensaje, informe: resultado.informe };
  } finally {
    worker.terminate();
  }
}
