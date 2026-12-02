import type { Resultado } from "../modelo";

export interface RespuestaHttpCruda {
  estado: number;
  location?: string;
  cuerpo: string;
}
export interface Red {
  resolverNs(
    nombre: string,
    signal?: AbortSignal,
  ): Promise<Resultado<string[] | null>>;
  resolverIps(
    nombre: string,
    signal?: AbortSignal,
  ): Promise<Resultado<string[]>>;
  solicitar(
    url: URL,
    ip: string,
    signal?: AbortSignal,
  ): Promise<Resultado<RespuestaHttpCruda>>;
}
