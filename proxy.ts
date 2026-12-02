import { NextResponse, type NextRequest } from "next/server";
import { crearNonce, politicaDeContenido } from "./lib/seguridad/csp";

export function proxy(pedido: NextRequest) {
  const nonce = crearNonce();
  const politica = politicaDeContenido(
    nonce,
    process.env.NODE_ENV === "development",
  );
  const cabeceras = new Headers(pedido.headers);
  cabeceras.set("x-nonce", nonce);
  cabeceras.set("Content-Security-Policy", politica);
  const respuesta = NextResponse.next({ request: { headers: cabeceras } });
  respuesta.headers.set("Content-Security-Policy", politica);
  respuesta.headers.set("Cache-Control", "private, no-store");
  return respuesta;
}

export const config = {
  matcher: [
    "/((?!api(?:/|$)|_next/static(?:/|$)|_next/image(?:/|$)|icon\\.svg$|opengraph-image(?:/|$)).*)",
  ],
};
