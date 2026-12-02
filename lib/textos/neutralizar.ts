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
    .replace(
      /[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200d\u202a-\u202e\u2060\u2066-\u2069\ufeff]/gu,
      (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
    )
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
