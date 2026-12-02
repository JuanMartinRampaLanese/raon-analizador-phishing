import PostalMime, {
  addressParser,
  type Email,
  type Mailbox,
  type Attachment,
} from "postal-mime";
import { dominioRegistrable } from "../dominios";
import { casillasGratuitas } from "../listas";
import { direccionesEn, dominioDeDireccion } from "../marcas";
import type { Autenticacion, MensajeLeido, Remitente } from "../modelo";
import { leerAdjunto } from "./adjuntos";
import { coleccionEnlaces, enlacesDeTexto, leerHtml } from "./enlaces";

import { ErrorEntrada, MAX_ARCHIVO, MAX_TEXTO, nombreDeMail } from "./entrada";

export { ErrorEntrada } from "./entrada";

const limites = {
  attachmentEncoding: "arraybuffer",
  maxNestingDepth: 24,
  maxPartCount: 256,
  maxHeadersSize: 256 * 1024,
  maxRfc822NestingDepth: 0,
} as const;

function inicioMail(texto: string): number {
  const lineas = texto.matchAll(/[^\r\n]*(?:\r\n|\n|\r|$)/gu);
  let anterior: RegExpMatchArray | undefined;
  let vistas = 0;
  for (const linea of lineas) {
    if (anterior && /^(?:[!-9;-~]+:|[ \t]+\S)/u.test(linea[0]))
      return anterior.index ?? -1;
    if (++vistas > 80) break;
    anterior =
      /^(?:Delivered-To|Return-Path|Received|ARC-Seal|Authentication-Results|From|Message-ID):/iu.test(
        linea[0],
      )
        ? linea
        : undefined;
  }
  return -1;
}

function remitenteDe(buzon: Mailbox | undefined): Remitente | null {
  if (!buzon) return null;
  const direccion = buzon.address || null;
  const dominio = direccion && dominioDeDireccion(direccion);
  const organizacional = dominio && dominioRegistrable(dominio);
  return {
    nombre: buzon.name.trim() || null,
    direccion,
    dominio,
    organizacional,
    casillaGratuita: Boolean(
      organizacional && casillasGratuitas.has(organizacional),
    ),
  };
}

export function leerAutenticacion(
  valor: string | undefined,
): Autenticacion | null {
  if (valor === undefined) return null;
  let comentarios = 0;
  let comillas = false;
  const partes: string[] = [];
  for (const [fragmento] of valor.matchAll(/\\.|[()"]|[^\\()"]+|\\/gu)) {
    if (fragmento === '"' && comentarios === 0) {
      comillas = !comillas;
      partes.push(" ");
    } else if (fragmento === "(" && !comillas) {
      comentarios++;
      if (comentarios === 1) partes.push(" ");
    } else if (fragmento === ")" && comentarios > 0) {
      comentarios--;
    } else if (!comentarios && !comillas) {
      partes.push(fragmento);
    }
  }
  const limpio = partes.join("");
  const metodos = [
    ...limpio.matchAll(
      /(?:^|[;\s])(spf|dkim|dmarc|compauth)\s*=\s*([a-z]+)\b/giu,
    ),
  ];
  const valores = (metodo: string) =>
    metodos
      .filter((m) => m[1].toLowerCase() === metodo)
      .map((m) => m[2].toLowerCase());
  const dkim = valores("dkim");
  const servidor =
    /^([a-z\d_.-]+)(?:\s+\d+)?\s*;/iu.exec(limpio.trim())?.[1] ?? null;
  return {
    servidor,
    spf: valores("spf")[0] ?? null,
    dkim: dkim.includes("pass") ? "pass" : (dkim[0] ?? null),
    dmarc: valores("dmarc")[0] ?? null,
    compauth: valores("compauth")[0] ?? null,
  };
}

type ParteTexto = { type: "text"; value: string };
type Partes = Map<unknown, Partial<Record<"plain" | "html", ParteTexto[]>>>;

async function leerMime(datos: Uint8Array) {
  const parser = new PostalMime(limites) as PostalMime & { textMap?: Partes };
  const email = await parser.parse(datos);
  // PostalMime completa las dos representaciones en multipart. Usamos las partes MIME originales.
  const partes = [...(parser.textMap?.values() ?? [])];
  const juntar = (tipo: "plain" | "html") => {
    const valores = partes.flatMap((p) =>
      (p[tipo] ?? [])
        .filter((item) => item.type === "text")
        .map((item) => item.value),
    );
    return valores.length ? valores.join("\n") : undefined;
  };
  return { email, html: juntar("html"), texto: juntar("plain") };
}

function errorDeLimite(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    /^EMAX/u.test(String(error.code))
  );
}

async function recuperarMime(datos: Uint8Array) {
  try {
    return { ...(await leerMime(datos)), parcial: false };
  } catch (error) {
    if (!errorDeLimite(error)) throw new ErrorEntrada("archivo_invalido");
  }
  // El parser rechaza el mensaje entero al alcanzar un límite. Probamos prefijos acotados.
  const inicio = new TextDecoder().decode(
    datos.subarray(0, limites.maxHeadersSize),
  );
  const finEncabezados = inicio.search(/\r?\n\r?\n/u);
  for (const tamano of [
    datos.length >> 1,
    datos.length >> 3,
    datos.length >> 5,
  ]) {
    if (tamano < 1 || tamano <= finEncabezados) continue;
    const prefijo = datos.subarray(0, tamano);
    const finLinea = prefijo.lastIndexOf(10);
    if (finLinea < 0) continue;
    try {
      return {
        ...(await leerMime(prefijo.subarray(0, finLinea + 1))),
        parcial: true,
      };
    } catch {
      // El prefijo todavía supera el límite.
    }
  }
  // Conservamos únicamente encabezados exteriores completos que entran en el presupuesto.
  const seguro = inicio.slice(
    0,
    finEncabezados < 0 ? inicio.lastIndexOf("\n") : finEncabezados,
  );
  const headers: Email["headers"] = [];
  for (const linea of seguro.split(/\r?\n/u)) {
    if (/^[ \t]/u.test(linea) && headers.length) {
      headers[headers.length - 1].value += " " + linea.trim();
      continue;
    }
    const separador = linea.indexOf(":");
    if (separador < 1) break;
    const originalKey = linea.slice(0, separador);
    headers.push({
      key: originalKey.toLowerCase(),
      originalKey,
      value: linea.slice(separador + 1).trim(),
    });
  }
  return {
    email: { headers, attachments: [], headerLines: [] } as Email,
    parcial: true,
    html: undefined,
    texto: undefined,
  };
}

