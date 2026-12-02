import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { armarInforme } from "../lib/informe";
import { leerEntrada } from "../lib/leer";
import type { DatosDominio, Informe } from "../lib/modelo";

const ahora = new Date("2026-12-02T15:00:00Z");
const mensajes = readdirSync("test-data/mensajes").sort();
const esperados = readdirSync("test-data/esperado").sort();
type Esperado = {
  veredicto: Informe["veredicto"];
  marca: string | null;
  senales: { codigo: string; peso: string }[];
  faltan: string[];
  remitenteVerificado?: boolean;
  datos?: Record<string, string | number>;
};

describe("casos inventados de la SPEC", () => {
  it("incluye los 34 casos y un esperado por mensaje en el motor sin lector QR", () => {
    expect(mensajes).toHaveLength(34);
    expect(
      mensajes.map((n) => n.replace(/\.(eml|msg|txt)$/u, ".json")).sort(),
    ).toEqual(esperados);
  });

  it.each(mensajes)("%s", async (nombre) => {
    const ruta = "test-data/mensajes/" + nombre;
    const mensaje = await leerEntrada(
      !nombre.endsWith(".txt")
        ? { archivo: readFileSync(ruta), nombreArchivo: nombre }
        : { texto: readFileSync(ruta, "utf8") },
    );
    const base = nombre.replace(/\.(eml|msg|txt)$/u, "");
    const rutaRed = "test-data/red/" + base + ".json";
    const dominios = existsSync(rutaRed)
      ? (JSON.parse(readFileSync(rutaRed, "utf8")) as Record<
          string,
          DatosDominio
        >)
      : {};
    const esperado = JSON.parse(
      readFileSync("test-data/esperado/" + base + ".json", "utf8"),
    ) as Esperado;
    const informe = armarInforme(mensaje, dominios, ahora, 0);
    expect(informe.veredicto).toBe(esperado.veredicto);
    expect(informe.marcaReclamada?.id ?? null).toBe(esperado.marca);
    expect(
      informe.senales.map(({ codigo, peso }) => ({ codigo, peso })),
    ).toEqual(esperado.senales);
    expect(informe.faltan).toEqual(esperado.faltan);
    if (esperado.remitenteVerificado !== undefined)
      expect(informe.remitenteVerificado).toBe(esperado.remitenteVerificado);
    if (esperado.datos)
      expect(informe.senales[0]?.datos).toMatchObject(esperado.datos);
  });
});
