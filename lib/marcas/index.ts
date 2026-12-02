import punycode from "punycode/punycode.js";
import { getDomainWithoutSuffix } from "tldts";
import { dominioRegistrable, hostAscii } from "../dominios";
import { enlacesDeTexto } from "../leer/enlaces";
import type { MensajeLeido } from "../modelo";
import { sinTildes } from "../textos/palabras";
import { marcas, type Marca } from "./datos";

const siglas = new Set(
  "BROU OCA UTE OSE BSE BHU BPS DGI SUCIVE HSBC BBVA DHL".split(" "),
);
const estado = marcas.find(({ id }) => id === "estado");
const oficiales = marcas.flatMap((marca) =>
  marca.oficiales
    .filter((d) => !d.startsWith("*"))
    .map((d) => [d, marca] as const),
);

export function esOficial(
  dominio: string | null | undefined,
  marca: Marca,
): boolean {
  return Boolean(
    dominio &&
    (dominio === marca.sitioOficial ||
      marca.oficiales.includes(dominio) ||
      (dominio.endsWith(".gub.uy") && marca.oficiales.includes("*.gub.uy"))),
  );
}

export function marcaOficial(
  dominio: string | null | undefined,
): Marca | undefined {
  if (!dominio) return undefined;
  return (
    marcas.find((marca) => marca.sitioOficial === dominio) ??
    oficiales.find(([oficial]) => oficial === dominio)?.[1] ??
    (dominio.endsWith(".gub.uy") ? estado : undefined)
  );
}

