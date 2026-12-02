import { describe, expect, it, vi } from "vitest";
import { crearConsultas } from "../lib/consultas";
import { pedirConRedirecciones } from "../lib/consultas/http-seguro";
import type { Red } from "../lib/consultas/red";
import { esIpPublica } from "../lib/consultas/ssrf";

function redFalsa(): Red {
  return {
    resolverIps: vi.fn<Red["resolverIps"]>(async () => ({
      ok: true,
      valor: ["8.8.8.8"],
    })),
    resolverNs: vi.fn<Red["resolverNs"]>(async () => ({
      ok: true,
      valor: ["ns.empresa.example"],
    })),
    solicitar: vi.fn<Red["solicitar"]>(async (url) => ({
      ok: true,
      valor: {
        estado: 200,
        cuerpo: JSON.stringify(
          url.hostname === "data.iana.org"
            ? { services: [[["com"], ["https://registro.example/rdap/"]]] }
            : {
                events: [
                  {
                    eventAction: "registration",
                    eventDate: "2026-11-30T10:00:00Z",
                  },
                ],
              },
        ),
      },
    })),
  };
}

describe("consultas de dominio con red falsa", () => {
  it("consulta NS y fecha de registro con base, ruta e IP validadas", async () => {
    const red = redFalsa();
    expect(await crearConsultas(red)("registro.com")).toEqual({
      existe: { ok: true, valor: true },
      registrado: { ok: true, valor: "2026-11-30T10:00:00.000Z" },
    });
    expect(red.solicitar).toHaveBeenCalledWith(
      new URL("https://registro.example/rdap/domain/registro.com"),
      "8.8.8.8",
      expect.any(AbortSignal),
    );
  });

  it("distingue NXDOMAIN, timeout, 404 y terminación sin RDAP", async () => {
    const red = redFalsa();
    const solicitar = red.solicitar;
    red.solicitar = vi.fn<Red["solicitar"]>((url, ip, signal) =>
      url.hostname === "data.iana.org"
        ? solicitar(url, ip, signal)
        : Promise.resolve({ ok: true, valor: { estado: 404, cuerpo: "" } }),
    );
    red.resolverNs = vi.fn<Red["resolverNs"]>(async (nombre) =>
      nombre.endsWith(".uy")
        ? { ok: false, motivo: "timeout" }
        : { ok: true, valor: null },
    );
    const consultar = crearConsultas(red);
    expect(await consultar("registro.com")).toEqual({
      existe: { ok: true, valor: false },
      registrado: { ok: true, valor: null },
    });
    expect(await consultar("registro.uy")).toEqual({
      existe: { ok: false, motivo: "timeout" },
      registrado: null,
    });
  });

  it("separa un RDAP sin fecha de una respuesta inválida", async () => {
    const red = redFalsa();
    const solicitar = red.solicitar;
    red.solicitar = vi.fn<Red["solicitar"]>((url, ip, signal) =>
      url.hostname === "data.iana.org"
        ? solicitar(url, ip, signal)
        : Promise.resolve({
            ok: true,
            valor: {
              estado: 200,
              cuerpo: url.pathname.endsWith("/sinfecha.com")
                ? "{}"
                : "inválido",
            },
          }),
    );
    const consultar = crearConsultas(red);
    expect((await consultar("sinfecha.com")).registrado).toEqual({
      ok: true,
      valor: null,
    });
    expect((await consultar("invalido.com")).registrado).toEqual({
      ok: false,
      motivo: "error",
    });
  });

  it("comparte y vence el bootstrap a las 24 horas", async () => {
    const red = redFalsa();
    let ahora = 0;
    const consultar = crearConsultas(red, () => ahora);
    await Promise.all([consultar("registro.com"), consultar("segundo.com")]);
    ahora = 24 * 60 * 60 * 1000 - 1;
    await consultar("registro.com");
    expect(
      vi
        .mocked(red.resolverIps)
        .mock.calls.filter(([h]) => h === "data.iana.org"),
    ).toHaveLength(1);
    ahora++;
    await consultar("registro.com");
    expect(
      vi
        .mocked(red.resolverIps)
        .mock.calls.filter(([h]) => h === "data.iana.org"),
    ).toHaveLength(2);
  });

  it("excluye entradas sintéticas de las consultas reales", async () => {
    const red = redFalsa();
    const consultar = crearConsultas(red);
    for (const dominio of [
      "registro.example",
      "localhost",
      "203.0.113.10",
      "a_b.com",
      "a.com/ruta",
    ])
      await consultar(dominio);
    expect(red.resolverNs).not.toHaveBeenCalled();
    expect(red.solicitar).not.toHaveBeenCalled();
  });

  it("rechaza una base HTTP o una base que resuelve a una IP reservada", async () => {
    for (const base of [
      "http://registro.example/",
      "https://registro.example/",
    ]) {
      const red = redFalsa();
      red.resolverIps = vi.fn<Red["resolverIps"]>(async (host) => ({
        ok: true,
        valor: host === "data.iana.org" ? ["8.8.8.8"] : ["192.0.2.9"],
      }));
      red.solicitar = vi.fn<Red["solicitar"]>(async () => ({
        ok: true,
        valor: {
          estado: 200,
          cuerpo: JSON.stringify({ services: [[["com"], [base]]] }),
        },
      }));
      expect((await crearConsultas(red)("registro.com")).registrado).toEqual({
        ok: false,
        motivo: "error",
      });
      expect(red.solicitar).toHaveBeenCalledTimes(1);
    }
  });
});

