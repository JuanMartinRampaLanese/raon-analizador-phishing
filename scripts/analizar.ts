import { open, readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { z } from "zod";
import { crearConsultas } from "../lib/consultas";
import { armarInforme, dominiosAConsultar } from "../lib/informe";
import { ErrorEntrada, leerEntrada } from "../lib/leer";
import type { DatosDominio } from "../lib/modelo";
import { textosFaltan, veredictos } from "../lib/textos";
import { neutralizar } from "../lib/textos/neutralizar";

const ayuda =
  "Uso: npm run analizar -- mail.eml [--sin-red | --red datos.json] [--ahora fecha-ISO] [--json]\n" +
  '     npm run analizar -- --texto "Mensaje" [--remitente nombre-o-mail] [--sin-red | --red datos.json] [--ahora fecha-ISO] [--json]';
const fallo = z.object({
  ok: z.literal(false),
  motivo: z.enum(["timeout", "error"]),
});
const dominiosSimulados = z.record(
  z.string(),
  z.object({
    existe: z.union([
      z.object({ ok: z.literal(true), valor: z.boolean() }),
      fallo,
    ]),
    registrado: z
      .union([
        z.object({
          ok: z.literal(true),
          valor: z.iso.datetime({ offset: true }).nullable(),
        }),
        fallo,
      ])
      .nullable(),
  }),
);

async function leerArchivo(ruta: string): Promise<Uint8Array> {
  const archivo = await open(ruta);
  try {
    const { size, mode } = await archivo.stat();
    if ((mode & 0o170000) !== 0o100000)
      throw new ErrorEntrada("archivo_invalido");
    if (size > 25 * 1024 * 1024) throw new ErrorEntrada("muy_grande");
    const datos = new Uint8Array(size + 1);
    let total = 0;
    while (total < datos.length) {
      const { bytesRead } = await archivo.read(
        datos,
        total,
        datos.length - total,
        total,
      );
      if (bytesRead === 0) break;
      total += bytesRead;
    }
    if (total > size)
      throw new Error(
        "El archivo cambió mientras lo leíamos. Volvé a intentar.",
      );
    return datos.subarray(0, total);
  } finally {
    await archivo.close();
  }
}

async function main(): Promise<void> {
  let argumentos;
  try {
    argumentos = parseArgs({
      allowPositionals: true,
      options: {
        texto: { type: "string" },
        remitente: { type: "string" },
        json: { type: "boolean" },
        "sin-red": { type: "boolean" },
        red: { type: "string" },
        ahora: { type: "string" },
        ayuda: { type: "boolean", short: "h" },
      },
    });
  } catch {
    throw new Error(ayuda);
  }
  const { values, positionals } = argumentos;
  if (values.ayuda) {
    process.stdout.write(ayuda + "\n");
    return;
  }
  if (
    positionals.length + Number(values.texto !== undefined) !== 1 ||
    (values["sin-red"] && values.red !== undefined)
  )
    throw new Error(ayuda);
  const inicio = performance.now();
  let ahora = new Date();
  if (values.ahora !== undefined) {
    if (!z.iso.datetime({ offset: true }).safeParse(values.ahora).success)
      throw new Error("Indicá una fecha ISO con zona para --ahora.");
    ahora = new Date(values.ahora);
  }
  const ruta = positionals[0];
  let archivo;
  if (ruta) {
    if (!/\.eml$/iu.test(ruta)) throw new ErrorEntrada("archivo_invalido");
    try {
      archivo = await leerArchivo(ruta);
    } catch (error) {
      if (error instanceof ErrorEntrada) throw error;
      throw new Error(
        "No pudimos leer el archivo. Revisá la ruta y volvé a intentar.",
      );
    }
  }
  const mensaje = await leerEntrada({
    texto: values.texto,
    remitenteManual: values.remitente,
    archivo,
    nombreArchivo: ruta,
  });
  const elegibles = dominiosAConsultar(mensaje);
  let dominios: Record<string, DatosDominio> = {};
  if (values.red !== undefined) {
    try {
      const datos = dominiosSimulados.parse(
        JSON.parse(await readFile(values.red, "utf8")),
      );
      dominios = Object.fromEntries(
        elegibles
          .filter((d) => Object.hasOwn(datos, d))
          .map((d) => [d, datos[d]]),
      );
    } catch {
      throw new Error(
        "No pudimos leer los datos de dominios de --red. Revisá el archivo y su formato.",
      );
    }
  } else if (!values["sin-red"]) {
    const consultar = crearConsultas();
    dominios = Object.fromEntries(
      await Promise.all(elegibles.map(async (d) => [d, await consultar(d)])),
    );
  }
  const informe = armarInforme(
    mensaje,
    dominios,
    ahora,
    Math.round(performance.now() - inicio),
  );
  if (values.json) {
    process.stdout.write(JSON.stringify(informe, null, 2) + "\n");
    return;
  }
  const veredicto = veredictos[informe.veredicto];
  const titulo = veredicto.icono + " " + veredicto.titulo;
  const color = { peligroso: 31, sospechoso: 33, sin_senales: 36 }[
    informe.veredicto
  ];
  const lineas = [
    process.stdout.isTTY && process.env.NO_COLOR === undefined
      ? "\x1b[" + color + "m" + titulo + "\x1b[0m"
      : titulo,
    informe.resumen,
    veredicto.queHacer,
  ];
  if (informe.marcaReclamada) {
    lineas.push(
      "Dice ser de " +
        informe.marcaReclamada.nombre +
        ". Su sitio oficial es " +
        neutralizar(informe.marcaReclamada.sitioOficial) +
        ".",
    );
  }
  for (const s of informe.senales) {
    lineas.push("", "[" + s.peso + "] " + s.titulo, "  " + s.explicacion);
    for (const evidencia of s.evidencia) lineas.push("  • " + evidencia);
    if (s.queHacer) lineas.push("  " + s.queHacer);
  }
  if (informe.faltan.length) {
    lineas.push("", "No pudimos revisar");
    for (const falta of informe.faltan)
      lineas.push("  • " + textosFaltan[falta]);
  }
  if (informe.notas.length) lineas.push("", ...informe.notas);
  if (mensaje.avisos.includes("lectura_parcial"))
    lineas.push("El mensaje se pudo leer solo en parte.");
  process.stdout.write(lineas.join("\n") + "\n");
}

main().catch((error: unknown) => {
  process.stderr.write(
    (error instanceof Error
      ? error.message
      : "No pudimos analizar el mensaje.") + "\n",
  );
  process.exitCode = 1;
});
