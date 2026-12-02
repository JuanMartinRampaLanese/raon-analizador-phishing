import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_RESPUESTA, RedNode } from "../lib/consultas/red-node";

const dobles = vi.hoisted(() => ({
  request: vi.fn(),
  resolveNs: vi.fn(),
  resolve4: vi.fn(),
  resolve6: vi.fn(),
  cancel: vi.fn(),
  setServers: vi.fn(),
}));

vi.mock("node:https", () => ({ request: dobles.request }));
vi.mock("node:dns/promises", () => ({
  Resolver: class {
    resolveNs = dobles.resolveNs;
    resolve4 = dobles.resolve4;
    resolve6 = dobles.resolve6;
    cancel = dobles.cancel;
    setServers = dobles.setServers;
  },
}));

function simularHttps(cuerpo: Buffer[]) {
  const respuesta = Object.assign(new EventEmitter(), {
    headers: {},
    statusCode: 200,
    destroy: vi.fn(),
  });
  dobles.request.mockImplementation(
    (_url: URL, _opciones: unknown, recibir: (r: typeof respuesta) => void) =>
      Object.assign(new EventEmitter(), {
        end() {
          recibir(respuesta);
          for (const bloque of cuerpo) {
            respuesta.emit("data", bloque);
            if (respuesta.destroy.mock.calls.length) return;
          }
          respuesta.emit("end");
        },
      }),
  );
  return respuesta;
}

describe("transporte de Node sin internet", () => {
  beforeEach(() => vi.resetAllMocks());

  it("conserva NXDOMAIN y distingue ENODATA, SERVFAIL y timeout", async () => {
    const red = new RedNode();
    for (const [code, esperado] of [
      ["ENOTFOUND", { ok: true, valor: null }],
      ["ENODATA", { ok: false, motivo: "error" }],
      ["ESERVFAIL", { ok: false, motivo: "error" }],
      ["ETIMEOUT", { ok: false, motivo: "timeout" }],
    ] as const) {
      dobles.resolveNs.mockRejectedValueOnce(
        Object.assign(new Error(), { code }),
      );
      expect(await red.resolverNs("registro.example")).toEqual(esperado);
    }
    expect(dobles.setServers).toHaveBeenCalledWith(["1.1.1.1", "8.8.8.8"]);
  });

  it("rechaza una resolución incompleta y acepta ausencia de una familia", async () => {
    const red = new RedNode();
    dobles.resolve4.mockResolvedValue(["8.8.8.8"]);
    dobles.resolve6.mockRejectedValueOnce(
      Object.assign(new Error(), { code: "ETIMEOUT" }),
    );
    expect(await red.resolverIps("registro.example")).toEqual({
      ok: false,
      motivo: "timeout",
    });
    dobles.resolve6.mockRejectedValueOnce(
      Object.assign(new Error(), { code: "ENODATA" }),
    );
    expect(await red.resolverIps("registro.example")).toEqual({
      ok: true,
      valor: ["8.8.8.8"],
    });
  });

  it("fija la IP, conserva el host TLS y limita la respuesta a 256 KB", async () => {
    const red = new RedNode();
    const url = new URL("https://registro.example/");
    simularHttps([Buffer.from("{}")]);
    expect(await red.solicitar(url, "8.8.8.8")).toEqual({
      ok: true,
      valor: { estado: 200, cuerpo: "{}", location: undefined },
    });
    const opciones = dobles.request.mock.calls[0][1];
    expect(opciones).toMatchObject({
      servername: "registro.example",
      rejectUnauthorized: true,
      agent: false,
      headers: { accept: "application/rdap+json" },
    });
    const callback = vi.fn();
    opciones.lookup("registro.example", { all: true }, callback);
    expect(callback).toHaveBeenCalledWith(null, [
      { address: "8.8.8.8", family: 4 },
    ]);
    const respuesta = simularHttps([
      Buffer.alloc(MAX_RESPUESTA),
      Buffer.alloc(1),
    ]);
    expect(await red.solicitar(url, "8.8.8.8")).toEqual({
      ok: false,
      motivo: "error",
    });
    expect(respuesta.destroy).toHaveBeenCalledOnce();
  });
});