const patronDirecciones =
  /[\p{L}\p{N}.!#$%&'*+/=?^_{}~-]+@[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)+/gu;

export function direccionesEn(texto: string): string[] {
  return Array.from(texto.matchAll(patronDirecciones), (m) => m[0]);
}

export function dominioDeDireccion(direccion: string): string | null {
  return hostAscii(direccion.slice(direccion.lastIndexOf("@") + 1));
}

const nombres = marcas.flatMap((marca) =>
  marca.palabras.map((palabra) => {
    const literal = sinTildes(palabra).replace(/[.*+?^$(){}|[\]\\]/gu, "\\$&");
    return {
      marca,
      patron: new RegExp(
        "(?<![\\p{L}\\p{N}])" + literal + "(?![\\p{L}\\p{N}])",
        siglas.has(palabra) ? "u" : "iu",
      ),
    };
  }),
);

function marcaEnTexto(texto: string): Marca | undefined {
  const normal = sinTildes(texto);
  let primerIndice = Infinity;
  let primera: Marca | undefined;
  for (const { marca, patron } of nombres) {
    const indice = normal.search(patron);
    if (indice >= 0 && indice < primerIndice) {
      primerIndice = indice;
      primera = marca;
    }
  }
  return primera;
}

function sinDirecciones(texto: string, limite = texto.length): string {
  // Completamos la última palabra para reconocer una dirección cortada por el límite.
  const resto = /^[^\s<>"'«»]*/u.exec(texto.slice(limite))?.[0] ?? "";
  const tramo = texto
    .slice(0, limite + resto.length)
    .replace(
      /(?:[a-z][a-z\d+.-]*:)?\/\/[^\s<>"'«»]+|(?:mailto|tel|sms|cid):[^\s<>"'«»]+/giu,
      (url) => " ".repeat(url.length),
    )
    .replace(patronDirecciones, (direccion) => " ".repeat(direccion.length));
  let inicio = 0;
  const partes: string[] = [];
  for (const { indice, fragmento } of enlacesDeTexto(tramo)) {
    partes.push(tramo.slice(inicio, indice), " ".repeat(fragmento.length));
    inicio = indice + fragmento.length;
  }
  return (partes.join("") + tramo.slice(inicio)).slice(0, limite);
}

export function detectarMarca(m: MensajeLeido): {
  marca: Marca;
  origen: "oficial" | "direccion_visible" | "nombre" | "asunto" | "texto";
} | null {
  const remitente = m.remitente;
  const oficial = remitente?.casillaGratuita
    ? undefined
    : marcaOficial(remitente?.organizacional);
  if (oficial) return { marca: oficial, origen: "oficial" };
  for (const direccion of direccionesEn(remitente?.nombre ?? "")) {
    const host = dominioDeDireccion(direccion);
    const marca = marcaOficial(host && dominioRegistrable(host));
    if (marca) return { marca, origen: "direccion_visible" };
  }
  const nombre = marcaEnTexto(remitente?.nombre ?? "");
  if (nombre) return { marca: nombre, origen: "nombre" };
  const asunto = marcaEnTexto(m.asunto ?? "");
  if (asunto) return { marca: asunto, origen: "asunto" };
  const texto =
    m.tipo === "texto"
      ? marcaEnTexto(
          sinDirecciones(m.remitenteManual ?? "") +
            " " +
            sinDirecciones(m.texto, 160),
        )
      : undefined;
  return texto ? { marca: texto, origen: "texto" } : null;
}

const similares = new Map(
  Object.entries({
    а: "a",
    е: "e",
    о: "o",
    р: "p",
    с: "c",
    у: "y",
    х: "x",
    і: "i",
    ј: "j",
    ѕ: "s",
    ԁ: "d",
    ο: "o",
    α: "a",
    ν: "v",
    ρ: "p",
    ι: "i",
    κ: "k",
  }),
);

export function esqueleto(texto: string): string {
  return Array.from(
    texto.toLowerCase(),
    (letra) => similares.get(letra) ?? letra,
  )
    .join("")
    .replaceAll("rn", "m")
    .replaceAll("vv", "w")
    .replaceAll("0", "o")
    .replace(/[1i]/gu, "l")
    .replaceAll("5", "s");
}

const etiquetas = marcas.flatMap((marca) =>
  marca.etiquetas.map((etiqueta) => ({
    marca,
    etiqueta,
    normal: esqueleto(etiqueta),
  })),
);
const relleno = new Set(
  "seguro segura seguridad login online web app cliente clientes soporte casilla verificacion acceso uy beneficios puntos pagos cuenta banca"
    .split(" ")
    .map(esqueleto),
);

function distancia(a: string, b: string): number {
  const tope = a.length + b.length;
  const matriz = Array.from({ length: a.length + 2 }, () =>
    Array<number>(b.length + 2).fill(tope),
  );
  for (let i = 0; i <= a.length; i++) matriz[i + 1][1] = i;
  for (let j = 0; j <= b.length; j++) matriz[1][j + 1] = j;
  const ultimaFila = new Map<string, number>();
  for (let i = 1; i <= a.length; i++) {
    let ultimaColumna = 0;
    for (let j = 1; j <= b.length; j++) {
      const fila = ultimaFila.get(b[j - 1]) ?? 0;
      const columna = ultimaColumna;
      const distinto = a[i - 1] !== b[j - 1];
      if (!distinto) ultimaColumna = j;
      matriz[i + 1][j + 1] = Math.min(
        matriz[i][j] + Number(distinto),
        matriz[i + 1][j] + 1,
        matriz[i][j + 1] + 1,
        matriz[fila][columna] + (i - fila - 1) + 1 + (j - columna - 1),
      );
    }
    ultimaFila.set(a[i - 1], i);
  }
  return matriz[a.length + 1][b.length + 1];
}

type Parecido = {
  marca: Marca | null;
  tipo:
    | "contiene_dominio_oficial"
    | "caracteres_enganosos"
    | "misma_marca"
    | "contiene_marca"
    | "tipeo";
};

function compararEtiqueta(etiqueta: string): Parecido | null {
  const normal = esqueleto(etiqueta);
  const partes = etiqueta
    .split(/[-_.]/u)
    .flatMap((p) => [esqueleto(p), esqueleto(p.replace(/\d+$/u, ""))]);
  const exacta = etiquetas.find((e) => e.normal === normal);
  if (exacta) return { marca: exacta.marca, tipo: "misma_marca" };
  const incluida = etiquetas.find(
    (e) =>
      partes.includes(e.normal) ||
      (e.etiqueta.length >= 4 &&
        ((normal.startsWith(e.normal) &&
          relleno.has(normal.slice(e.normal.length))) ||
          (normal.endsWith(e.normal) &&
            relleno.has(normal.slice(0, -e.normal.length))))),
  );
  if (incluida) return { marca: incluida.marca, tipo: "contiene_marca" };
  const tipeo = etiquetas.find((e) => {
    const limite = e.etiqueta.length >= 9 ? 2 : 1;
    return (
      e.etiqueta.length >= 5 &&
      Math.abs(normal.length - e.normal.length) <= limite &&
      distancia(normal, e.normal) <= limite
    );
  });
  return tipeo ? { marca: tipeo.marca, tipo: "tipeo" } : null;
}

export function esParecido(entrada: string): Parecido | null {
  const host = hostAscii(entrada);
  const dominio = host && dominioRegistrable(host);
  if (!host || !dominio || marcaOficial(dominio)) return null;
  for (const [oficial, marca] of oficiales) {
    const conPunto = "." + host;
    if (
      conPunto.includes("." + oficial + ".") ||
      conPunto.includes("." + oficial + "-")
    ) {
      return { marca, tipo: "contiene_dominio_oficial" };
    }
  }
  const etiqueta = getDomainWithoutSuffix(dominio, { extractHostname: false });
  const resultado = etiqueta
    ? compararEtiqueta(punycode.toUnicode(etiqueta))
    : null;
  for (const parte of punycode.toUnicode(host).split(".")) {
    const noLatino = /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(parte);
    const letras = Array.from(parte).filter((c) => /\p{L}/u.test(c));
    if (
      noLatino &&
      (/\p{Script=Latin}/u.test(parte) || letras.every((l) => similares.has(l)))
    ) {
      return {
        marca: compararEtiqueta(parte)?.marca ?? resultado?.marca ?? null,
        tipo: "caracteres_enganosos",
      };
    }
  }
  return resultado;
}
