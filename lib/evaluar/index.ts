import { esIp } from "../dominios";
import { extensionesDe } from "../leer/adjuntos";
import { enlacesDeTexto } from "../leer/enlaces";
import {
  acortadores,
  comprimidos,
  documentos,
  ejecutables,
  extensionPeligrosa,
  macros,
  paginas,
  plataforma,
  redirectores,
  terminacionesEnganosas,
} from "../listas";
import {
  detectarMarca,
  direccionesEn,
  dominioDeDireccion,
  esOficial,
  esParecido,
  marcaOficial,
} from "../marcas";
import { dominioRegistrable } from "../dominios";
import type {
  Categoria,
  DatosDominio,
  MensajeLeido,
  Peso,
  Senal,
} from "../modelo";
import { textosSenales, type CodigoSenal } from "../textos";
import { neutralizar } from "../textos/neutralizar";
import type { Flags } from "../textos/palabras";

export interface Contexto {
  dominios: Record<string, DatosDominio>;
  ahora: Date;
  marca: ReturnType<typeof detectarMarca>;
  remitenteVerificado: boolean;
  remitenteOficialVerificado: boolean;
  flags: Flags;
}

const categorias = {
  remitente: "remitente",
  autenticacion: "autenticacion",
  enlace: "enlaces",
  adjunto: "adjuntos",
  contenido: "contenido",
} satisfies Record<string, Categoria>;

function senal(
  codigo: CodigoSenal,
  peso: Peso,
  evidencia: string[],
  variables: Senal["datos"] = {},
  datos: Senal["datos"] = {},
): Senal {
  const [titulo, plantilla, queHacer] = textosSenales[codigo];
  return {
    codigo,
    peso,
    titulo,
    queHacer,
    categoria: categorias[codigo.split(".")[0] as keyof typeof categorias],
    explicacion: plantilla.replace(/\{(\w+)\}/gu, (_, variable: string) =>
      variable === "sitioOficial"
        ? String(variables.sitioOficial ?? "")
        : neutralizar(String(variables[variable] ?? "")),
    ),
    evidencia: [...new Set(evidencia.map(neutralizar))].slice(0, 5),
    datos,
  };
}

function dato(ctx: Contexto, dominio: string): DatosDominio | undefined {
  return Object.hasOwn(ctx.dominios, dominio)
    ? ctx.dominios[dominio]
    : undefined;
}

function diasDeRegistro(ctx: Contexto, dominio: string): number | null {
  const registrado = dato(ctx, dominio)?.registrado;
  if (!registrado?.ok || !registrado.valor) return null;
  const dias =
    (ctx.ahora.getTime() - Date.parse(registrado.valor)) / 86_400_000;
  return Number.isFinite(dias) && dias >= 0 && dias < 30
    ? Math.floor(dias)
    : null;
}

function reciente(
  codigo: "remitente.dominio_reciente" | "enlace.dominio_reciente",
  ctx: Contexto,
  dominio: string,
  evidencia: string,
): Senal | null {
  const dias = diasDeRegistro(ctx, dominio);
  return dias === null
    ? null
    : senal(
        codigo,
        dias < 7 ? "alta" : "media",
        [evidencia],
        { dominio, dias },
        { dias },
      );
}

function senalParecido(
  categoria: "remitente" | "enlace",
  host: string,
  evidencia: string,
): Senal | null {
  const parecido = esParecido(host);
  if (!parecido) return null;
  const codigo =
    parecido.tipo === "caracteres_enganosos"
      ? "caracteres_enganosos"
      : "parecido_a_marca";
  return senal(
    (categoria + "." + codigo) as CodigoSenal,
    "alta",
    [evidencia],
    { dominio: host, marca: parecido.marca?.nombre ?? null },
    { marca: parecido.marca?.id ?? null, tipo: parecido.tipo },
  );
}

