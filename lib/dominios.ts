import { parse } from "tldts";
import ipaddr from "ipaddr.js";

export function esIp(host: string): boolean {
  return ipaddr.isValid(host.replace(/^\[|\]$/gu, ""));
}

export function hostAscii(host: string): string | null {
  if (!host || /[\s/@\\?#:%]/u.test(host)) return null;
  try {
    const normalizado = new URL("https://" + host).hostname.replace(/\.$/u, "");
    return normalizado.length <= 253 &&
      normalizado
        .split(".")
        .every((etiqueta) =>
          /^[a-z0-9](?:[a-z0-9_-]{0,61}[a-z0-9])?$/u.test(etiqueta),
        )
      ? normalizado
      : null;
  } catch {
    return null;
  }
}

export function dominioRegistrable(host: string): string | null {
  if (esIp(host)) return null;
  const info = parse(host, { extractHostname: false });
  if (host === "gub.uy") return host;
  return info.isIcann || info.publicSuffix === "example" ? info.domain : null;
}

export function dominioPublico(host: string): boolean {
  return (
    hostAscii(host) === host &&
    !host.includes("_") &&
    !host.endsWith(".example") &&
    Boolean(
      parse(host, { extractHostname: false }).isIcann &&
      dominioRegistrable(host),
    )
  );
}

export const patronDominio =
  /(?:[\p{L}\p{N}](?:[\p{L}\p{N}_-]{0,61}[\p{L}\p{N}])?\.)+[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?/u
    .source;
