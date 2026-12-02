import type { Certificado, Resultado } from "@/lib/modelo";
import type { Red, RespuestaHttpCruda } from "@/lib/consultas";

export class RedFalsa implements Red {
  readonly mx = new Map<
    string,
    Resultado<{ prioridad: number; host: string }[]>
  >();
  readonly txt = new Map<string, Resultado<string[]>>();
  readonly ns = new Map<string, Resultado<string[]>>();
  readonly ips = new Map<string, Resultado<string[]>>();
  readonly respuestas = new Map<string, Resultado<RespuestaHttpCruda>>();
  readonly certificados = new Map<string, Resultado<Certificado>>();
  readonly conexiones: Array<{ url: string; ip: string }> = [];
  readonly consultasTxt: string[] = [];

  async resolverMx(
    dominio: string,
  ): Promise<Resultado<{ prioridad: number; host: string }[]>> {
    return this.mx.get(dominio) ?? { ok: true, valor: [] };
  }

  async resolverTxt(nombre: string): Promise<Resultado<string[]>> {
    this.consultasTxt.push(nombre);
    return this.txt.get(nombre) ?? { ok: true, valor: [] };
  }

  async resolverNs(nombre: string): Promise<Resultado<string[]>> {
    return this.ns.get(nombre) ?? { ok: true, valor: [] };
  }

  async resolverIps(nombre: string): Promise<Resultado<string[]>> {
    return this.ips.get(nombre) ?? { ok: true, valor: [] };
  }

  async solicitar(
    url: URL,
    ip: string,
  ): Promise<Resultado<RespuestaHttpCruda>> {
    this.conexiones.push({ url: url.toString(), ip });
    return (
      this.respuestas.get(url.toString()) ?? { ok: false, motivo: "error" }
    );
  }

  async obtenerCertificado(host: string): Promise<Resultado<Certificado>> {
    return this.certificados.get(host) ?? { ok: false, motivo: "error" };
  }
}