export async function leerEntrada(
  entrada: {
    texto?: string;
    archivo?: Uint8Array;
    nombreArchivo?: string;
    remitenteManual?: string;
  },
  observador?: {
    adjunto: (archivo: Attachment) => void;
    imagen: (origen: string) => void;
  },
): Promise<MensajeLeido> {
  if ((entrada.archivo?.byteLength ?? 0) > MAX_ARCHIVO)
    throw new ErrorEntrada("muy_grande");
  if (entrada.archivo && !entrada.archivo.byteLength)
    throw new ErrorEntrada("vacio");
  if (
    entrada.archivo &&
    entrada.nombreArchivo &&
    !nombreDeMail(entrada.nombreArchivo)
  )
    throw new ErrorEntrada("archivo_invalido");
  const texto = entrada.texto ?? "";
  const manual = entrada.remitenteManual?.trim();
  const encoder = new TextEncoder();
  if (
    !entrada.archivo &&
    (texto.length > MAX_TEXTO ||
      (manual?.length ?? 0) > MAX_TEXTO ||
      encoder.encode(texto).length + encoder.encode(manual ?? "").length >
        MAX_TEXTO)
  )
    throw new ErrorEntrada("muy_grande");
  if (!entrada.archivo && !texto.trim()) throw new ErrorEntrada("vacio");

  const inicio = entrada.archivo ? -1 : inicioMail(texto);
  const datos =
    entrada.archivo ??
    (inicio < 0 ? undefined : encoder.encode(texto.slice(inicio)));
  if (!datos) {
    const direccion =
      manual && direccionesEn(manual)[0] === manual ? manual : undefined;
    const coleccion = coleccionEnlaces();
    for (const { enlace } of enlacesDeTexto(texto)) coleccion.agregar(enlace);
    const { enlaces, truncados } = coleccion.resultado();
    return {
      tipo: "texto",
      remitente: direccion
        ? remitenteDe({ name: "", address: direccion })
        : null,
      ...(manual && !direccion ? { remitenteManual: manual } : {}),
      responderA: [],
      returnPath: null,
      asunto: null,
      fecha: null,
      autenticacion: null,
      texto,
      enlaces,
      adjuntos: [],
      html: null,
      avisos: truncados ? ["enlaces_truncados"] : [],
    };
  }

  const esMsg =
    !!entrada.archivo && /\.msg$/iu.test(entrada.nombreArchivo ?? "");
  const mime = esMsg
    ? await (await import("./msg")).leerMsg(datos, limites)
    : await recuperarMime(datos);
  const { email } = mime;
  const header = (clave: string) =>
    email.headers.find((h) => h.key === clave)?.value;
  if (
    !esMsg &&
    !mime.parcial &&
    !email.headers.some((h) =>
      /^(?:from|to|subject|date|received|message-id|return-path|delivered-to|authentication-results|arc-seal|mime-version|content-type)$/u.test(
        h.key,
      ),
    )
  ) {
    throw new ErrorEntrada("archivo_invalido");
  }
  const from = (
    header("from") === undefined
      ? email.from
      : addressParser(header("from") ?? "", { flatten: true })[0]
  ) as Mailbox | undefined;
  const responderA = email.headers
    .filter((h) => h.key === "reply-to")
    .flatMap((h) => addressParser(h.value, { flatten: true }))
    .flatMap((b) => {
      const remitente = remitenteDe(b.address === undefined ? undefined : b);
      return remitente ? [remitente] : [];
    });
  const html =
    mime.html === undefined ? null : leerHtml(mime.html, observador?.imagen);
  const plano = mime.texto ?? html?.texto ?? "";
  const coleccion = coleccionEnlaces();
  if (!html)
    for (const { enlace } of enlacesDeTexto(plano)) coleccion.agregar(enlace);
  const { enlaces, truncados } = html ?? coleccion.resultado();
  const adjuntos = [];
  for (const archivo of email.attachments.slice(0, 50)) {
    adjuntos.push(await leerAdjunto(archivo));
    observador?.adjunto(archivo);
  }
  const avisos = [];
  if (mime.parcial) avisos.push("lectura_parcial");
  if (truncados) avisos.push("enlaces_truncados");
  if (
    email.attachments.length > 50 ||
    ("adjuntosTruncados" in mime && mime.adjuntosTruncados)
  )
    avisos.push("adjuntos_truncados");
  return {
    tipo: "mail_completo",
    remitente: remitenteDe(from),
    responderA,
    returnPath: email.returnPath ?? header("return-path") ?? null,
    asunto: email.subject ?? header("subject") ?? null,
    fecha: email.date ?? header("date") ?? null,
    autenticacion: leerAutenticacion(header("authentication-results")),
    texto: plano,
    enlaces,
    adjuntos,
    html: html?.html ?? null,
    ...(html?.evidenciaFormulario.length
      ? { evidenciaFormulario: html.evidenciaFormulario }
      : {}),
    avisos,
  };
}
