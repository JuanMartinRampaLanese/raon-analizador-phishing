import { mkdir, readFile, writeFile } from "node:fs/promises";
import { format } from "prettier";
import { textosSenales, type CodigoSenal } from "../lib/textos";
import { reglas } from "../lib/textos/reglas";

const carpeta = new URL("../docs/", import.meta.url);
const destino = new URL("REGLAS.md", carpeta);
const escapar = (celda: string) => celda.replaceAll("|", "\\|");
const filas = (Object.keys(textosSenales) as CodigoSenal[]).map((codigo) => {
  const { peso, regla } = reglas[codigo];
  const [, explicacion] = textosSenales[codigo];
  return `| ${["`" + codigo + "`", peso, regla, explicacion].map(escapar).join(" | ")} |`;
});
const esperado = await format(
  [
    "# Catálogo de señales",
    "",
    "Generado desde `lib/textos`. Para actualizarlo, corré `npm run docs:reglas`.",
    "Las variables entre llaves se completan con la evidencia de cada mensaje.",
    "",
    "| Código | Peso | Regla | Por qué |",
    "| --- | --- | --- | --- |",
    ...filas,
  ].join("\n"),
  { parser: "markdown" },
);

if (process.argv.includes("--check")) {
  const actual = await readFile(destino, "utf8");
  if (actual.replaceAll("\r\n", "\n") !== esperado) {
    console.error(
      "El catálogo quedó desactualizado. Corré npm run docs:reglas.",
    );
    process.exitCode = 1;
  }
} else {
  await mkdir(carpeta, { recursive: true });
  await writeFile(destino, esperado);
}
