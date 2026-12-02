import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { armarInforme } from "../lib/informe";
import { leerEntrada } from "../lib/leer";
import { leerAdjunto } from "../lib/leer/adjuntos";
import { detectarPalabras } from "../lib/textos/palabras";

const ahora = new Date("2026-12-02T15:00:00Z");

async function analizarMail(contenido: string) {
  const mensaje = await leerEntrada({
    archivo: strToU8(contenido),
    nombreArchivo: "inventado.eml",
  });
  return armarInforme(mensaje, {}, ahora, 0);
}

describe("pedidos de dinero y marcas", () => {
  it("ignora menciones de Mercado Pago y conserva la evidencia del pedido real", () => {
    expect(
      detectarPalabras("Aceptamos Mercado Pago y MERCADOPAGO").pago,
    ).toEqual([]);
    expect(
      detectarPalabras("Con Mercádo   Págo podés PAGARLA hoy").pago,
    ).toEqual(["PAGARLA"]);
    expect(detectarPalabras("Transferí o depositá").transferencia).toEqual([
      "Transferí",
      "depositá",
    ]);
  });

  it("reserva el pedido urgente para transferencias o cambios de cuenta de remitentes no verificados como oficiales", async () => {
    const cuerpo = "Subject: Urgente\n\nTransferí a la cuenta indicada.";
    const oficial = await analizarMail(
      "From: facturas@antel.com.uy\nAuthentication-Results: mx.recepcion.example; dmarc=pass\n" +
        cuerpo,
    );
    expect(oficial.senales.map(({ codigo }) => codigo)).toEqual([
      "contenido.pide_pago",
      "contenido.urgencia",
    ]);
    const noVerificado = await analizarMail(
      "From: facturas@antel.com.uy\n" + cuerpo,
    );
    expect(noVerificado.senales[0]).toMatchObject({
      codigo: "contenido.pedido_de_dinero_urgente",
      peso: "alta",
      evidencia: ["Transferí", "Urgente"],
    });
    const cambio = await analizarMail(
      "From: avisos@proveedor.example\nSubject: Urgente\n\nUsá la nueva cuenta bancaria.",
    );
    expect(cambio.senales[0]?.codigo).toBe(
      "contenido.pedido_de_dinero_urgente",
    );
  });

  it.each([
    ["Google", "https://forms.gle/ejemplo"],
    ["Microsoft", "https://estudio-ficticio.sharepoint.com/ejemplo"],
  ])(
    "para una plataforma de %s mantiene la señal de plataforma",
    async (marca, enlace) => {
      const mensaje = await leerEntrada({
        texto: marca + ": revisá " + enlace,
      });
      const informe = armarInforme(mensaje, {}, ahora, 0);
      expect(informe.senales.map(({ codigo }) => codigo)).toEqual([
        "enlace.plataforma_gratuita",
      ]);
    },
  );

  it("mantiene la señal si la plataforma pertenece a otra marca y la eleva con una transferencia", async () => {
    const mensaje = await leerEntrada({
      texto:
        "BROU: transferí según las instrucciones en https://forms.gle/ejemplo",
    });
    const informe = armarInforme(mensaje, {}, ahora, 0);
    expect(informe.senales.map(({ codigo, peso }) => [codigo, peso])).toEqual([
      ["enlace.marca_no_oficial", "alta"],
      ["enlace.plataforma_gratuita", "media"],
      ["contenido.pide_pago", "baja"],
    ]);
  });

  it("en consola muestra el sitio oficial tal cual y neutraliza el enlace del mensaje", () => {
    const salida = execFileSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "scripts/analizar.ts",
        "--texto",
        readFileSync("test-data/mensajes/sms-brou-bloqueo.txt", "utf8").trim(),
        "--sin-red",
        "--ahora",
        ahora.toISOString(),
      ],
      { encoding: "utf8" },
    );
    expect(salida).toContain("Su sitio oficial es brou.com.uy.");
    expect(salida).toContain("cuyo sitio oficial es brou.com.uy.");
    expect(salida).not.toContain("brou[.]com[.]uy");
    expect(salida).toContain("hxxps://seguridad-cuentas[.]example");
  });
});