export function evaluarRemitente(m: MensajeLeido, ctx: Contexto): Senal[] {
  const r = m.remitente;
  if (!r) return [];
  const senales: Senal[] = [];
  const dominio = r.organizacional;
  const direccion = r.direccion ?? r.dominio ?? "";
  const existe = dominio ? dato(ctx, dominio)?.existe : undefined;
  if (existe?.ok && !existe.valor)
    senales.push(
      senal("remitente.dominio_inexistente", "alta", [direccion], { dominio }),
    );
  const parecido =
    r.dominio && senalParecido("remitente", r.dominio, direccion);
  if (parecido) senales.push(parecido);
  if (r.nombre && !/\bv[ií]a\b/iu.test(r.nombre)) {
    for (const visible of direccionesEn(r.nombre)) {
      const host = dominioDeDireccion(visible);
      const organizacional = host && dominioRegistrable(host);
      if (organizacional && organizacional !== dominio) {
        senales.push(
          senal(
            "remitente.nombre_con_otra_direccion",
            marcaOficial(organizacional) ? "alta" : "media",
            [visible, direccion],
          ),
        );
      }
    }
  }
  const marca = ctx.marca?.marca;
  if (
    marca &&
    r.casillaGratuita &&
    (ctx.marca?.origen === "nombre" || ctx.marca?.origen === "asunto")
  ) {
    senales.push(
      senal(
        "remitente.marca_desde_casilla_gratuita",
        "alta",
        [r.nombre ?? "", m.asunto ?? "", direccion].filter(Boolean),
        { marca: marca.nombre },
      ),
    );
  }
  if (
    marca &&
    ctx.marca?.origen === "nombre" &&
    dominio &&
    !esOficial(dominio, marca) &&
    !senales.some((s) => s.codigo !== "remitente.dominio_inexistente")
  ) {
    senales.push(
      senal(
        "remitente.marca_no_oficial",
        "media",
        [r.nombre ?? "", direccion],
        { dominio, marca: marca.nombre },
      ),
    );
  }
  for (const respuesta of m.responderA) {
    if (
      dominio &&
      respuesta.organizacional &&
      respuesta.organizacional !== dominio
    ) {
      senales.push(
        senal(
          "remitente.responder_a_otro",
          respuesta.casillaGratuita && !r.casillaGratuita ? "alta" : "media",
          [respuesta.direccion ?? respuesta.organizacional],
          { dominio: respuesta.organizacional },
        ),
      );
    }
  }
  const nuevo =
    dominio && reciente("remitente.dominio_reciente", ctx, dominio, direccion);
  if (nuevo) senales.push(nuevo);
  return senales;
}

export function evaluarAutenticacion(m: MensajeLeido): Senal[] {
  const a = m.autenticacion;
  if (!a) return [];
  const evidencia = [
    a.spf && "spf=" + a.spf,
    a.dkim && "dkim=" + a.dkim,
    a.dmarc && "dmarc=" + a.dmarc,
    a.compauth && "compauth=" + a.compauth,
  ].filter((v): v is string => v !== null);
  const senales: Senal[] = [];
  if (a.dmarc === "fail" || a.compauth === "fail")
    senales.push(senal("autenticacion.falla", "alta", evidencia));
  if (
    [null, "none", "temperror", "permerror"].includes(a.dmarc) &&
    ["fail", "softfail"].includes(a.spf ?? "") &&
    a.dkim !== "pass"
  ) {
    senales.push(senal("autenticacion.no_verificado", "media", evidencia));
  }
  return senales;
}

function rutaDecodificada(ruta: string): string {
  try {
    return decodeURIComponent(ruta);
  } catch {
    return ruta;
  }
}

