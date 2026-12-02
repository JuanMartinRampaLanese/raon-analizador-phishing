import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Metadata } from "next";
import { armarInforme } from "../../lib/informe";
import { leerEntrada } from "../../lib/leer";
import { Cabecera } from "../componentes/cabecera";
import { Resultado } from "../componentes/resultado";

export const metadata: Metadata = { title: "Ejemplo de análisis" };
const ahora = new Date("2026-12-02T15:00:00Z");

export default async function Ejemplo() {
  const archivo = await readFile(
    path.join(process.cwd(), "test-data", "mensajes", "brou-puntos.eml"),
  );
  const mensaje = await leerEntrada({
    archivo,
    nombreArchivo: "brou-puntos.eml",
  });
  const informe = armarInforme(mensaje, {}, ahora, 0);
  return (
    <>
      <Cabecera ejemplo />
      <main id="principal" className="ancho pagina-informe">
        <Resultado informe={informe} mensaje={mensaje} ejemplo />
      </main>
    </>
  );
}
