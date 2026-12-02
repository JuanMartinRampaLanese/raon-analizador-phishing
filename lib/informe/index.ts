import {
  evaluarAdjuntos,
  evaluarAutenticacion,
  evaluarContenido,
  evaluarEnlaces,
  evaluarRemitente,
  type Contexto,
} from "../evaluar";
import {
  acortadores,
  casillasGratuitas,
  plataforma,
  redirectores,
} from "../listas";
import { detectarMarca, esOficial, marcaOficial } from "../marcas";
import type {
  DatosDominio,
  FaltaDato,
  Informe,
  MensajeLeido,
  Peso,
  Senal,
  Veredicto,
} from "../modelo";
import { textosSenales, veredictos } from "../textos";
import { neutralizar } from "../textos/neutralizar";
import { detectarPalabras } from "../textos/palabras";

const pesos: Record<Peso, number> = { alta: 0, media: 1, baja: 2 };
const orden = new Map(
  Object.keys(textosSenales).map((codigo, i) => [codigo, i]),
);

export function determinarVeredicto(senales: Pick<Senal, "peso">[]): Veredicto {
  const conteo = { alta: 0, media: 0, baja: 0 };
  for (const { peso } of senales) conteo[peso]++;
  if (conteo.alta || conteo.media >= 3) return "peligroso";
  if (conteo.media || conteo.baja >= 4) return "sospechoso";
  return "sin_senales";
}

export function dominiosAConsultar(m: MensajeLeido): string[] {
  const candidatos = [
    ...[m.remitente, ...m.responderA]
      .filter((r) => r?.dominio && !plataforma(r.dominio, "/"))
      .map((r) => r?.organizacional),
    ...m.enlaces
      .filter(
        (e) =>
          e.host &&
          !plataforma(e.host, new URL(e.href).pathname) &&
          !acortadores.has(e.host),
      )
      .map((e) => e.organizacional),
  ];
  return [
    ...new Set(
      candidatos.filter((dominio): dominio is string =>
        Boolean(
          dominio &&
          !casillasGratuitas.has(dominio) &&
          !marcaOficial(dominio) &&
          !acortadores.has(dominio) &&
          !redirectores.has(dominio) &&
          !plataforma(dominio, "/"),
        ),
      ),
    ),
  ].slice(0, 10);
}

function agrupar(senales: Senal[]): Senal[] {
  const grupos = new Map<string, Senal>();
  for (const s of senales) {
    const anterior = grupos.get(s.codigo);
    if (!anterior) {
      grupos.set(s.codigo, s);
      continue;
    }
    const principal = pesos[s.peso] < pesos[anterior.peso] ? s : anterior;
    const otra = principal === s ? anterior : s;
    grupos.set(s.codigo, {
      ...principal,
      evidencia: [
        ...new Set([...principal.evidencia, ...otra.evidencia]),
      ].slice(0, 5),
    });
  }
  return [...grupos.values()].sort(
    (a, b) =>
      pesos[a.peso] - pesos[b.peso] ||
      (orden.get(a.codigo) ?? 0) - (orden.get(b.codigo) ?? 0),
  );
}

export function armarInforme(
  m: MensajeLeido,
  dominios: Record<string, DatosDominio>,
  ahora: Date,
  duracionMs: number,
): Informe {
  const detectada = detectarMarca(m);
  const marca = detectada?.marca;
  const remitenteVerificado = m.autenticacion?.dmarc === "pass";
  const remitenteOficialVerificado = Boolean(
    remitenteVerificado &&
    marca &&
    m.remitente &&
    !m.remitente.casillaGratuita &&
    esOficial(m.remitente.organizacional, marca),
  );
  const ctx: Contexto = {
    dominios,
    ahora,
    marca: detectada,
    remitenteVerificado,
    remitenteOficialVerificado,
    flags: detectarPalabras([m.asunto, m.texto].filter(Boolean).join("\n")),
  };
  const senales = agrupar([
    ...evaluarRemitente(m, ctx),
    ...evaluarAutenticacion(m),
    ...evaluarEnlaces(m, ctx),
    ...evaluarAdjuntos(m, ctx),
    ...evaluarContenido(m, ctx),
  ]);
  const veredicto = determinarVeredicto(senales);
  const faltan: FaltaDato[] = [];
  if (m.tipo === "texto" && !m.remitente) faltan.push("remitente");
  if (!m.autenticacion) faltan.push("autenticacion");
  if (
    dominiosAConsultar(m).some(
      (d) => !Object.hasOwn(dominios, d) || !dominios[d]?.registrado?.ok,
    )
  )
    faltan.push("antiguedad");
  const notas: string[] = [];
  if (remitenteVerificado && m.remitente?.dominio) {
    notas.push(
      "Los encabezados indican que el dominio " +
        neutralizar(m.remitente.dominio) +
        " pasó DMARC. Confirmá por otro canal si el mensaje te pide datos o plata.",
    );
  }
  if (m.tipo === "texto")
    notas.push("El nombre que aparece en un SMS se puede falsificar.");
  const {
    remitente,
    responderA,
    returnPath,
    asunto,
    fecha,
    autenticacion,
    enlaces,
    adjuntos,
  } = m;
  return {
    version: 1,
    tipo: m.tipo,
    fecha: ahora.toISOString(),
    veredicto,
    resumen: veredictos[veredicto].resumen,
    marcaReclamada: marca
      ? { id: marca.id, nombre: marca.nombre, sitioOficial: marca.sitioOficial }
      : null,
    remitenteVerificado,
    senales,
    faltan,
    notas,
    mensaje: {
      remitente,
      responderA,
      returnPath,
      asunto,
      fecha,
      autenticacion,
      enlaces,
      adjuntos,
    },
    dominios,
    duracionMs,
  };
}
