import { createHmac, randomBytes } from "node:crypto";
import ipaddr from "ipaddr.js";
import { z } from "zod";
import { dominioPublico, hostAscii } from "../dominios";
import { tiempoMaximo, type crearServicioDominios } from "./index";

const clave = randomBytes(32);
const MAX_CUERPO = 16 * 1024;
const esquema = z.strictObject({
  dominios: z
    .array(
      z
        .string()
        .max(253)
        .trim()
        .transform((d) => hostAscii(d)?.replace(/^www\./u, "") ?? "")
        .refine(dominioPublico),
    )
    .min(1)
    .max(10),
});

function cliente(pedido: Request): string {
  const ip =
    process.env.VERCEL === "1"
      ? pedido.headers.get("x-vercel-forwarded-for")?.trim()
      : null;
  const normalizada =
    ip && ipaddr.isValid(ip) ? ipaddr.process(ip).toNormalizedString() : "";
  return createHmac("sha256", clave).update(normalizada).digest("hex");
}

async function leerCuerpo(
  pedido: Request,
  signal: AbortSignal,
): Promise<unknown> {
  if (
    pedido.headers
      .get("content-type")
      ?.split(";", 1)[0]
      .trim()
      .toLowerCase() !== "application/json" ||
    Number(pedido.headers.get("content-length")) > MAX_CUERPO ||
    !pedido.body
  )
    return null;
  const lector = pedido.body.getReader();
  const cancelar = () => {
    void lector.cancel().catch(() => {});
  };
  if (signal.aborted) {
    cancelar();
    return null;
  }
  signal.addEventListener("abort", cancelar, { once: true });
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let json = "";
    let bytes = 0;
    for (;;) {
      const { value, done } = await lector.read();
      if (signal.aborted) return null;
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_CUERPO) {
        cancelar();
        return null;
      }
      json += decoder.decode(value, { stream: true });
    }
    return JSON.parse(json + decoder.decode()) as unknown;
  } catch {
    cancelar();
    return null;
  } finally {
    signal.removeEventListener("abort", cancelar);
    lector.releaseLock();
  }
}

export function crearPostDominios(
  servicio: ReturnType<typeof crearServicioDominios>,
  identificar = cliente,
) {
  return async function post(pedido: Request): Promise<Response> {
    const headers = { "Cache-Control": "no-store" };
    if (
      ["cross-site", "same-site"].includes(
        pedido.headers.get("sec-fetch-site") ?? "",
      )
    )
      return Response.json(
        { error: "origen_invalido" },
        { status: 403, headers },
      );
    const espera = servicio.admitir(identificar(pedido));
    if (espera !== null)
      return Response.json(
        { error: "limite" },
        {
          status: 429,
          headers: { ...headers, "Retry-After": String(espera) },
        },
      );
    const signal = AbortSignal.any([
      pedido.signal,
      AbortSignal.timeout(tiempoMaximo),
    ]);
    const entrada = esquema.safeParse(await leerCuerpo(pedido, signal));
    if (!entrada.success)
      return Response.json(
        { error: "dominios_invalidos" },
        { status: 400, headers },
      );
    const resultados = await servicio.obtenerDatosDominios(
      entrada.data.dominios,
      signal,
    );
    return Response.json({ resultados }, { headers });
  };
}
