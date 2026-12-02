import { readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import { Resultado } from "../app/componentes/resultado";
import { armarInforme, dominiosAConsultar } from "../lib/informe";
import { leerEntrada } from "../lib/leer";
import { dimensionesImagen } from "../lib/navegador/dimensiones-imagen";
import { recolectarQr } from "../lib/navegador/qr";
import { politicaDeContenido } from "../lib/seguridad/csp";

const ahora = new Date("2026-12-02T15:00:00Z");
const mensajes = new URL("../test-data/mensajes/", import.meta.url);
const adjuntoPng = {
  filename: "prueba.png",
  mimeType: "image/png",
  disposition: null,
};

function cabeceraPng(ancho: number, alto: number) {
  const bytes = new Uint8Array(33);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  const vista = new DataView(bytes.buffer);
  vista.setUint32(16, ancho);
  vista.setUint32(20, alto);
  return bytes;
}

describe("archivos Outlook", () => {
  it("lee encabezados de transporte y conserva el cuerpo de texto y los enlaces HTML", async () => {
    const nombreArchivo = "outlook-inventado.msg";
    const archivo = await readFile(new URL(nombreArchivo, mensajes));
    const leido = await leerEntrada({ archivo, nombreArchivo });
    expect(leido).toMatchObject({
      tipo: "mail_completo",
      remitente: { direccion: "avisos@notificaciones.example" },
      responderA: [{ direccion: "equipo@notificaciones.example" }],
      asunto: "Aviso de prueba",
      fecha: ahora.toISOString(),
      autenticacion: { dmarc: "pass" },
      texto: "Hola. Te mandamos el catálogo de prueba.",
      enlaces: [
        { href: "https://notificaciones.example/catalogo", origen: "html" },
      ],
    });
  });

  it("rechaza un archivo renombrado a .msg", async () => {
    await expect(
      leerEntrada({
        archivo: new TextEncoder().encode(
          "From: prueba@notificaciones.example\nSubject: Inventado\n\nTexto.",
        ),
        nombreArchivo: "renombrado.msg",
      }),
    ).rejects.toMatchObject({ codigo: "archivo_invalido" });
  });
});

describe("códigos QR", () => {
  it.each([
    [
      "JPEG",
      [
        255, 216, 255, 224, 0, 4, 0, 0, 255, 194, 0, 11, 8, 0, 200, 1, 44, 1, 1,
        17, 0,
      ],
    ],
    ["GIF", [71, 73, 70, 56, 57, 97, 44, 1, 200, 0, 0, 0, 0]],
    [
      "BMP con filas de arriba hacia abajo",
      [
        66,
        77,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        40,
        0,
        0,
        0,
        44,
        1,
        0,
        0,
        56,
        255,
        255,
        255,
        ...Array<number>(28).fill(0),
      ],
    ],
    [
      "WebP extendido",
      [
        82, 73, 70, 70, 22, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 88, 10, 0, 0,
        0, 0, 0, 0, 0, 43, 1, 0, 199, 0, 0,
      ],
    ],
    [
      "WebP sin pérdida",
      [
        82, 73, 70, 70, 18, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 76, 5, 0, 0, 0,
        47, 43, 193, 49, 0, 0,
      ],
    ],
    [
      "WebP con pérdida",
      [
        82, 73, 70, 70, 22, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 32, 10, 0, 0,
        0, 0, 0, 0, 157, 1, 42, 44, 1, 200, 0,
      ],
    ],
  ])("lee las dimensiones de %s antes de decodificar", (_formato, bytes) => {
    expect(dimensionesImagen(Uint8Array.from(bytes))).toEqual({
      ancho: 300,
      alto: 200,
    });
  });

  it("decodifica con el WASM local y analiza los enlaces de una imagen inline", async () => {
    const bytesWasm = await readFile(
      new URL(import.meta.resolve("zxing-wasm/reader/zxing_reader.wasm")),
    );
    prepareZXingModule({
      overrides: { wasmBinary: new Uint8Array(bytesWasm).buffer },
    });
    const leer = vi.fn(async (imagen: Uint8Array) =>
      (
        await readBarcodes(imagen, { formats: ["QRCode"], textMode: "Plain" })
      ).map((resultado) => resultado.text),
    );
    const imagenes = recolectarQr(leer);
    const nombreArchivo = "qr-en-linea.eml";
    const archivo = await readFile(new URL(nombreArchivo, mensajes));
    const leido = await leerEntrada({ archivo, nombreArchivo }, imagenes);
    expect(leido.enlaces).toEqual([]);
    await imagenes.incorporar(leido);
    expect(leer).toHaveBeenCalledOnce();
    expect(leido.enlaces).toMatchObject([
      { href: "https://consulta-catalogo.example/turnos", origen: "qr" },
    ]);
    expect(dominiosAConsultar(leido)).toEqual([
      "notificaciones.example",
      "consulta-catalogo.example",
    ]);
    const informe = armarInforme(leido, {}, ahora, 0);
    expect(informe.veredicto).toBe("sospechoso");
    expect(informe.senales).toMatchObject([
      {
        codigo: "adjunto.qr",
        peso: "media",
        evidencia: ["hxxps://consulta-catalogo[.]example/turnos"],
      },
    ]);
  });

  it("limita cantidad y tamaño, acepta Base64 inline e ignora imágenes remotas y SVG", async () => {
    const png = cabeceraPng(4000, 4000);
    const limite = 5 * 1024 * 1024;
    const excedida = new Uint8Array(limite + 1);
    excedida.set(png);
    const exacta = excedida.subarray(0, limite);
    const leer = vi.fn(async () => ["Texto inventado"]);
    const imagenes = recolectarQr(leer);
    const leido = await leerEntrada({ texto: "Correo inventado" });
    imagenes.imagen("https://imagenes.example/remota.png");
    imagenes.imagen("data:image/svg+xml;base64,PHN2Zz4=");
    imagenes.adjunto({ ...adjuntoPng, content: excedida });
    imagenes.imagen(
      "data:image/png;base64," + Buffer.from(png).toString("base64"),
    );
    imagenes.adjunto({ ...adjuntoPng, content: exacta });
    for (let i = 0; i < 9; i++)
      imagenes.adjunto({ ...adjuntoPng, content: png });
    await imagenes.incorporar(leido);
    expect(leer).toHaveBeenCalledTimes(10);
    expect(leer).toHaveBeenNthCalledWith(1, png);
    expect(leer).toHaveBeenNthCalledWith(2, exacta);
    expect(leido.enlaces).toEqual([]);
    expect(leido.codigosQr).toEqual({
      destinos: [],
      sinEnlace: ["Imagen en el mensaje", "prueba.png"],
    });
    expect(leido.avisos).toEqual(["qr_incompleto"]);
  });

  it("saltea un PNG de 12000 por 12000 sin llamar al decodificador", async () => {
    const leer = vi.fn(async () => []);
    const imagenes = recolectarQr(leer);
    const leido = await leerEntrada({ texto: "Mensaje inventado" });
    imagenes.adjunto({ ...adjuntoPng, content: cabeceraPng(12000, 12000) });
    await imagenes.incorporar(leido);
    expect(leer).not.toHaveBeenCalled();
    expect(leido.avisos).toEqual(["qr_incompleto"]);
  });

  it("corta la lectura a los 5 s, conserva lo leído y muestra el aviso en el informe", async () => {
    const leido = await leerEntrada({ texto: "Mensaje inventado" });
    const leer = vi
      .fn<() => Promise<string[]>>()
      .mockResolvedValueOnce(["https://notificaciones.example/entrada/123"])
      .mockImplementationOnce(
        () =>
          new Promise((resolver) =>
            setTimeout(() => resolver(["https://tarde.example/"]), 5_001),
          ),
      );
    const imagenes = recolectarQr(leer);
    for (let i = 0; i < 3; i++)
      imagenes.adjunto({ ...adjuntoPng, content: cabeceraPng(120, 120) });

    vi.useFakeTimers();
    try {
      const lectura = imagenes.incorporar(leido);
      await vi.advanceTimersByTimeAsync(5_000);
      await lectura;
      const informe = armarInforme(leido, {}, ahora, 5_000);
      expect(informe.veredicto).toBe("sospechoso");
      expect(leido.avisos).toEqual(["qr_incompleto"]);
      expect(leer).toHaveBeenCalledTimes(2);
      await vi.runAllTimersAsync();
      expect(leido.enlaces.map(({ href }) => href)).toEqual([
        "https://notificaciones.example/entrada/123",
      ]);
      const html = renderToStaticMarkup(
        createElement(Resultado, { informe, mensaje: leido }),
      );
      expect(html).toContain(
        "No revisamos todas las imágenes en busca de códigos QR",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("caso 34: conserva el enlace propio sin sumar una señal si pasó DMARC", async () => {
    const href = "https://notificaciones.example/entrada/123";
    const imagenes = recolectarQr(async () => [href]);
    const nombreArchivo = "qr-propio.eml";
    const archivo = await readFile(new URL(nombreArchivo, mensajes));
    const mensaje = await leerEntrada({ archivo, nombreArchivo }, imagenes);
    await imagenes.incorporar(mensaje);
    const informe = armarInforme(mensaje, {}, ahora, 0);
    const esperado = JSON.parse(
      await readFile(
        new URL("../test-data/esperado/qr-propio.json", import.meta.url),
        "utf8",
      ),
    );
    expect({
      veredicto: informe.veredicto,
      marca: informe.marcaReclamada,
      senales: informe.senales,
      faltan: informe.faltan,
      remitenteVerificado: informe.remitenteVerificado,
    }).toEqual(esperado);
    expect(mensaje.avisos).toEqual([]);
    expect(informe.mensaje.enlaces).toMatchObject([{ href, origen: "qr" }]);
    const html = renderToStaticMarkup(
      createElement(Resultado, { informe, mensaje }),
    );
    expect(html).toContain(
      "<code>hxxps://notificaciones[.]example/entrada/123</code> (código QR)",
    );
    expect(html).not.toContain(`href="${href}"`);
  });

  it.each([
    {
      destinos: [
        "https://itau.com.br/entrada",
        "https://turnos.itau.com.uy/entrada",
      ],
      haySenal: false,
    },
    {
      destinos: [
        "https://itau.com.br/entrada",
        "https://turnos-ficticios.example/entrada",
      ],
      haySenal: true,
    },
  ])(
    "distingue destinos oficiales y externos aun con DMARC pass ($haySenal)",
    async ({ destinos, haySenal }) => {
      const mensaje = await leerEntrada({
        texto:
          "From: Itaú <avisos@itau.com.uy>\nAuthentication-Results: mx.notificaciones.example; dmarc=pass\n\nTu entrada.",
      });
      const imagenes = recolectarQr(async () => destinos);
      imagenes.adjunto({ ...adjuntoPng, content: cabeceraPng(120, 120) });
      await imagenes.incorporar(mensaje);
      const informe = armarInforme(mensaje, {}, ahora, 0);
      expect(
        informe.senales.some(({ codigo }) => codigo === "adjunto.qr"),
      ).toBe(haySenal);
    },
  );

  it("lista el QR sin enlace por nombre de imagen, sin mostrar el contenido ni emitir una señal", async () => {
    const imagenes = recolectarQr(async () => ["Texto inventado del QR"]);
    const mensaje = await leerEntrada({ texto: "Mensaje inventado" });
    imagenes.adjunto({ ...adjuntoPng, content: cabeceraPng(180, 180) });
    await imagenes.incorporar(mensaje);
    const informe = armarInforme(mensaje, {}, ahora, 0);
    expect(informe.senales).toEqual([]);
    expect(informe.mensaje.enlaces).toEqual([]);
    const html = renderToStaticMarkup(
      createElement(Resultado, { informe, mensaje }),
    );
    expect(html).toContain("<h3>Códigos QR sin enlace</h3>");
    expect(html).toContain("<li>prueba[.]png</li>");
    expect(html).not.toContain("Texto inventado del QR");
  });

  it("usa el enlace de LinkedIn indicado en la SPEC", async () => {
    const readme = await readFile(
      new URL("../README.md", import.meta.url),
      "utf8",
    );
    expect(readme).toContain(
      "[LinkedIn](https://www.linkedin.com/in/juanmartinrampa)",
    );
  });

  it("permite compilar WASM sin relajar las restricciones de producción", () => {
    const csp = politicaDeContenido("inventado", false);
    expect(csp).toContain("'strict-dynamic' 'wasm-unsafe-eval'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toContain("connect-src 'self';");
  });
});
