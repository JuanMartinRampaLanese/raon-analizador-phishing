import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import { armarInforme, dominiosAConsultar } from "../lib/informe";
import { leerEntrada } from "../lib/leer";
import { recolectarQr } from "../lib/navegador/qr";
import { politicaDeContenido } from "../lib/seguridad/csp";

const ahora = new Date("2026-12-02T15:00:00Z");
const mensajes = new URL("../test-data/mensajes/", import.meta.url);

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
    const png = Uint8Array.of(137, 80, 78, 71);
    const limite = 5 * 1024 * 1024;
    const excedida = new Uint8Array(limite + 1);
    excedida.set(png);
    const exacta = excedida.subarray(0, limite);
    const leer = vi.fn(async () => ["Texto inventado"]);
    const imagenes = recolectarQr(leer);
    const leido = await leerEntrada({ texto: "Correo inventado" });
    const adjunto = {
      filename: "prueba.png",
      mimeType: "image/png",
      disposition: null,
    };
    imagenes.imagen("https://imagenes.example/remota.png");
    imagenes.imagen("data:image/svg+xml;base64,PHN2Zz4=");
    imagenes.adjunto({ ...adjunto, content: excedida });
    imagenes.imagen("data:image/png;base64,iVBORw==");
    imagenes.adjunto({ ...adjunto, content: exacta });
    for (let i = 0; i < 9; i++) imagenes.adjunto({ ...adjunto, content: png });
    await imagenes.incorporar(leido);
    expect(leer).toHaveBeenCalledTimes(10);
    expect(leer).toHaveBeenNthCalledWith(1, png);
    expect(leer).toHaveBeenNthCalledWith(2, exacta);
    expect(leido.enlaces).toEqual([]);
    expect(leido.codigosQr).toEqual(["Imagen en el mensaje", "prueba.png"]);
  });

  it("permite compilar WASM sin relajar las restricciones de producción", () => {
    const csp = politicaDeContenido("inventado", false);
    expect(csp).toContain("'strict-dynamic' 'wasm-unsafe-eval'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toContain("connect-src 'self';");
  });
});
