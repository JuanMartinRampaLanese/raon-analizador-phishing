export function crearNonce(): string {
  return btoa(
    String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))),
  );
}

export function politicaDeContenido(
  nonce: string,
  desarrollo: boolean,
): string {
  return [
    "default-src 'self'",
    "script-src 'self' 'nonce-" +
      nonce +
      "' 'strict-dynamic' 'wasm-unsafe-eval'" +
      (desarrollo ? " 'unsafe-eval'" : ""),
    desarrollo
      ? "style-src 'self' 'unsafe-inline'"
      : "style-src 'self' 'nonce-" + nonce + "'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'" + (desarrollo ? " ws:" : ""),
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