export function evaluarEnlaces(m: MensajeLeido, ctx: Contexto): Senal[] {
  const senales: Senal[] = [];
  const parecidos = new Map(
    m.enlaces.map((e) => [
      e,
      e.host && senalParecido("enlace", e.host, e.href),
    ]),
  );
  const dominiosParecidos = new Set(
    m.enlaces.filter((e) => parecidos.get(e)).map((e) => e.organizacional),
  );
  for (const e of m.enlaces) {
    const url = new URL(e.href);
    const dominio = e.organizacional;
    const evidencia = [e.href];
    const redirector = Boolean(dominio && redirectores.has(dominio));
    if (["javascript:", "data:", "file:"].includes(url.protocol)) {
      const esquema = /^[a-z]+:/iu.exec(e.href.trim())?.[0] ?? url.protocol;
      senales.push(senal("enlace.esquema_peligroso", "alta", [esquema]));
    }
    if (!redirector && e.textoVisible && e.host) {
      for (const { enlace: visible, fragmento } of enlacesDeTexto(
        e.textoVisible,
      )) {
        const orgVisible = visible.organizacional ?? visible.host;
        if (orgVisible && orgVisible !== (dominio ?? e.host)) {
          const peso =
            ctx.remitenteVerificado &&
            orgVisible === m.remitente?.organizacional
              ? "media"
              : "alta";
          senales.push(
            senal("enlace.texto_enganoso", peso, [fragmento, e.href], {
              visible: fragmento,
              destino: e.href,
            }),
          );
        }
      }
    }
    const parecido = parecidos.get(e);
    if (parecido) senales.push(parecido);
    if (url.username && e.host)
      senales.push(
        senal("enlace.usuario_en_direccion", "alta", evidencia, {
          host: e.host,
        }),
      );
    const extension =
      extensionesDe(rutaDecodificada(url.pathname)).at(-1) ?? "";
    if (extensionPeligrosa(extension) || comprimidos.has(extension)) {
      senales.push(
        senal(
          "enlace.archivo_peligroso",
          extensionPeligrosa(extension) ? "alta" : "media",
          evidencia,
        ),
      );
    }
    const marca = ctx.marca?.marca;
    const servicio = e.host ? plataforma(e.host, url.pathname) : undefined;
    if (
      e.host &&
      marca &&
      !ctx.remitenteOficialVerificado &&
      !esOficial(dominio, marca) &&
      !redirector &&
      servicio?.marca !== marca.id &&
      !dominiosParecidos.has(dominio)
    ) {
      senales.push(
        senal(
          "enlace.marca_no_oficial",
          ctx.flags.credenciales.length ||
            ctx.flags.pago.length ||
            ctx.flags.transferencia.length ||
            ctx.flags.urgencia.length
            ? "alta"
            : "media",
          evidencia,
          { marca: marca.nombre, sitioOficial: marca.sitioOficial },
        ),
      );
    }
    if (e.host && esIp(e.host))
      senales.push(senal("enlace.ip", "media", evidencia, { host: e.host }));
    if (e.host && acortadores.has(e.host))
      senales.push(senal("enlace.acortado", "media", evidencia));
    if (servicio)
      senales.push(
        senal("enlace.plataforma_gratuita", "media", evidencia, {
          plataforma: servicio.patron,
        }),
      );
    if (terminacionesEnganosas.has(e.host?.split(".").at(-1) ?? ""))
      senales.push(senal("enlace.terminacion_enganosa", "media", evidencia));
    if (dominio && dominio !== m.remitente?.organizacional) {
      const nuevo = reciente("enlace.dominio_reciente", ctx, dominio, e.href);
      if (nuevo) senales.push(nuevo);
    }
    if (url.protocol === "http:" && ctx.flags.credenciales.length)
      senales.push(senal("enlace.sin_cifrar", "baja", evidencia));
  }
  return senales;
}

const firmasDisfrazadas = new Set(["exe", "elf", "zip", "rar", "7z", "ole"]);
const firmasComprimidas = new Set(["zip", "rar", "7z", "gzip"]);
const oficina = new Set([".docx", ".xlsx", ".pptx", ".dotx", ".xltx", ".potx"]);