describe("guardia SSRF reutilizada", () => {
  it("solo admite direcciones públicas unicast", () => {
    expect(esIpPublica("8.8.8.8")).toBe(true);
    for (const ip of [
      "127.0.0.1",
      "10.0.0.1",
      "::1",
      "::ffff:8.8.8.8",
      "203.0.113.10",
      "error",
    ])
      expect(esIpPublica(ip)).toBe(false);
  });

  it("rechaza todas las IPs de una resolución si alguna está reservada", async () => {
    const red = redFalsa();
    red.resolverIps = vi.fn<Red["resolverIps"]>(async () => ({
      ok: true,
      valor: ["8.8.8.8", "198.51.100.10"],
    }));
    expect(
      await pedirConRedirecciones(red, new URL("https://registro.example/")),
    ).toEqual({ ok: false, motivo: "error" });
    expect(red.solicitar).not.toHaveBeenCalled();
  });

  it("revalida redirecciones y restringe HTTPS y puerto", async () => {
    for (const location of [
      "http://registro.example/",
      "https://registro.example:444/",
      "https://reservado.example/",
    ]) {
      const red = redFalsa();
      red.resolverIps = vi.fn<Red["resolverIps"]>(async (host) => ({
        ok: true,
        valor: host === "reservado.example" ? ["203.0.113.8"] : ["8.8.8.8"],
      }));
      red.solicitar = vi.fn<Red["solicitar"]>(async () => ({
        ok: true,
        valor: { estado: 302, location, cuerpo: "" },
      }));
      expect(
        await pedirConRedirecciones(red, new URL("https://registro.example/")),
      ).toEqual({ ok: false, motivo: "error" });
      expect(red.solicitar).toHaveBeenCalledTimes(1);
    }
  });

  it("limita a dos redirecciones", async () => {
    const red = redFalsa();
    red.solicitar = vi.fn<Red["solicitar"]>(async (url) => ({
      ok: true,
      valor: { estado: 302, location: url.pathname + "otra/", cuerpo: "" },
    }));
    expect(
      await pedirConRedirecciones(red, new URL("https://registro.example/")),
    ).toEqual({ ok: false, motivo: "error" });
    expect(red.solicitar).toHaveBeenCalledTimes(3);
    expect(red.resolverIps).toHaveBeenCalledTimes(3);
  });
});
