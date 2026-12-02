import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { crearConsultas } from "../lib/consultas";
import type { Red } from "../lib/consultas/red";
import { crearServicioDominios } from "../lib/servicio";
import { crearPostDominios } from "../lib/servicio/api";
import nextConfig from "../next.config";
import { proxy } from "../proxy";

function pedido(dominio = "example.com", sitio = "same-origin") {
  return new Request("https://analizador.example/api/dominios", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Sec-Fetch-Site": sitio },
    body: JSON.stringify({ dominios: [dominio] }),
  });
}

function apiFalsa(ips: Record<string, string[][]>, redirigir?: string) {
  const consultas = new Map<string, number>();
  const red: Red = {
    resolverNs: vi.fn<Red["resolverNs"]>(async () => ({
      ok: true,
      valor: ["ns.origen.example"],
    })),
    resolverIps: vi.fn<Red["resolverIps"]>(async (host) => {
      const turno = consultas.get(host) ?? 0;
      consultas.set(host, turno + 1);
      return { ok: true, valor: ips[host]?.[turno] ?? ["8.8.8.8"] };
    }),
    solicitar: vi.fn<Red["solicitar"]>(async (url) => ({
      ok: true,
      valor:
        url.hostname === "data.iana.org"
          ? {
              estado: 200,
              cuerpo: JSON.stringify({
                services: [[["com"], ["https://rdap-auditoria.example/"]]],
              }),
            }
          : redirigir && url.hostname === "rdap-auditoria.example"
            ? { estado: 302, cuerpo: "", location: redirigir }
            : { estado: 200, cuerpo: '{"events":[]}' },
    })),
  };
  return {
    red,
    post: crearPostDominios(crearServicioDominios(crearConsultas(red))),
  };
}

describe("SSRF a través de /api/dominios con red simulada", () => {
  it.each([
    "127.0.0.1",
    "10.20.30.40",
    "192.168.1.10",
    "172.16.0.10",
    "169.254.169.254",
    "::1",
    "fe80::1",
    "fc00::1",
    "::ffff:127.0.0.1",
    "::ffff:8.8.8.8",
  ])("rechaza RDAP cuando su host resuelve a %s", async (ip) => {
    const { red, post } = apiFalsa({ "rdap-auditoria.example": [[ip]] });
    const respuesta = await post(pedido());
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toMatchObject({
      resultados: {
        "example.com": { registrado: { ok: false, motivo: "error" } },
      },
    });
    expect(red.solicitar).toHaveBeenCalledOnce();
  });

  it("rechaza toda la resolución si una AAAA es privada aunque la A sea pública", async () => {
    const { red, post } = apiFalsa({
      "rdap-auditoria.example": [["8.8.8.8", "::1"]],
    });
    await post(pedido());
    expect(red.solicitar).toHaveBeenCalledOnce();
  });

  it("conecta a la IPv6 pública que validó", async () => {
    const ipv6 = "2001:4860:4860::8888";
    const { red, post } = apiFalsa({ "rdap-auditoria.example": [[ipv6]] });
    await post(pedido());
    expect(red.solicitar).toHaveBeenLastCalledWith(
      new URL("https://rdap-auditoria.example/domain/example.com"),
      ipv6,
      expect.any(AbortSignal),
    );
  });

  it("vuelve a validar un destino distinto indicado por RDAP", async () => {
    const { red, post } = apiFalsa(
      { "segundo-rdap.example": [["169.254.169.254"]] },
      "https://segundo-rdap.example/dominio",
    );
    const respuesta = await post(pedido());
    expect(await respuesta.json()).toMatchObject({
      resultados: { "example.com": { registrado: { ok: false } } },
    });
    expect(red.resolverIps).toHaveBeenLastCalledWith(
      "segundo-rdap.example",
      expect.any(AbortSignal),
    );
    expect(red.solicitar).toHaveBeenCalledTimes(2);
  });

  it("fija la primera IP validada y rechaza el cambio de DNS al redirigir al mismo host", async () => {
    const { red, post } = apiFalsa(
      { "rdap-auditoria.example": [["8.8.8.8"], ["127.0.0.1"]] },
      "/otra-ruta",
    );
    const respuesta = await post(pedido());
    expect(await respuesta.json()).toMatchObject({
      resultados: { "example.com": { registrado: { ok: false } } },
    });
    expect(red.resolverIps).toHaveBeenCalledTimes(3);
    expect(red.solicitar).toHaveBeenCalledTimes(2);
    expect(red.solicitar).toHaveBeenLastCalledWith(
      new URL("https://rdap-auditoria.example/domain/example.com"),
      "8.8.8.8",
      expect.any(AbortSignal),
    );
  });
});

