import { Parser } from "htmlparser2";
import { dominioRegistrable, patronDominio } from "../dominios";
import type { Enlace } from "../modelo";

const patronTexto = new RegExp(
  "(?<![\\p{L}\\p{N}_@./-])(?:https?://[^\\s<>\"'«»]+|(?:mailto|tel|sms|cid):[^\\s<>\"'«»]+|(?:" +
    patronDominio +
    ")(?![\\p{L}\\p{N}_@-])(?::\\d+)?(?:[/?#][^\\s<>\"'«»]*)?)",
  "giu",
);

export function interpretarEnlace(
  raw: string,
  origen: Enlace["origen"],
  textoVisible: string | null = null,
): Enlace | null {
  const original = raw.trim();
  if (!original || /^(?:#|(?:mailto|tel|sms|cid):)/iu.test(original))
    return null;
  let url: URL;
  try {
    const entrada = original.startsWith("//")
      ? "https:" + original
      : /^[a-z][a-z0-9+.-]*:/iu.test(original) &&
          !/^[^:/]+\.\w+:\d/u.test(original)
        ? original
        : origen === "texto"
          ? "https://" + original
          : original;
    url = new URL(entrada);
  } catch {
    return null;
  }
  let desenvuelto = false;
  for (let nivel = 0; nivel < 2; nivel++) {
    if (!/^https?:$/u.test(url.protocol)) break;
    const parametro = url.hostname.endsWith(".safelinks.protection.outlook.com")
      ? url.searchParams.get("url")
      : url.hostname === "www.google.com" && url.pathname === "/url"
        ? url.searchParams.get("q") || url.searchParams.get("url")
        : null;
    if (!parametro) break;
    try {
      const destino = new URL(parametro);
      if (/^(?:mailto|tel|sms|cid):$/u.test(destino.protocol)) return null;
      url = destino;
      desenvuelto = true;
    } catch {
      break;
    }
  }
  const host = url.hostname.replace(/\.$/u, "") || null;
  return {
    href: desenvuelto
      ? url.href
      : /^[a-z][a-z0-9+.-]*:/iu.test(original) &&
          !/^[^:/]+\.\w+:\d/u.test(original)
        ? original
        : url.href,
    hrefOriginal: desenvuelto ? original : null,
    textoVisible,
    host,
    organizacional: host ? dominioRegistrable(host) : null,
    origen,
  };
}

export function* enlacesDeTexto(
  texto: string,
): Generator<{ enlace: Enlace; fragmento: string; indice: number }> {
  for (const m of texto.matchAll(patronTexto)) {
    const fragmento = m[0].replace(/[.,)»;!?]+$/u, "");
    const enlace = interpretarEnlace(fragmento, "texto");
    if (enlace && (enlace.organizacional || /^https?:\/\//iu.test(fragmento)))
      yield { enlace, fragmento, indice: m.index };
  }
}

export function coleccionEnlaces() {
  const vistos = new Map<string, Enlace>();
  let truncados = false;
  return {
    agregar(enlace: Enlace | null) {
      if (!enlace) return;
      const anterior = vistos.get(enlace.href);
      if (anterior) {
        if (!anterior.textoVisible && enlace.textoVisible)
          anterior.textoVisible = enlace.textoVisible;
      } else if (vistos.size < 100) {
        vistos.set(enlace.href, enlace);
      } else {
        truncados = true;
      }
    },
    resultado: () => ({ enlaces: [...vistos.values()], truncados }),
  };
}

const separadores = new Set(
  "address article aside blockquote br div dl dt dd footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section table td th tr ul".split(
    " ",
  ),
);

export function leerHtml(
  html: string,
  observarImagen?: (origen: string) => void,
) {
  const texto: string[] = [];
  const coleccion = coleccionEnlaces();
  let formularios = 0;
  let campoClave = false;
  const evidenciaFormulario: string[] = [];
  let omitir = 0;
  let ancla: { href: string; partes: string[] } | null = null;
  const agregar = (parte: string) => {
    if (!omitir) {
      texto.push(parte);
      ancla?.partes.push(parte);
    }
  };
  const parser = new Parser({
    onopentag(nombre, attrs) {
      if (nombre === "script" || nombre === "style") omitir++;
      if (omitir) return;
      if (nombre === "img" && attrs.src) observarImagen?.(attrs.src);
      if (separadores.has(nombre)) agregar(" ");
      if (nombre === "a" && attrs.href)
        ancla = { href: attrs.href, partes: [] };
      if (nombre === "area" && attrs.href)
        coleccion.agregar(
          interpretarEnlace(attrs.href, "html", attrs.alt ?? null),
        );
      if (nombre === "form") {
        formularios++;
        if (evidenciaFormulario.length < 5)
          evidenciaFormulario.push(
            html.slice(parser.startIndex, parser.startIndex + 5),
          );
        if (attrs.action)
          coleccion.agregar(interpretarEnlace(attrs.action, "formulario"));
      }
      if (nombre === "input" && attrs.type?.toLowerCase() === "password") {
        campoClave = true;
        if (evidenciaFormulario.length < 5) {
          const etiqueta = html.slice(
            parser.startIndex,
            Math.min(parser.endIndex + 1, parser.startIndex + 512),
          );
          const campo =
            /\s(type\s*=\s*(?:"password"|'password'|password(?=[\s/>])))/iu.exec(
              etiqueta,
            );
          evidenciaFormulario.push(campo?.[1] ?? etiqueta.slice(0, 6));
        }
      }
    },
    ontext: agregar,
    onclosetag(nombre) {
      if (nombre === "script" || nombre === "style") omitir--;
      if (omitir) return;
      if (nombre === "a" && ancla) {
        coleccion.agregar(
          interpretarEnlace(
            ancla.href,
            "html",
            ancla.partes.join("").trim() || null,
          ),
        );
        ancla = null;
      }
      if (separadores.has(nombre)) agregar(" ");
    },
  });
  parser.end(html);
  return {
    texto: texto.join("").trim(),
    html: { formularios, campoClave },
    evidenciaFormulario,
    ...coleccion.resultado(),
  };
}
