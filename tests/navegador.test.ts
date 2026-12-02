import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { armarInforme, dominiosAConsultar } from "../lib/informe";
import { leerEntrada } from "../lib/leer";
import { analizarEnNavegador } from "../lib/navegador";
import type { PedidoWorker, RespuestaWorker } from "../lib/navegador/protocolo";
import type { MensajeLeido } from "../lib/modelo";

class WorkerFalso extends EventTarget {
  private mensaje?: MensajeLeido;
  constructor(
    private readonly dominiosFicticios?: string[],
    private readonly demora: Partial<Record<PedidoWorker["tipo"], number>> = {},
  ) {
    super();
  }
  terminate = vi.fn();
  postMessage = vi.fn(async (pedido: PedidoWorker) => {
    const espera = this.demora[pedido.tipo];
    if (espera) await new Promise((resolve) => setTimeout(resolve, espera));
    if (pedido.tipo === "leer") {
      const { archivo, ...entrada } = pedido.entrada;
      const mensaje = await leerEntrada({
        ...entrada,
        archivo: archivo && new Uint8Array(archivo),
      });
      this.mensaje = mensaje;
      this.responder({
        tipo: "leido",
        mensaje,
        dominios: this.dominiosFicticios ?? dominiosAConsultar(mensaje),
      });
    } else if (this.mensaje) {
      this.responder({
        tipo: "informe",
        informe: armarInforme(
          this.mensaje,
          pedido.dominios,
          new Date(pedido.ahora),
          pedido.duracionMs,
        ),
      });
    }
  });
  responder(data: RespuestaWorker) {
    this.dispatchEvent(new MessageEvent("message", { data }));
  }
  comoWorker = () => this as unknown as Worker;
}

describe("flujo del navegador", () => {
  it("hace un solo pedido con dominios ICANN y mantiene el mensaje dentro del análisis local", async () => {
    const worker = new WorkerFalso([
      "example.net",
      "example.net",
      "reserva.example",
      "localhost",
      "203.0.113.10",
    ]);
    const pedir = vi.fn<typeof fetch>(async () =>
      Response.json({
        resultados: {
          "example.net": {
            existe: { ok: true, valor: true },
            registrado: null,
          },
        },
      }),
    );
    const entrada = {
      texto: "Detalle privado en https://reserva.example/orden?dato=inventado",
      remitenteManual: "persona@remitente.example",
    };
    const resultado = await analizarEnNavegador(entrada, {
      crearWorker: worker.comoWorker,
      fetch: pedir,
    });
    expect(pedir).toHaveBeenCalledExactlyOnceWith(
      "/api/dominios",
      expect.objectContaining({
        method: "POST",
        body: '{"dominios":["example.net"]}',
        credentials: "omit",
        redirect: "error",
      }),
    );
    expect(resultado.mensaje.texto).toBe(entrada.texto);
    expect(Object.keys(resultado.informe.dominios)).toEqual(["example.net"]);
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it("transfiere el archivo y omite el pedido si solo hay dominios de prueba", async () => {
    const archivo = new TextEncoder().encode(
      readFileSync("test-data/mensajes/brou-puntos.eml", "utf8"),
    ).buffer;
    const pedir = vi.fn<typeof fetch>();
    const worker = new WorkerFalso();
    const resultado = await analizarEnNavegador(
      { archivo, nombreArchivo: "inventado.eml" },
      { crearWorker: worker.comoWorker, fetch: pedir },
    );
    expect(worker.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ tipo: "leer" }),
      [archivo],
    );
    expect(resultado.informe.veredicto).toBe("peligroso");
    expect(pedir).not.toHaveBeenCalled();
  });

  it("termina el worker que no responde a los 15 segundos", async () => {
    vi.useFakeTimers();
    try {
      const worker = new WorkerFalso();
      worker.postMessage.mockResolvedValue();
      const analizar = analizarEnNavegador(
        { texto: "Un aviso" },
        { crearWorker: worker.comoWorker },
      );
      const verificar = expect(analizar).rejects.toMatchObject({
        codigo: "tiempo",
      });
      await vi.advanceTimersByTimeAsync(15_000);
      await verificar;
      expect(worker.terminate).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("continúa con el informe si la consulta tarda más de 10 segundos", async () => {
    vi.useFakeTimers();
    try {
      const worker = new WorkerFalso(["example.net"]);
      const pedir = vi.fn<typeof fetch>(() => new Promise(() => {}));
      const analizar = analizarEnNavegador(
        { texto: "Un aviso" },
        { crearWorker: worker.comoWorker, fetch: pedir },
      );
      await vi.advanceTimersByTimeAsync(10_000);
      expect((await analizar).informe.dominios).toEqual({});
      expect(pedir.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("entrega el informe después de 6 s de lectura y 10 s de consulta", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    try {
      const worker = new WorkerFalso(["example.net"], {
        leer: 6_000,
        informar: 100,
      });
      const pedir = vi.fn<typeof fetch>(() => new Promise(() => {}));
      const analisis = analizarEnNavegador(
        { texto: "Un aviso" },
        { crearWorker: worker.comoWorker, fetch: pedir },
      );
      const verificar = expect(analisis).resolves.toMatchObject({
        informe: { dominios: {}, veredicto: "sin_senales" },
      });
      await vi.advanceTimersByTimeAsync(16_100);
      await verificar;
      expect(pedir).toHaveBeenCalledOnce();
      expect(worker.terminate).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("la lectura y el armado del informe comparten los 15 s del Worker", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    try {
      const worker = new WorkerFalso([], { leer: 6_000, informar: 9_001 });
      const analisis = analizarEnNavegador(
        { texto: "Un aviso" },
        { crearWorker: worker.comoWorker },
      );
      const verificar = expect(analisis).rejects.toMatchObject({
        codigo: "tiempo",
      });
      await vi.advanceTimersByTimeAsync(15_000);
      await verificar;
      expect(worker.terminate).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

function fuentes(directorio: string): string[] {
  const ignoradas = new Set([
    ".git",
    ".next",
    "node_modules",
    "referencia",
    "tests",
    "test-data",
    "coverage",
    ".taste-skill",
  ]);
  return readdirSync(directorio, { withFileTypes: true }).flatMap((entrada) => {
    if (ignoradas.has(entrada.name)) return [];
    const ruta = join(directorio, entrada.name);
    if (entrada.isDirectory()) return fuentes(ruta);
    return /\.[cm]?[jt]sx?$/u.test(entrada.name) ? [ruta] : [];
  });
}

it("prohíbe las vías de renderizado de HTML sin escapar en las fuentes", () => {
  const prohibido =
    /\b(?:dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|srcdoc)\b|<iframe\b/iu;
  expect(
    fuentes(".").filter((ruta) => prohibido.test(readFileSync(ruta, "utf8"))),
  ).toEqual([]);
});