describe("protecciones HTTP", () => {
  it.each(["cross-site", "same-site"])(
    "rechaza %s antes de consumir la cuota",
    async (sitio) => {
      const { red, post } = apiFalsa({});
      for (let i = 0; i < 31; i++)
        expect((await post(pedido(undefined, sitio))).status).toBe(403);
      expect(red.resolverNs).not.toHaveBeenCalled();
      expect((await post(pedido())).status).toBe(200);
    },
  );

  it("mantiene 30 pedidos por cliente y 120 globales, sin consultar al superar el límite", async () => {
    const servicio = crearServicioDominios(
      async () => ({ existe: { ok: true, valor: true }, registrado: null }),
      () => 0,
    );
    const post = crearPostDominios(
      servicio,
      (req) => req.headers.get("x-cliente-prueba") ?? "0",
    );
    const de = (i: number) => {
      const req = pedido();
      req.headers.set("x-cliente-prueba", String(i));
      return req;
    };
    for (let cliente = 0; cliente < 4; cliente++) {
      for (let i = 0; i < 30; i++)
        expect((await post(de(cliente))).status).toBe(200);
      const exceso = await post(de(cliente));
      expect(exceso.status).toBe(429);
      expect(exceso.headers.get("retry-after")).toBe("600");
    }
    const global = await post(de(4));
    expect(global.status).toBe(429);
    expect(global.headers.get("retry-after")).toBe("60");
  });

  it("no registra dominios, IPs ni el detalle de un fallo al consultar", async () => {
    const espias = ["log", "info", "warn", "error", "debug"] as const;
    const llamadas = espias.map((metodo) =>
      vi.spyOn(console, metodo).mockImplementation(() => {}),
    );
    const servicio = crearServicioDominios(async () => {
      throw new Error("example.com 192.0.2.17");
    });
    try {
      const req = pedido();
      req.headers.set("x-vercel-forwarded-for", "192.0.2.17");
      const respuesta = await crearPostDominios(servicio)(req);
      expect(respuesta.status).toBe(200);
      expect(await respuesta.text()).not.toContain("192.0.2.17");
      for (const espia of llamadas) expect(espia).not.toHaveBeenCalled();
    } finally {
      for (const espia of llamadas) espia.mockRestore();
    }
  });

  it("aplica HSTS, nosniff, permisos, referrer y CSP con nonce", async () => {
    const rutas = await nextConfig.headers?.();
    const headers = new Headers(
      rutas
        ?.find((ruta) => ruta.source === "/:path*")
        ?.headers.map(({ key, value }) => [key, value]),
    );
    expect(headers.get("strict-transport-security")).toBe(
      "max-age=31536000; includeSubDomains",
    );
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("referrer-policy")).toBe("no-referrer");
    expect(headers.get("permissions-policy")).toContain(
      "camera=(), microphone=()",
    );
    expect(nextConfig.poweredByHeader).toBe(false);
    const respuesta = proxy(new NextRequest("https://analizador.example/"));
    const csp = respuesta.headers.get("content-security-policy");
    for (const directiva of [
      "'strict-dynamic'",
      "'wasm-unsafe-eval'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "img-src 'self' data:",
      "connect-src 'self'",
    ])
      expect(csp).toContain(directiva);
    expect(csp).toMatch(/'nonce-[A-Za-z0-9+/]+=*'/u);
  });
});
