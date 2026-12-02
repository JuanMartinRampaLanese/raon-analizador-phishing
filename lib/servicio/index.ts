import type { DatosDominio } from "../modelo";

type Consultar = (
  dominio: string,
  signal: AbortSignal,
) => Promise<DatosDominio>;
const minuto = 60_000;
export const tiempoMaximo = 8_000;
const sinDatos = (motivo: "error" | "timeout"): DatosDominio => ({
  existe: { ok: false, motivo },
  registrado: { ok: false, motivo },
});

export function crearServicioDominios(consultar: Consultar, reloj = Date.now) {
  const cache = new Map<string, { valor: DatosDominio; vence: number }>();
  const porCliente = new Map<string, number[]>();
  let global: number[] = [];

  function admitir(cliente: string): number | null {
    const ahora = reloj();
    global = global.filter((t) => t > ahora - minuto);
    for (const [clave, tiempos] of porCliente) {
      if (tiempos[tiempos.length - 1] <= ahora - 10 * minuto)
        porCliente.delete(clave);
    }
    const recientes = (porCliente.get(cliente) ?? []).filter(
      (t) => t > ahora - 10 * minuto,
    );
    const esperaGlobal = global.length >= 120 ? global[0] + minuto - ahora : 0;
    const esperaCliente =
      recientes.length >= 30 ? recientes[0] + 10 * minuto - ahora : 0;
    const espera = Math.max(esperaGlobal, esperaCliente);
    if (espera > 0) return Math.ceil(espera / 1_000);
    global.push(ahora);
    recientes.push(ahora);
    porCliente.set(cliente, recientes);
    return null;
  }

  async function obtener(
    dominio: string,
    signal: AbortSignal,
  ): Promise<DatosDominio> {
    const guardado = cache.get(dominio);
    if (guardado) {
      cache.delete(dominio);
      if (guardado.vence > reloj()) {
        cache.set(dominio, guardado);
        return guardado.valor;
      }
    }
    if (signal.aborted) return sinDatos("timeout");

    return new Promise((resolve) => {
      const abortar = () => resolve(sinDatos("timeout"));
      signal.addEventListener("abort", abortar, { once: true });
      void (async () => {
        try {
          const valor = await consultar(dominio, signal);
          if (signal.aborted) return;
          if (
            valor.existe.ok &&
            (valor.registrado === null || valor.registrado.ok)
          ) {
            cache.delete(dominio);
            cache.set(dominio, { valor, vence: reloj() + 60 * minuto });
            if (cache.size > 2_000) {
              const primera = cache.keys().next();
              if (!primera.done) cache.delete(primera.value);
            }
          }
          resolve(valor);
        } catch {
          resolve(sinDatos(signal.aborted ? "timeout" : "error"));
        } finally {
          signal.removeEventListener("abort", abortar);
        }
      })();
    });
  }

  async function obtenerDatosDominios(
    dominios: string[],
    signal?: AbortSignal,
  ): Promise<Record<string, DatosDominio>> {
    const tiempo = AbortSignal.timeout(tiempoMaximo);
    const senal = signal ? AbortSignal.any([tiempo, signal]) : tiempo;
    return Object.fromEntries(
      await Promise.all(
        [...new Set(dominios)].map(
          async (dominio) => [dominio, await obtener(dominio, senal)] as const,
        ),
      ),
    );
  }

  return { admitir, obtenerDatosDominios };
}
