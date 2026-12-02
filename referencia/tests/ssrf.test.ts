import { describe, expect, it } from "vitest";

import { esIpPublica, validarIps, validarUrlSalida } from "@/lib/consultas";

describe("guardia SSRF", () => {
  it.each([
    "127.0.0.1",
    "10.0.0.5",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fd00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
  ])("rechaza %s", (ip) => expect(esIpPublica(ip)).toBe(false));

  it.each(["1.1.1.1", "8.8.8.8", "2606:4700:4700::1111"])("acepta %s", (ip) => {
    expect(esIpPublica(ip)).toBe(true);
  });

  it("rechaza el host entero si mezcla una IP pública y una privada", () => {
    expect(() => validarIps(["1.1.1.1", "10.0.0.1"])).toThrow();
  });

  it("solo permite HTTP(S) en 80 y 443", () => {
    expect(() =>
      validarUrlSalida(new URL("http://example.com:8080/")),
    ).toThrow();
    expect(() => validarUrlSalida(new URL("ftp://example.com/"))).toThrow();
    expect(() =>
      validarUrlSalida(new URL("https://example.com/")),
    ).not.toThrow();
  });
});
