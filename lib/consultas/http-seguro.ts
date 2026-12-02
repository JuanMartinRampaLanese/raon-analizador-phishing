import type { Resultado } from "../modelo";
import type { Red, RespuestaHttpCruda } from "./red";
import { resolverDestino, validarUrlSalida } from "./ssrf";

const ESTADOS_REDIRECCION = new Set([301, 302, 303, 307, 308]);
export async function pedirConRedirecciones(
  red: Red,
  inicial: URL,
  signal?: AbortSignal,
): Promise<Resultado<RespuestaHttpCruda>> {
  const limite = AbortSignal.timeout(5_000);
  const senal = signal ? AbortSignal.any([signal, limite]) : limite;
  let actual = inicial;
  for (let intento = 0; intento <= 2; intento++) {
    if (senal.aborted) return { ok: false, motivo: "timeout" };
    try {
      validarUrlSalida(actual);
      const destino = await resolverDestino(red, actual.hostname, senal);
      if (!destino.ok) return destino;
      const respuesta = await red.solicitar(actual, destino.valor, senal);
      if (!respuesta.ok) return respuesta;
      const { estado, location } = respuesta.valor;
      if (!ESTADOS_REDIRECCION.has(estado)) return respuesta;
      if (!location || intento === 2) break;
      actual = new URL(location, actual);
    } catch {
      return { ok: false, motivo: senal.aborted ? "timeout" : "error" };
    }
  }
  return { ok: false, motivo: "error" };
}
