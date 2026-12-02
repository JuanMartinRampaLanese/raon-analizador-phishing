const invisibles = /[\u200b-\u200d\u2060\ufeff\u00ad]/gu;

export function sinTildes(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "");
}

export function normalizarPalabras(texto: string): string {
  return sinTildes(texto.toLowerCase())
    .replace(invisibles, "")
    .replace(/\s+/gu, " ");
}

const patrones = {
  urgencia:
    /urgente|hoy mismo|vence hoy|vencen hoy|expira hoy|expiran hoy|ultimo aviso|de inmediato|inmediatamente|(?:24|48) (?:horas|hs)|en las proximas horas|(?:sera|seran|fue|fueron) (?:suspendid|bloquead|cancelad|deshabilitad)\w*|(?:sera|sera dada|fue dada) de baja|accion requerida|action required|urgent|immediately|suspended/u,
  credenciales:
    /(?:tu|su) (?:contrasena|clave|usuario|pin|token)|usuario y (?:contrasena|clave)|datos de acceso|clave (?:de acceso|personal|secreta)|llave digital|codigo de (?:verificacion|seguridad)|(?:verifica|verificar|verifique|valida|validar|valide|confirma|confirmar|confirme|actualiza|actualizar|actualice) (?:tu|su|tus|sus) (?:cuenta|identidad|datos)|(?:ingresa|ingrese|inicia|inicie|iniciar) sesion|ingresa (?:tu|con tu)|reactivar? (?:tu|su) cuenta|numero de (?:tu )?tarjeta|cvv|verify your account|sign in|password/u,
  pago: /pag(?:o|os|a|as|ar|arla|arlo|ue|ues)|abon(?:a|ar|e|ala|alo)|arancel|factura (?:vencida|pendiente|impaga)|pago pendiente|deuda/u,
  transferencia:
    /transferencia|transferir|transferi|deposit(?:o|ar|a)|tarjetas? de regalo|gift cards?|wire transfer/u,
  cambio_de_cuenta:
    /cambio de cuenta|cambiamos (?:de |la )?cuenta|(?:nueva|otra) cuenta(?: bancaria)?|cuenta nueva|nuevos datos bancarios|(?:actualizamos|cambiamos) (?:nuestros |los )?datos bancarios/u,
  gancho:
    /ganaste|ganadora?|premio|sorteo|reembolso|devolucion|reintegro|beneficio exclusivo|puntos (?:por vencer|vencen)|(?:paquete|envio) (?:esta )?(?:retenido|pendiente)|direccion incompleta|no pudimos entregar|reprogramar (?:la )?entrega|aduana|multa|infraccion|embargo/u,
  secreto:
    /confidencial|no (?:lo )?comentes|discrecion|estoy en (?:una )?reunion|no puedo atender|no me llames|solo por (?:este )?mail|no le digas/u,
  saludo_generico:
    /estimad[oa]s? (?:cliente|clienta|usuari[oa])|querid[oa] (?:cliente|usuari[oa])|dear (?:customer|user)/u,
  claveArchivo: /contrasena|clave|password/u,
};

type Flag = keyof typeof patrones;
export type Flags = Record<Flag, string[]> & { invisibles: string[] };

const buscadores = Object.entries(patrones).map(
  ([clave, patron]) =>
    [
      clave as Flag,
      new RegExp("\\b(?:" + patron.source + ")\\b", "gu"),
    ] as const,
);

type Pausa = { posicion: number; fin: boolean; original: number };

function ubicarEvidencias(original: string, pausas: Pausa[]): void {
  pausas.sort((a, b) => a.posicion - b.posicion);
  let desplazamiento = 0;
  let indice = 0;
  let espacioAnterior = false;
  for (const tramo of original.matchAll(
    /[\x21-\x7e]+(?!\p{M})|\s+|\P{M}\p{M}*|\p{M}+/gu,
  )) {
    const crudo = tramo[0];
    const normal = normalizarPalabras(crudo);
    if (!normal || (normal === " " && espacioAnterior)) continue;
    espacioAnterior = normal === " ";
    const fin = desplazamiento + normal.length;
    while (indice < pausas.length && pausas[indice].posicion < fin) {
      const pausa = pausas[indice++];
      if (normal.length === crudo.length) {
        pausa.original =
          tramo.index + pausa.posicion - desplazamiento + Number(pausa.fin);
      } else {
        pausa.original = tramo.index + (pausa.fin ? crudo.length : 0);
      }
    }
    if (indice === pausas.length) break;
    desplazamiento = fin;
  }
}

export function detectarPalabras(original: string): Flags {
  // Conservamos los índices del texto normalizado para recuperar la evidencia original.
  const texto = normalizarPalabras(original).replace(
    /\bmercado ?pago\b/gu,
    (marca) => " ".repeat(marca.length),
  );
  const posiciones: Pausa[] = [];
  const grupos = buscadores.map(([clave, patron]) => {
    const ejemplos = new Map<string, [Pausa, Pausa]>();
    for (const m of texto.matchAll(patron)) {
      if (ejemplos.has(m[0])) continue;
      const inicio = { posicion: m.index, fin: false, original: 0 };
      const fin = {
        posicion: m.index + m[0].length - 1,
        fin: true,
        original: 0,
      };
      ejemplos.set(m[0], [inicio, fin]);
      posiciones.push(inicio, fin);
      if (ejemplos.size === 5) break;
    }
    return [clave, ejemplos] as const;
  });
  if (posiciones.length) ubicarEvidencias(original, posiciones);
  const flags = Object.fromEntries(
    grupos.map(([clave, ejemplos]) => [
      clave,
      [...ejemplos.values()].map(([inicio, fin]) =>
        original.slice(inicio.original, fin.original),
      ),
    ]),
  ) as Record<Flag, string[]>;

  const ejemplos: string[] = [];
  let cantidad = 0;
  for (const m of original.matchAll(
    /\p{L}([\u200b-\u200d\u2060\ufeff\u00ad]+)(?=\p{L})/gu,
  )) {
    cantidad += m[1].length;
    ejemplos.push(original.slice(m.index, m.index + m[0].length + 1));
    if (ejemplos.length === 5) break;
  }
  return { ...flags, invisibles: cantidad >= 3 ? ejemplos : [] };
}