export function evaluarAdjuntos(m: MensajeLeido, ctx: Contexto): Senal[] {
  const senales: Senal[] = [];
  for (const a of m.adjuntos) {
    const nombre = a.nombre ?? "Archivo sin nombre";
    const evidencia = [nombre];
    const variables = { nombre };
    const extension = a.extensiones.at(-1) ?? "";
    const previas = senales.length;
    if (ejecutables.has(extension) || a.firma === "exe" || a.firma === "elf") {
      senales.push(senal("adjunto.ejecutable", "alta", evidencia, variables));
    }
    if (
      /\u202e|[ .]{5,}\.[a-z\d-]+$/iu.test(nombre) ||
      (a.extensiones.length > 1 && extensionPeligrosa(extension))
    ) {
      senales.push(
        senal("adjunto.nombre_enganoso", "alta", evidencia, variables),
      );
    }
    if (documentos.has(extension) && firmasDisfrazadas.has(a.firma))
      senales.push(senal("adjunto.disfrazado", "alta", evidencia, variables));
    if (macros.has(extension))
      senales.push(senal("adjunto.macros", "alta", evidencia, variables));
    const activo = Boolean(a.activo && Object.values(a.activo).some(Boolean));
    if (paginas.has(extension) || (extension === ".svg" && activo))
      senales.push(senal("adjunto.pagina_web", "alta", evidencia, variables));
    const peligrosos = a.zip?.peligrosos ?? [];
    if (peligrosos.length)
      senales.push(
        senal("adjunto.comprimido_con_peligro", "alta", peligrosos, variables),
      );
    else if (a.zip?.error && !oficina.has(extension))
      senales.push(
        senal("adjunto.comprimido_irregular", "media", evidencia, variables),
      );
    if (a.zip?.cifrado)
      senales.push(
        senal(
          "adjunto.comprimido_cifrado",
          ctx.flags.claveArchivo.length ? "alta" : "media",
          [...evidencia, ...ctx.flags.claveArchivo],
          variables,
        ),
      );
    if (extension === ".svg" && !activo)
      senales.push(senal("adjunto.svg", "media", evidencia, variables));
    if (
      senales.length === previas &&
      (comprimidos.has(extension) ||
        (firmasComprimidas.has(a.firma) && !oficina.has(extension)))
    ) {
      senales.push(senal("adjunto.comprimido", "baja", evidencia, variables));
    }
  }
  const destinosQr = m.codigosQr?.destinos.filter(({ organizacional }) => {
    if (!ctx.remitenteVerificado || !organizacional) return true;
    return (
      organizacional !== m.remitente?.organizacional &&
      !(ctx.marca && esOficial(organizacional, ctx.marca.marca))
    );
  });
  if (destinosQr?.length)
    senales.push(
      senal(
        "adjunto.qr",
        "media",
        destinosQr.map(({ href }) => href),
      ),
    );
  return senales;
}

export function evaluarContenido(m: MensajeLeido, ctx: Contexto): Senal[] {
  const f = ctx.flags;
  const senales: Senal[] = [];
  const formulario = Boolean(m.html?.formularios || m.html?.campoClave);
  const pagoUrgente = Boolean(
    (f.transferencia.length || f.cambio_de_cuenta.length) &&
    (f.urgencia.length || f.secreto.length) &&
    !ctx.remitenteOficialVerificado,
  );
  if (formulario) {
    const acciones = m.enlaces
      .filter((e) => e.origen === "formulario")
      .map((e) => e.href);
    senales.push(
      senal("contenido.formulario", "alta", [
        ...acciones,
        ...(m.evidenciaFormulario ?? []),
        ...f.credenciales,
      ]),
    );
  }
  if (pagoUrgente)
    senales.push(
      senal(
        "contenido.pedido_de_dinero_urgente",
        "alta",
        [
          f.transferencia[0],
          f.cambio_de_cuenta[0],
          f.urgencia[0],
          f.secreto[0],
        ].filter(Boolean),
      ),
    );
  if (f.cambio_de_cuenta.length && !pagoUrgente)
    senales.push(
      senal("contenido.cambio_de_cuenta", "media", f.cambio_de_cuenta),
    );
  const marca = ctx.marca?.marca;
  const oficial =
    ctx.remitenteOficialVerificado &&
    marca &&
    m.enlaces.every((e) => esOficial(e.organizacional, marca));
  if (f.credenciales.length && !oficial) {
    const peso =
      m.enlaces.length || formulario
        ? f.urgencia.length
          ? "alta"
          : "media"
        : "baja";
    senales.push(senal("contenido.pide_credenciales", peso, f.credenciales));
  }
  if (
    (f.pago.length || f.transferencia.length) &&
    !f.cambio_de_cuenta.length &&
    !pagoUrgente
  )
    senales.push(
      senal("contenido.pide_pago", "baja", [...f.pago, ...f.transferencia]),
    );
  if (
    f.gancho.length &&
    f.pago.length &&
    m.enlaces.length &&
    !ctx.remitenteVerificado
  )
    senales.push(
      senal("contenido.cobro_con_gancho", "media", [
        f.gancho[0],
        f.pago[0],
        m.enlaces[0].href,
      ]),
    );
  if (f.invisibles.length)
    senales.push(
      senal("contenido.caracteres_invisibles", "media", f.invisibles),
    );
  if (m.avisos.includes("lectura_parcial"))
    senales.push(senal("contenido.lectura_parcial", "media", []));
  for (const clave of [
    "urgencia",
    "gancho",
    "secreto",
    "saludo_generico",
  ] as const) {
    if (f[clave].length)
      senales.push(
        senal(("contenido." + clave) as CodigoSenal, "baja", f[clave]),
      );
  }
  return senales;
}
