import { readFileSync } from "node:fs";
import { zipSync } from "fflate";
import { Parser } from "htmlparser2";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Resultado } from "../app/componentes/resultado";
import { armarInforme } from "../lib/informe";
import { leerEntrada } from "../lib/leer";
import { leerAdjunto } from "../lib/leer/adjuntos";

const ahora = new Date("2026-12-02T15:00:00Z");
const cabecera =
  "From: auditoria@origen.example\r\nSubject: Mensaje inventado\r\n";
const texto = (valor: string) => new TextEncoder().encode(valor);
const leer = (eml: string) =>
  leerEntrada({ archivo: texto(eml), nombreArchivo: "auditoria.eml" });
const codificar = (valor: string) =>
  "=?UTF-8?B?" + Buffer.from(valor).toString("base64") + "?=";

async function pagina(eml: string) {
  const mensaje = await leer(eml);
  const informe = armarInforme(mensaje, {}, ahora, 0);
  const html = renderToStaticMarkup(
    <Resultado informe={informe} mensaje={mensaje} />,
  );
  const etiquetas: string[] = [];
  const visibles: string[] = [];
  new Parser({
    onopentag(nombre, attrs) {
      etiquetas.push(nombre);
      for (const [atributo, valor] of Object.entries(attrs)) {
        expect(atributo).not.toMatch(/^on|^srcdoc$/u);
        if (["href", "src", "action", "srcset"].includes(atributo)) {
          expect(valor).not.toMatch(
            /javascript:|origen\.example|imagen\.example/iu,
          );
        }
      }
    },
    ontext(fragmento) {
      visibles.push(fragmento);
    },
  }).end(html);
  expect(etiquetas).not.toEqual(expect.arrayContaining(["script"]));
  expect(etiquetas).not.toContain("img");
  expect(etiquetas).not.toContain("iframe");
  return { mensaje, informe, visible: visibles.join("") };
}

describe("la página trata el correo como texto", () => {
  const marca =
    '<img src="https://imagen.example/test" onerror="">\u061c\u200e\u202e';

  it("neutraliza HTML y controles en el nombre visible", async () => {
    const { visible } = await pagina(
      `From: ${codificar(marca)} <auditoria@origen.example>\r\nSubject: Prueba\r\n\r\nCuerpo.`,
    );
    expect(visible).toContain(
      '<img src="hxxps://imagen[.]example/test" onerror="">\\u061c\\u200e\\u202e',
    );
  });

  it("neutraliza etiquetas script y controles del asunto", async () => {
    const { visible } = await pagina(
      `From: auditoria@origen.example\r\nSubject: ${codificar("<script>/* asunto */</script>\u200f")}\r\n\r\nCuerpo.`,
    );
    expect(visible).toContain("<script>/* asunto */</script>\\u200f");
  });

  it("muestra un nombre de adjunto con etiquetas y controles como texto", async () => {
    const nombre = "<script>onload=</script>\u202e.txt";
    const { visible } = await pagina(
      `${cabecera}MIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=auditoria\r\n\r\n--auditoria\r\nContent-Type: text/plain\r\n\r\nCuerpo\r\n--auditoria\r\nContent-Type: text/plain\r\nContent-Disposition: attachment; filename*=utf-8''${encodeURIComponent(nombre)}\r\n\r\nadjunto inventado\r\n--auditoria--\r\n`,
    );
    expect(visible).toContain("<script>onload=</script>\\u202e[.]txt");
  });

  it("conserva etiquetas del cuerpo plano como texto y mantiene saltos de línea", async () => {
    const { visible } = await pagina(
      `${cabecera}Content-Type: text/plain; charset=utf-8\r\n\r\n${marca}\r\nRenglón inventado`,
    );
    expect(visible).toContain('onerror="">\\u061c\\u200e\\u202e');
    expect(visible).toMatch(/\\u202e\r?\nRenglón inventado/u);
  });

  it("ignora scripts, eventos e imágenes remotas del HTML del correo", async () => {
    const { visible, mensaje } = await pagina(
      `${cabecera}Content-Type: text/html; charset=utf-8\r\n\r\n<script>/* texto-ignorado */</script><p onclick="">Cuerpo visible</p><img src="https://imagen.example/test" onerror=""><iframe src="https://imagen.example/marco"></iframe>`,
    );
    expect(visible).toContain("Cuerpo visible");
    expect(visible).not.toContain("texto-ignorado");
    expect(mensaje.enlaces).toEqual([]);
    expect(mensaje.adjuntos).toEqual([]);
  });

  it("lista javascript y los controles de un enlace como evidencia neutralizada", async () => {
    const { visible, informe } = await pagina(
      `${cabecera}Content-Type: text/html; charset=utf-8\r\n\r\n<a href="javascript:/* inspeccion */\u202e" onclick="">Texto del enlace</a>`,
    );
    expect(informe.senales.map(({ codigo }) => codigo)).toContain(
      "enlace.esquema_peligroso",
    );
    expect(visible).toContain("javascript[:]/* inspeccion */\\u202e");
  });
});

