import { z } from "zod";
import { dominioPublico } from "../dominios";
import type { DatosDominio, Resultado } from "../modelo";
import { pedirConRedirecciones } from "./http-seguro";
import type { Red } from "./red";
import { RedNode } from "./red-node";
import { validarUrlSalida } from "./ssrf";

const bootstrapIana = new URL("https://data.iana.org/rdap/dns.json");
const esquemaBootstrap = z.object({
  services: z.array(z.tuple([z.array(z.string()), z.array(z.string())])),
});
const esquemaRdap = z.object({
  events: z
    .array(z.object({ eventAction: z.string(), eventDate: z.string() }))
    .optional(),
});
const error: Resultado<never> = { ok: false, motivo: "error" };

function leerJson(texto: string): unknown {
  try {
    return JSON.parse(texto) as unknown;
  } catch {
    return null;
  }
}

export function crearConsultas(red: Red = new RedNode(), reloj = Date.now) {
  let cache: { bases: Map<string, URL | null>; vence: number } | undefined;
  let pendiente: Promise<Resultado<Map<string, URL | null>>> | undefined;

  async function descargarBootstrap(): Promise<
    Resultado<Map<string, URL | null>>
  > {
    const respuesta = await pedirConRedirecciones(red, bootstrapIana);
    if (!respuesta.ok) return respuesta;
    if (respuesta.valor.estado !== 200) return error;
    const datos = esquemaBootstrap.safeParse(leerJson(respuesta.valor.cuerpo));
    if (!datos.success) return error;
    const bases = new Map<string, URL | null>();
    for (const [tlds, candidatas] of datos.data.services) {
      let base: URL | null = null;
      for (const candidata of candidatas) {
        try {
          const url = new URL(candidata);
          validarUrlSalida(url);
          if (url.search || url.hash) continue;
          url.pathname = url.pathname.replace(/\/?$/u, "/");
          base = url;
          break;
        } catch {
          // Un registro sin base HTTPS permitida queda como error.
        }
      }
      for (const tld of tlds) {
        const clave = tld.toLowerCase();
        if (!bases.get(clave)) bases.set(clave, base);
      }
    }
    cache = { bases, vence: reloj() + 24 * 60 * 60 * 1000 };
    return { ok: true, valor: bases };
  }

  async function bootstrap(): Promise<Resultado<Map<string, URL | null>>> {
    if (cache && cache.vence > reloj()) return { ok: true, valor: cache.bases };
    pendiente ??= descargarBootstrap().finally(() => {
      pendiente = undefined;
    });
    return pendiente;
  }

  async function registro(
    dominio: string,
    signal?: AbortSignal,
  ): Promise<DatosDominio["registrado"]> {
    const bases = await bootstrap();
    if (!bases.ok) return bases;
    const base = bases.valor.get(dominio.split(".").at(-1) ?? "");
    if (base === undefined) return null;
    if (!base) return error;
    const url = new URL("domain/" + encodeURIComponent(dominio), base);
    const respuesta = await pedirConRedirecciones(red, url, signal);
    if (!respuesta.ok) return respuesta;
    if (respuesta.valor.estado === 404) return { ok: true, valor: null };
    if (respuesta.valor.estado !== 200) return error;
    const rdap = esquemaRdap.safeParse(leerJson(respuesta.valor.cuerpo));
    if (!rdap.success) return error;
    const fecha = rdap.data.events?.find(
      (e) => e.eventAction === "registration",
    )?.eventDate;
    if (!fecha) return { ok: true, valor: null };
    if (!z.iso.datetime({ offset: true }).safeParse(fecha).success)
      return error;
    const tiempo = Date.parse(fecha);
    return Number.isFinite(tiempo)
      ? { ok: true, valor: new Date(tiempo).toISOString() }
      : error;
  }

  return async function consultarDominio(
    dominio: string,
    signal?: AbortSignal,
  ): Promise<DatosDominio> {
    if (!dominioPublico(dominio)) return { existe: error, registrado: error };
    const [ns, registrado] = await Promise.all([
      red.resolverNs(dominio, signal),
      registro(dominio, signal),
    ]);
    return {
      existe: ns.ok ? { ok: true, valor: ns.valor !== null } : ns,
      registrado,
    };
  };
}
