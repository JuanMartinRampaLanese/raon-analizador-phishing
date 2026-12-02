import { Resolver } from "node:dns/promises";
import * as https from "node:https";
import { isIP } from "node:net";
import type { MotivoFallo, Resultado } from "../modelo";
import type { Red, RespuestaHttpCruda } from "./red";
import { validarIps, validarUrlSalida } from "./ssrf";

export const MAX_RESPUESTA = 256 * 1024;

function codigo(error: unknown): string {
  return typeof error === "object" && error !== null && "code" in error
    ? String(error.code)
    : "";
}

function motivo(error: unknown): MotivoFallo {
  return ["ETIMEOUT", "ETIMEDOUT", "ECANCELLED", "ABORT_ERR"].includes(
    codigo(error),
  ) ||
    (error instanceof Error && error.name === "AbortError")
    ? "timeout"
    : "error";
}

function ausente(error: unknown): boolean {
  return ["ENOTFOUND", "ENODATA"].includes(codigo(error));
}

export class RedNode implements Red {
  constructor(private readonly servidores = ["1.1.1.1", "8.8.8.8"]) {}

  private async consultarDns<T>(
    signal: AbortSignal | undefined,
    consulta: (resolver: Resolver) => Promise<T>,
  ): Promise<T> {
    const resolver = new Resolver({ timeout: 3_000, tries: 2 });
    resolver.setServers(this.servidores);
    const cancelar = (): void => resolver.cancel();
    if (signal?.aborted)
      throw Object.assign(new Error("Consulta DNS abortada"), {
        code: "ECANCELLED",
      });
    signal?.addEventListener("abort", cancelar, { once: true });
    try {
      return await consulta(resolver);
    } finally {
      signal?.removeEventListener("abort", cancelar);
    }
  }

  async resolverNs(
    nombre: string,
    signal?: AbortSignal,
  ): Promise<Resultado<string[] | null>> {
    try {
      return {
        ok: true,
        valor: await this.consultarDns(signal, (resolver) =>
          resolver.resolveNs(nombre),
        ),
      };
    } catch (error) {
      return codigo(error) === "ENOTFOUND"
        ? { ok: true, valor: null }
        : { ok: false, motivo: motivo(error) };
    }
  }

  async resolverIps(
    nombre: string,
    signal?: AbortSignal,
  ): Promise<Resultado<string[]>> {
    try {
      const literal = nombre.replace(/^\[|\]$/gu, "");
      if (isIP(literal)) return { ok: true, valor: [literal] };
      const resultados = await this.consultarDns(signal, (resolver) =>
        Promise.allSettled([
          resolver.resolve4(nombre),
          resolver.resolve6(nombre),
        ]),
      );
      const errores = resultados.flatMap((r) =>
        r.status === "rejected" && !ausente(r.reason)
          ? [r.reason as unknown]
          : [],
      );
      if (errores.length)
        return {
          ok: false,
          motivo: errores.some((e) => motivo(e) === "timeout")
            ? "timeout"
            : "error",
        };
      return {
        ok: true,
        valor: resultados.flatMap((r) =>
          r.status === "fulfilled" ? r.value : [],
        ),
      };
    } catch (error) {
      return { ok: false, motivo: motivo(error) };
    }
  }

  async solicitar(
    url: URL,
    ip: string,
    signal?: AbortSignal,
  ): Promise<Resultado<RespuestaHttpCruda>> {
    try {
      validarUrlSalida(url);
      validarIps([ip]);
      // Node ignora lookup para hosts literales. Limitamos RDAP a hosts con nombre.
      if (isIP(url.hostname.replace(/^\[|\]$/gu, "")))
        return { ok: false, motivo: "error" };
    } catch {
      return { ok: false, motivo: "error" };
    }
    const limite = AbortSignal.timeout(5_000);
    const senal = signal ? AbortSignal.any([signal, limite]) : limite;
    return new Promise((resolve) => {
      const pedido = https.request(
        url,
        {
          method: "GET",
          agent: false,
          headers: {
            accept: "application/rdap+json",
            "user-agent": "RAON-Analizador/1.0",
          },
          signal: senal,
          servername: url.hostname,
          rejectUnauthorized: true,
          lookup: (_host, opciones, callback) => {
            const family = isIP(ip);
            if (opciones.all) callback(null, [{ address: ip, family }]);
            else callback(null, ip, family);
          },
        },
        (respuesta) => {
          const estado = respuesta.statusCode ?? 0;
          const location = respuesta.headers.location;
          const bloques: Buffer[] = [];
          let bytes = 0;
          if (estado !== 200) {
            resolve({ ok: true, valor: { estado, location, cuerpo: "" } });
            respuesta.destroy();
            return;
          }
          const fallar = () =>
            resolve({ ok: false, motivo: senal.aborted ? "timeout" : "error" });
          respuesta.on("error", fallar);
          respuesta.on("aborted", fallar);
          respuesta.on("data", (bloque: Buffer) => {
            bytes += bloque.length;
            if (bytes > MAX_RESPUESTA) {
              fallar();
              respuesta.destroy();
            } else bloques.push(bloque);
          });
          respuesta.on("end", () =>
            resolve({
              ok: true,
              valor: {
                estado,
                location,
                cuerpo: Buffer.concat(bloques).toString("utf8"),
              },
            }),
          );
        },
      );
      pedido.on("error", (error) =>
        resolve({ ok: false, motivo: motivo(error) }),
      );
      pedido.end();
    });
  }
}