describe("límites de lectura con datos inventados", () => {
  it("acota un encabezado de 400 KiB", async () => {
    const leido = await leer(
      `${cabecera}X-Auditoria: ${"a".repeat(400 * 1024)}\r\n\r\nCuerpo\r\n`,
    );
    expect(leido.avisos).toContain("lectura_parcial");
  });

  it("acota el anidamiento MIME profundo", async () => {
    const n = 110;
    const partes = Array.from(
      { length: n },
      (_, i) =>
        `Content-Type: multipart/mixed; boundary=nivel${i}\r\n\r\n--nivel${i}\r\n`,
    );
    const cierre = Array.from(
      { length: n },
      (_, i) => `\r\n--nivel${n - i - 1}--`,
    ).join("");
    expect(
      (
        await leer(
          cabecera +
            partes.join("") +
            "Content-Type: text/plain\r\n\r\nCuerpo" +
            cierre,
        )
      ).avisos,
    ).toContain("lectura_parcial");
  });

  it("acota miles de partes MIME y entrega un informe", async () => {
    const leido = await leer(
      cabecera +
        "Content-Type: multipart/mixed; boundary=partes\r\n\r\n" +
        "--partes\r\nContent-Type: text/plain\r\n\r\nCuerpo\r\n".repeat(3500) +
        "--partes--\r\n",
    );
    expect(armarInforme(leido, {}, ahora, 0).senales).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ codigo: "contenido.lectura_parcial" }),
      ]),
    );
  });

  it("limita miles de enlaces distintos a 100", async () => {
    const enlaces = Array.from(
      { length: 3500 },
      (_, i) => `<a href="https://origen.example/${i}">Texto</a>`,
    );
    const leido = await leer(
      cabecera + "Content-Type: text/html\r\n\r\n" + enlaces.join(""),
    );
    expect(leido.enlaces).toHaveLength(100);
    expect(leido.avisos).toContain("enlaces_truncados");
  });

  const inspeccionarZip = (content: Uint8Array) =>
    leerAdjunto({
      filename: "inventado.zip",
      mimeType: "application/zip",
      disposition: "attachment",
      content,
    });

  it("acota la vista de texto sin recortar el cuerpo que evalúa el motor", async () => {
    const cuerpo = "a ".repeat(80_000) + "final-del-cuerpo";
    const { mensaje, visible } = await pagina(cabecera + "\r\n" + cuerpo);
    expect(mensaje.texto).toContain("final-del-cuerpo");
    expect(visible).not.toContain("final-del-cuerpo");
    expect(visible).toContain("El mensaje es largo. Acá ves solo el comienzo.");
  });

  it("limita lo mostrado de un ZIP con miles de nombres y revisa el último", async () => {
    const nombres = Object.fromEntries(
      Array.from({ length: 3500 }, (_, i) => [`archivo-${i}.txt`, texto("")]),
    );
    nombres["ultimo.js"] = texto("solo bytes de prueba");
    const { zip } = await inspeccionarZip(zipSync(nombres, { level: 0 }));
    expect(zip?.archivos).toHaveLength(500);
    expect(zip).toMatchObject({
      peligrosos: ["ultimo.js"],
      truncado: true,
      error: null,
    });
  });

  it.each(["cantidad", "longitud", "nombre local"])(
    "rechaza un directorio ZIP inconsistente en %s",
    async (campo) => {
      const bytes = zipSync({
        "uno.txt": texto("uno"),
        "dos.txt": texto("dos"),
      });
      const vista = new DataView(
        bytes.buffer,
        bytes.byteOffset,
        bytes.byteLength,
      );
      const fin = bytes.length - 22;
      if (campo === "cantidad") {
        vista.setUint16(fin + 8, 1, true);
        vista.setUint16(fin + 10, 1, true);
      } else if (campo === "longitud") {
        vista.setUint32(fin + 12, 1, true);
      } else {
        bytes[30] = "x".charCodeAt(0);
      }
      expect((await inspeccionarZip(bytes)).zip).toMatchObject({
        archivos: [],
        error: "No pudimos leer el directorio del ZIP.",
      });
    },
  );

  it("lee el directorio validado aunque su comentario contenga una firma ZIP", async () => {
    const base = zipSync({ "adjunto.txt": texto("inventado") });
    const bytes = new Uint8Array(base.length + 22);
    bytes.set(base);
    new DataView(bytes.buffer).setUint16(base.length - 2, 22, true);
    bytes.set([80, 75, 5, 6], base.length);
    bytes[bytes.length - 2] = 1;
    expect((await inspeccionarZip(bytes)).zip).toMatchObject({
      archivos: ["adjunto.txt"],
      error: null,
    });
  });
});

it.each([
  ["almacenamiento local", /\blocalStorage\b/u],
  ["almacenamiento de sesión", /\bsessionStorage\b/u],
  ["IndexedDB", /\bindexedDB\b/u],
  ["cookies", /\bdocument\s*\.\s*cookie\b|\bcookieStore\b/u],
  [
    "URL",
    /\b(?:pushState|replaceState|URLSearchParams)\b|\blocation\s*\.\s*(?:href|hash|search)\s*=/u,
  ],
])(
  "el flujo del navegador no escribe datos del mensaje en %s",
  (_nombre, patron) => {
    for (const ruta of [
      "app/componentes/analizador.tsx",
      "app/componentes/resultado.tsx",
      "lib/navegador/index.ts",
      "lib/navegador/analizador.worker.ts",
      "lib/navegador/qr.ts",
      "lib/navegador/decodificar-qr.worker.ts",
    ]) {
      expect(readFileSync(ruta, "utf8"), ruta).not.toMatch(patron);
    }
  },
);
