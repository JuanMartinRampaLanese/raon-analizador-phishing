import { readFileSync } from "node:fs";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Resultado } from "../app/componentes/resultado";
import { armarInforme } from "../lib/informe";
import { leerEntrada } from "../lib/leer";
import { config, proxy } from "../proxy";

const ahora = new Date("2026-12-02T15:00:00Z");
const leerEjemplo = async (nombreArchivo: string) =>
  leerEntrada({
    archivo: readFileSync("test-data/mensajes/" + nombreArchivo),
    nombreArchivo,
  });

describe("reglas de la revisión", () => {
  it.each([
    ["maps.google.com", undefined],
    ["https://www.mitienda.example/catalogo/Google", undefined],
    ["x".repeat(153) + " Google.com", undefined],
    ["BROU: revisá https://maps.google.com", "brou"],
    ["https://maps.google.com y un aviso de Itaú", "itau"],
  ])("detecta la marca a partir del texto %s", async (texto, marca) => {
    const mensaje = await leerEntrada({ texto });
    expect(armarInforme(mensaje, {}, ahora, 0).marcaReclamada?.id).toBe(marca);
  });

  it.each([
    "Tu paquete está retenido. Pagá el envío.",
    "Tu paquete está retenido. Mirá https://envios.example/aviso",
    "Pagá el envío en https://envios.example/pago",
  ])("omite cobro con gancho si falta una condición en %s", async (texto) => {
    const mensaje = await leerEntrada({ texto });
    expect(
      armarInforme(mensaje, {}, ahora, 0).senales.map(({ codigo }) => codigo),
    ).not.toContain("contenido.cobro_con_gancho");
  });

  it("omite cobro con gancho cuando DMARC pasó, incluso en un dominio ajeno a las marcas", async () => {
    const archivo = new TextEncoder().encode(
      "From: avisos@envios.example\r\nAuthentication-Results: mx.example; dmarc=pass\r\n\r\nTu paquete está retenido. Pagá el envío en https://envios.example/pago",
    );
    const mensaje = await leerEntrada({
      archivo,
      nombreArchivo: "inventado.eml",
    });
    const informe = armarInforme(mensaje, {}, ahora, 0);
    expect(informe.remitenteVerificado).toBe(true);
    expect(informe.senales.map(({ codigo }) => codigo)).toEqual([
      "contenido.pide_pago",
      "contenido.gancho",
    ]);
  });
});

describe("informe web", () => {
  it("muestra antes de los desplegables las notas con y sin datos faltantes", async () => {
    const mensajes = [
      await leerEntrada({ texto: "Un aviso" }),
      await leerEjemplo("dgi-oficial.eml"),
    ];
    expect(armarInforme(mensajes[1], {}, ahora, 0).faltan).toEqual([]);
    for (const mensaje of mensajes) {
      const informe = armarInforme(mensaje, {}, ahora, 0);
      expect(informe.notas).toHaveLength(1);
      const html = renderToStaticMarkup(
        <Resultado mensaje={mensaje} informe={informe} />,
      );
      const nota = html.indexOf(informe.notas[0]);
      expect(nota).toBeGreaterThan(html.indexOf("Notas del análisis"));
      expect(nota).toBeLessThan(html.indexOf(">El mensaje</summary>"));
      expect(html.split(informe.notas[0])).toHaveLength(2);
    }
  });

  it("muestra dónde reportar a CERTuy y cómo pedir ayuda si ya hizo clic", async () => {
    const mensaje = await leerEntrada({ texto: "Un aviso" });
    const informe = armarInforme(mensaje, {}, ahora, 0);
    const html = renderToStaticMarkup(
      <Resultado mensaje={mensaje} informe={informe} />,
    );
    expect(html).toContain("formulario en gub.uy o por mail a cert@cert.uy.");
    expect(html).toContain("Si ya hiciste clic o pusiste datos</summary><p>");
    expect(html).toContain("llamá ya a tu banco y escribinos.</p>");
  });

  it("mantiene el espaciado negativo en -0.03 em como mínimo", () => {
    const css = readFileSync("app/globals.css", "utf8");
    const espaciados = [...css.matchAll(/letter-spacing:\s*(-[\d.]+)em/gu)];
    expect(espaciados.length).toBeGreaterThan(0);
    for (const [, valor] of espaciados)
      expect(Number(valor)).toBeGreaterThanOrEqual(-0.03);
  });
});

it("incluye la 404 en el proxy y aplica un nonce distinto por pedido", () => {
  const coincide = (url: string) =>
    unstable_doesMiddlewareMatch({ config, url });
  for (const ruta of ["/", "/ejemplo", "/ruta-inventada", "/apiario"])
    expect(coincide(ruta)).toBe(true);
  for (const ruta of [
    "/api",
    "/api/dominios",
    "/_next/static/app.js",
    "/_next/image",
    "/icon.svg",
    "/opengraph-image",
  ])
    expect(coincide(ruta)).toBe(false);
  const solicitar = () =>
    proxy(new NextRequest("http://localhost/ruta-inventada"));
  const primera = solicitar();
  const politica = primera.headers.get("content-security-policy");
  expect(politica).toMatch(/'nonce-[A-Za-z0-9+/]+=+' 'strict-dynamic'/u);
  expect(
    primera.headers.get("x-middleware-request-content-security-policy"),
  ).toBe(politica);
  expect(solicitar().headers.get("content-security-policy")).not.toBe(politica);
});
