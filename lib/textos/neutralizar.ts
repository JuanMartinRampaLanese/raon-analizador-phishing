import { patronDominio } from "../dominios";

const url = /([a-z][a-z\d+.-]*:)?\/\/([^\s<>"'/?#«»]+)([^\s<>"'«»]*)/iu;
const patron = new RegExp(
  url.source + "|\\b(javascript|data|file):|" + patronDominio,
  "giu",
);

function desactivarUrl(esquema: string | undefined, autoridad: string): string {
  const protocolo = esquema?.toLowerCase();
  const prefijo =
    protocolo === "https:"
      ? "hxxps:"
      : protocolo === "http:"
        ? "hxxp:"
        : (esquema?.replace(":", "[:]") ?? "[//]");
  return prefijo + (esquema ? "//" : "") + autoridad.replaceAll(".", "[.]");
}

export function neutralizar(texto: string): string {
  return texto
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (c) => {
      const punto = c.codePointAt(0) ?? 0;
      const hex = punto.toString(16);
      return punto > 0xffff ? `\\u{${hex}}` : "\\u" + hex.padStart(4, "0");
    })
    .replace(
      patron,
      (
        fragmento,
        esquema: string | undefined,
        autoridad: string | undefined,
        ruta: string | undefined,
        peligroso: string | undefined,
      ) => {
        if (autoridad) {
          const resto = (ruta ?? "").replace(
            /(https?:)\/\/([^\s<>"'/?#&«»]+)/giu,
            (_, protocolo: string, host: string) =>
              desactivarUrl(protocolo, host),
          );
          return desactivarUrl(esquema, autoridad) + resto;
        }
        if (peligroso) return peligroso + "[:]";
        return fragmento.replaceAll(".", "[.]");
      },
    );
}
