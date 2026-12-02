import { describe, expect, it, vi } from "vitest";
import { crearServicioDominios, tiempoMaximo } from "../lib/servicio";
import { crearPostDominios } from "../lib/servicio/api";
import { crearNonce, politicaDeContenido } from "../lib/seguridad/csp";
import type { DatosDominio } from "../lib/modelo";

const registro: DatosDominio = {
  existe: { ok: true, valor: true },
  registrado: { ok: true, valor: "2025-01-01T00:00:00Z" },
};
const esperar = () => new Promise<DatosDominio>(() => {});
const reloj = () => {
  let ahora = 0;
  return {
    leer: () => ahora,
    avanzar: (ms: number) => {
      ahora += ms;
    },
  };
};

describe("servicio de dominios", () => {
  it("reusa por una hora y evita duplicados en un pedido", async () => {
    const tiempo = reloj();
    const consultar = vi.fn(async () => registro);
    const servicio = crearServicioDominios(consultar, tiempo.leer);
    expect(
      await servicio.obtenerDatosDominios(["example.net", "example.net"]),
    ).toEqual({ "example.net": registro });
    tiempo.avanzar(3_599_999);
    await servicio.obtenerDatosDominios(["example.net"]);
    expect(consultar).toHaveBeenCalledTimes(1);
    tiempo.avanzar(1);
    await servicio.obtenerDatosDominios(["example.net"]);
    expect(consultar).toHaveBeenCalledTimes(2);
  });

  it("mantiene hasta 2.000 dominios y descarta el de menor uso reciente", async () => {
    const consultar = vi.fn(async () => registro);
    const servicio = crearServicioDominios(consultar);
    await servicio.obtenerDatosDominios(["a.example", "b.example"]);
    for (let i = 0; i < 1998; i += 10) {
      await servicio.obtenerDatosDominios(
        Array.from(
          { length: Math.min(1998 - i, 10) },
          (_, j) => "local-" + (i + j) + ".example",
        ),
      );
    }
    await servicio.obtenerDatosDominios([
      "a.example",
      "c.example",
      "a.example",
    ]);
    expect(consultar).toHaveBeenCalledTimes(2001);
    await servicio.obtenerDatosDominios(["b.example"]);
    expect(consultar).toHaveBeenCalledTimes(2002);
  });

  it("limita por cliente y en total con ventanas móviles", () => {
    const tiempo = reloj();
    const servicio = crearServicioDominios(esperar, tiempo.leer);
    for (let i = 0; i < 30; i++) expect(servicio.admitir("mismo")).toBeNull();
    expect(servicio.admitir("mismo")).toBe(600);
    for (let i = 0; i < 90; i++) expect(servicio.admitir(String(i))).toBeNull();
    expect(servicio.admitir("nuevo")).toBe(60);
    tiempo.avanzar(60_000);
    expect(servicio.admitir("nuevo")).toBeNull();
    expect(servicio.admitir("mismo")).toBe(540);
    tiempo.avanzar(540_000);
    expect(servicio.admitir("mismo")).toBeNull();
  });

  it("conserva los resultados terminados y marca como timeout los pendientes", async () => {
    vi.useFakeTimers();
    try {
      const timeout = { ok: false, motivo: "timeout" };
      const consultar = vi.fn((dominio: string) =>
        dominio === "example.net" ? esperar() : Promise.resolve(registro),
      );
      const servicio = crearServicioDominios(consultar);
      // Vitest adelanta el plazo sin depender del reloj nativo de AbortSignal.
      const limite = vi
        .spyOn(AbortSignal, "timeout")
        .mockImplementation((ms) => {
          const controlador = new AbortController();
          setTimeout(() => controlador.abort(), ms);
          return controlador.signal;
        });
      const salida = servicio.obtenerDatosDominios([
        "example.com",
        "example.net",
      ]);
      expect(limite).toHaveBeenCalledExactlyOnceWith(8_000);
      await vi.advanceTimersByTimeAsync(tiempoMaximo);
      expect(await salida).toEqual({
        "example.com": registro,
        "example.net": { existe: timeout, registrado: timeout },
      });
      await servicio.obtenerDatosDominios(["example.com"]);
      expect(consultar).toHaveBeenCalledTimes(2);
    } finally {
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });

  it("reintenta datos sin resolver en el pedido siguiente", async () => {
    const consultar = vi
      .fn<() => Promise<DatosDominio>>()
      .mockRejectedValueOnce(new Error("falló el doble"))
      .mockResolvedValue(registro);
    const servicio = crearServicioDominios(consultar);
    await expect(
      servicio.obtenerDatosDominios(["example.net"]),
    ).resolves.toEqual({
      "example.net": {
        existe: { ok: false, motivo: "error" },
        registrado: { ok: false, motivo: "error" },
      },
    });
    await expect(
      servicio.obtenerDatosDominios(["example.net"]),
    ).resolves.toEqual({ "example.net": registro });
  });
});

function pedido(body: string, tipo = "application/json") {
  return new Request("http://localhost/api/dominios", {
    method: "POST",
    headers: { "content-type": tipo },
    body,
  });
}

describe("POST /api/dominios con red falsa", () => {
  it("devuelve resultados normalizados, sin CORS ni caché HTTP", async () => {
    const red = vi.fn(async () => registro);
    const post = crearPostDominios(crearServicioDominios(red));
    const respuesta = await post(
      pedido(
        JSON.stringify({ dominios: [" WWW.Example.NET. ", "example.net"] }),
      ),
    );
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("cache-control")).toBe("no-store");
    expect(respuesta.headers.has("access-control-allow-origin")).toBe(false);
    expect(await respuesta.json()).toEqual({
      resultados: { "example.net": registro },
    });
    expect(red).toHaveBeenCalledExactlyOnceWith(
      "example.net",
      expect.any(AbortSignal),
    );
  });

  it.each([
    ["JSON roto", "{"],
    ["sin dominios", '{"dominios":[]}'],
    [
      "más de diez",
      JSON.stringify({ dominios: Array(11).fill("example.net") }),
    ],
    ["campos extra", '{"dominios":["example.net"],"texto":"inventado"}'],
    ["TLD de prueba", '{"dominios":["reserva.example"]}'],
    ["IP", '{"dominios":["203.0.113.12"]}'],
    ["localhost", '{"dominios":["localhost"]}'],
    ["sufijo solo", '{"dominios":["com.uy"]}'],
    ["dirección con ruta", '{"dominios":["https://example.net/archivo"]}'],
    ["dirección de mail", '{"dominios":["alguien@reserva.example"]}'],
    ["cuerpo grande", " ".repeat(17 * 1024)],
  ])("devuelve 400 sin consultar al recibir %s", async (_nombre, cuerpo) => {
    const red = vi.fn(esperar);
    const post = crearPostDominios(crearServicioDominios(red));
    expect((await post(pedido(cuerpo))).status).toBe(400);
    expect(red).not.toHaveBeenCalled();
  });

  it("devuelve 429 con Retry-After", async () => {
    const consultar = vi.fn(async () => registro);
    const servicio = crearServicioDominios(consultar, () => 0);
    const post = crearPostDominios(servicio, () => "prueba");
    for (let i = 0; i < 30; i++) servicio.admitir("prueba");
    const respuesta = await post(pedido('{"dominios":["example.net"]}'));
    expect(respuesta.status).toBe(429);
    expect(respuesta.headers.get("retry-after")).toBe("600");
    expect(consultar).not.toHaveBeenCalled();
  });
});

it("compone una CSP de producción con nonce nuevo y los orígenes acotados", () => {
  const nonce = crearNonce();
  expect(crearNonce()).not.toBe(nonce);
  const csp = politicaDeContenido(nonce, false);
  expect(csp).toContain("'nonce-" + nonce + "' 'strict-dynamic'");
  expect(csp).toContain("connect-src 'self';");
  expect(csp).toContain("worker-src 'self' blob:");
  expect(csp.match(/'[^']*unsafe-[^']*'/gu)).toEqual(["'wasm-unsafe-eval'"]);
});