describe("mensajes armados en memoria", () => {
  it("revisa el nombre del último miembro de un ZIP de más de 600 entradas", async () => {
    const archivos = Object.fromEntries(
      Array.from({ length: 600 }, (_, i) => [
        "archivo-" + i + ".txt",
        strToU8("Ejemplo"),
      ]),
    );
    archivos["ultimo.exe"] = strToU8("MZesto no es un programa");
    const base64 = Buffer.from(zipSync(archivos)).toString("base64");
    const informe = await analizarMail(
      [
        "From: avisos@archivos.example",
        "MIME-Version: 1.0",
        'Content-Type: multipart/mixed; boundary="prueba"',
        "",
        "--prueba",
        "Content-Type: text/plain",
        "",
        "Adjunto el archivo.",
        "--prueba",
        "Content-Type: application/zip",
        'Content-Disposition: attachment; filename="archivos.zip"',
        "Content-Transfer-Encoding: base64",
        "",
        ...(base64.match(/.{1,76}/gu) ?? []),
        "--prueba--",
        "",
      ].join("\r\n"),
    );
    expect(informe.mensaje.adjuntos[0]?.zip).toMatchObject({
      truncado: true,
      peligrosos: ["ultimo.exe"],
      error: null,
    });
    expect(informe.mensaje.adjuntos[0]?.zip?.archivos).toHaveLength(500);
    expect(informe.veredicto).toBe("peligroso");
    expect(informe.senales[0]).toMatchObject({
      codigo: "adjunto.comprimido_con_peligro",
      peso: "alta",
      evidencia: ["ultimo[.]exe"],
    });
  });

  it("marca lectura parcial si el encabezado pasa los 300 KB", async () => {
    const informe = await analizarMail(
      "From: avisos@relleno.example\r\nX-Relleno: " +
        "a".repeat(300 * 1024) +
        "\r\n\r\nRevisá https://brou-seguro.example",
    );
    expect(informe.veredicto).toBe("sospechoso");
    expect(informe.senales.map(({ codigo, peso }) => [codigo, peso])).toEqual([
      ["contenido.lectura_parcial", "media"],
    ]);
  });

  it("limita a 20 los nombres peligrosos que conserva del ZIP", async () => {
    const nombres = [
      "pagina.html",
      "plantilla.docm",
      ...Array.from({ length: 19 }, (_, i) => "programa-" + i + ".exe"),
    ];
    const adjunto = await leerAdjunto({
      filename: "archivos.zip",
      mimeType: "application/zip",
      disposition: "attachment",
      content: zipSync(
        Object.fromEntries(
          nombres.map((nombre) => [
            nombre,
            strToU8("MZesto no es un programa"),
          ]),
        ),
      ),
    });
    expect(adjunto.zip?.archivos).toEqual(nombres);
    expect(adjunto.zip?.peligrosos).toEqual(nombres.slice(0, 20));
  });

  it("marca lectura parcial si hay 40 niveles de multipart", async () => {
    let mime = "Content-Type: text/plain\r\n\r\nUn aviso.";
    for (let nivel = 0; nivel < 40; nivel++) {
      const limite = "nivel-" + nivel;
      mime =
        'Content-Type: multipart/mixed; boundary="' +
        limite +
        '"\r\n\r\n--' +
        limite +
        "\r\n" +
        mime +
        "\r\n--" +
        limite +
        "--";
    }
    const informe = await analizarMail(
      "From: avisos@relleno.example\r\nMIME-Version: 1.0\r\n" + mime,
    );
    expect(informe.senales).toContainEqual(
      expect.objectContaining({
        codigo: "contenido.lectura_parcial",
        peso: "media",
      }),
    );
  });

  it("marca el remitente como faltante en un mail sin From", async () => {
    const informe = await analizarMail(
      "To: alguien@empresa.example\r\nSubject: Un aviso\r\n\r\nHola.",
    );
    expect(informe.tipo).toBe("mail_completo");
    expect(informe.faltan).toEqual(["remitente", "autenticacion"]);
  });
});

it("declara rangos desde las versiones efectivas del lockfile y fija PostalMime", () => {
  type Rangos = Record<
    "dependencies" | "devDependencies",
    Record<string, string>
  >;
  const manifest = JSON.parse(readFileSync("package.json", "utf8")) as Rangos;
  const lock = JSON.parse(readFileSync("package-lock.json", "utf8")) as {
    packages: Record<string, { version: string } & Rangos>;
  };
  for (const grupo of ["dependencies", "devDependencies"] as const) {
    expect(lock.packages[""][grupo]).toEqual(manifest[grupo]);
    for (const [nombre, rango] of Object.entries(manifest[grupo])) {
      const { version } = lock.packages["node_modules/" + nombre];
      expect(rango).toBe(nombre === "postal-mime" ? version : "^" + version);
    }
  }
});
