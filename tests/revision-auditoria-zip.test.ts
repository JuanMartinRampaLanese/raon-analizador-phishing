import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { armarInforme } from "../lib/informe";
import { leerEntrada } from "../lib/leer";
import { leerAdjunto } from "../lib/leer/adjuntos";

const ahora = new Date("2026-12-02T15:00:00Z");
const benigno = () => zipSync({ "notas.txt": strToU8("Datos inventados") });
const conEjecutable = () =>
  zipSync({ "factura.exe": strToU8("MZesto no es un programa") });

function concatenar(...partes: Uint8Array[]) {
  const resultado = new Uint8Array(
    partes.reduce((total, parte) => total + parte.length, 0),
  );
  let inicio = 0;
  for (const parte of partes) {
    resultado.set(parte, inicio);
    inicio += parte.length;
  }
  return resultado;
}

function zipConDescriptor() {
  const zip = benigno();
  const vista = new DataView(zip.buffer);
  const fin = zip.length - 22;
  const central = vista.getUint32(fin + 16, true);
  const descriptor = new Uint8Array(16);
  new DataView(descriptor.buffer).setUint32(0, 0x08074b50, true);
  descriptor.set(zip.subarray(central + 16, central + 28), 4);
  vista.setUint16(6, vista.getUint16(6, true) | 8, true);
  zip.fill(0, 14, 26);
  vista.setUint16(central + 8, vista.getUint16(central + 8, true) | 8, true);
  vista.setUint32(fin + 16, central + descriptor.length, true);
  return concatenar(
    zip.subarray(0, central),
    descriptor,
    zip.subarray(central),
  );
}

function zip64() {
  const zip = benigno();
  const original = new DataView(zip.buffer);
  const fin = zip.length - 22;
  const registros = new Uint8Array(76);
  const vista = new DataView(registros.buffer);
  vista.setUint32(0, 0x06064b50, true);
  vista.setBigUint64(4, 44n, true);
  vista.setUint16(12, 45, true);
  vista.setUint16(14, 45, true);
  vista.setBigUint64(24, 1n, true);
  vista.setBigUint64(32, 1n, true);
  vista.setBigUint64(40, BigInt(original.getUint32(fin + 12, true)), true);
  vista.setBigUint64(48, BigInt(original.getUint32(fin + 16, true)), true);
  vista.setUint32(56, 0x07064b50, true);
  vista.setBigUint64(64, BigInt(fin), true);
  vista.setUint32(72, 1, true);
  original.setUint16(fin + 8, 0xffff, true);
  original.setUint16(fin + 10, 0xffff, true);
  original.setUint32(fin + 12, 0xffffffff, true);
  original.setUint32(fin + 16, 0xffffffff, true);
  return concatenar(zip.subarray(0, fin), registros, zip.subarray(fin));
}

async function analizarAdjunto(content: Uint8Array, filename = "factura.zip") {
  const mensaje = await leerEntrada({ texto: "Va el archivo inventado." });
  const adjunto = await leerAdjunto({
    content,
    filename,
    mimeType: "application/zip",
    disposition: "attachment",
  });
  mensaje.adjuntos.push(adjunto);
  return { zip: adjunto.zip, informe: armarInforme(mensaje, {}, ahora, 0) };
}

describe("revisión de seguridad de adjuntos ZIP", () => {
  it.each([
    ["concatenado", () => concatenar(benigno(), conEjecutable())],
    [
      "con relleno inicial",
      () => concatenar(new Uint8Array(1000).fill(0x2e), conEjecutable()),
    ],
  ])(
    "detecta el nombre peligroso del ZIP %s sin directorio legible",
    async (_caso, crear) => {
      const { zip, informe } = await analizarAdjunto(crear());
      expect(zip?.error).toBeTruthy();
      expect(zip?.peligrosos).toEqual(["factura.exe"]);
      expect(informe.veredicto).toBe("peligroso");
      expect(
        informe.senales.map(({ codigo, peso, evidencia }) => ({
          codigo,
          peso,
          evidencia,
        })),
      ).toEqual([
        {
          codigo: "adjunto.comprimido_con_peligro",
          peso: "alta",
          evidencia: ["factura[.]exe"],
        },
      ]);
    },
  );

  it.each([
    ["normal", benigno],
    ["con descriptor de datos", zipConDescriptor],
    ["ZIP64", zip64],
  ])("lee el ZIP %s sin marcarlo como irregular", async (_caso, crear) => {
    const { zip, informe } = await analizarAdjunto(crear());
    expect(zip).toMatchObject({
      archivos: ["notas.txt"],
      peligrosos: [],
      error: null,
    });
    expect(informe.senales).toMatchObject([
      { codigo: "adjunto.comprimido", peso: "baja" },
    ]);
  });

  it("marca como sospechoso un ZIP roto por extensión", async () => {
    const { zip, informe } = await analizarAdjunto(
      strToU8("ZIP inventado"),
      "roto.zip",
    );
    expect(zip?.error).toBeTruthy();
    expect(informe.veredicto).toBe("sospechoso");
    expect(informe.senales).toMatchObject([
      {
        codigo: "adjunto.comprimido_irregular",
        peso: "media",
        queHacer: "No lo abras. Pedí que te lo manden de otra forma.",
      },
    ]);
  });

  it("detecta un ZIP irregular por su firma y conserva la excepción para Office", async () => {
    const bytes = benigno().subarray(0, 60);
    const otro = await analizarAdjunto(bytes, "archivo.bin");
    const office = await analizarAdjunto(bytes, "archivo.docx");
    expect(otro.informe.senales).toMatchObject([
      { codigo: "adjunto.comprimido_irregular" },
    ]);
    expect(office.zip?.error).toBeTruthy();
    expect(office.informe.senales).toEqual([]);
  });

  it("no inspecciona un ZIP guardado como contenido de otro ZIP legible", async () => {
    const { zip, informe } = await analizarAdjunto(
      zipSync({ "interior.zip": conEjecutable() }, { level: 0 }),
    );
    expect(zip).toMatchObject({
      archivos: ["interior.zip"],
      peligrosos: [],
      error: null,
    });
    expect(informe.senales).toMatchObject([{ codigo: "adjunto.comprimido" }]);
  });

  it("deduplica un nombre hallado en el directorio central y su encabezado local", async () => {
    const { zip } = await analizarAdjunto(conEjecutable());
    expect(zip?.peligrosos).toEqual(["factura.exe"]);
  });

  it("acota el largo del nombre en un encabezado local recuperado", async () => {
    const bytes = zipSync({
      ["a".repeat(1021) + ".exe"]: strToU8("MZtexto inventado"),
    });
    const { zip, informe } = await analizarAdjunto(
      concatenar(new Uint8Array(1000), bytes),
    );
    expect(zip).toMatchObject({ peligrosos: [], truncado: true });
    expect(informe.senales).toMatchObject([
      { codigo: "adjunto.comprimido_irregular" },
    ]);
  });

  it("acota la recuperación a 5000 encabezados locales", async () => {
    const locales = zipSync(
      Object.fromEntries(
        Array.from({ length: 5000 }, (_, i) => [
          `nota-${i}.txt`,
          strToU8("inventado"),
        ]),
      ),
      { level: 0 },
    );
    const { zip, informe } = await analizarAdjunto(
      concatenar(locales, conEjecutable()),
    );
    expect(zip).toMatchObject({ peligrosos: [], truncado: true });
    expect(informe.senales).toMatchObject([
      { codigo: "adjunto.comprimido_irregular" },
    ]);
  });
});
