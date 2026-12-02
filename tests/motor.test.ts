import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  armarInforme,
  determinarVeredicto,
  dominiosAConsultar,
} from "../lib/informe";
import { leerEntrada } from "../lib/leer";
import { leerAdjunto } from "../lib/leer/adjuntos";
import { detectarMarca, esParecido } from "../lib/marcas";
import type { MensajeLeido } from "../lib/modelo";
import { formatearFecha } from "../lib/textos";
import { neutralizar } from "../lib/textos/neutralizar";
import { detectarPalabras } from "../lib/textos/palabras";

const ahora = new Date("2026-12-02T15:00:00Z");
const leerMail = (texto: string) =>
  leerEntrada({ archivo: strToU8(texto), nombreArchivo: "inventado.eml" });
const informe = (m: MensajeLeido) => armarInforme(m, {}, ahora, 0);
const codigos = (m: MensajeLeido) => informe(m).senales.map((s) => s.codigo);
const adjunto = (filename: string, content: Uint8Array) =>
  leerAdjunto({
    filename,
    content,
    mimeType: "application/octet-stream",
    disposition: "attachment",
  });

describe("leerEntrada", () => {
  it("lee desde el encabezado original y toma el primer resultado y remitente", async () => {
    const m = await leerEntrada({
      texto: [
        "Resumen de Gmail",
        "",
        "From: primero@empresa.example",
        "From: segundo@empresa.example",
        "Authentication-Results: mx.empresa.example; SPF=softfail; dkim=fail; DKIM=pass",
        " dmarc=fail",
        "Authentication-Results: otro.example; dmarc=pass",
        "Reply-To: a@respuestas.example, b@respuestas.example",
        "Reply-To: c@otro.example",
        "Return-Path: <rebotes@proveedor.example>",
        "",
        "Hola.",
      ].join("\r\n"),
    });
    expect(m.tipo).toBe("mail_completo");
    expect(m.remitente?.direccion).toBe("primero@empresa.example");
    expect(m.autenticacion).toEqual({
      servidor: "mx.empresa.example",
      spf: "softfail",
      dkim: "pass",
      dmarc: "fail",
      compauth: null,
    });
    expect(m.responderA.map((r) => r.direccion)).toEqual([
      "a@respuestas.example",
      "b@respuestas.example",
      "c@otro.example",
    ]);
    expect(m.returnPath).toContain("rebotes@proveedor.example");
  });

  it("lee el formato de Microsoft sin servidor", async () => {
    const m = await leerMail(
      "From: aviso@empresa.example\nAuthentication-Results: spf=pass; dkim=pass; compauth=fail\n\nHola.",
    );
    expect(m.autenticacion?.servidor).toBeNull();
    expect(codigos(m)).toContain("autenticacion.falla");
  });

  it("no toma resultados de los comentarios ni de los motivos entre comillas", async () => {
    const m = await leerMail(
      'From: aviso@empresa.example\nAuthentication-Results: mx.empresa.example; spf=fail (envío (dmarc=pass)); dkim=fail reason="texto dmarc=pass"; dmarc=fail\n\nHola.',
    );
    expect(m.autenticacion?.dmarc).toBe("fail");
  });

  it("distingue archivos inválidos, vacíos y grandes", async () => {
    await expect(leerEntrada({ texto: " \n " })).rejects.toMatchObject({
      codigo: "vacio",
    });
    await expect(
      leerEntrada({ texto: "á".repeat(1024 * 1024 + 1) }),
    ).rejects.toMatchObject({ codigo: "muy_grande" });
    await expect(
      leerEntrada({ archivo: new Uint8Array(26 * 1024 * 1024) }),
    ).rejects.toMatchObject({ codigo: "muy_grande" });
    await expect(leerMail("texto sin encabezados")).rejects.toMatchObject({
      codigo: "archivo_invalido",
    });
    await expect(
      leerEntrada({
        archivo: strToU8("From: a@empresa.example\n\nHola"),
        nombreArchivo: "correo.msg",
      }),
    ).rejects.toMatchObject({ codigo: "archivo_invalido" });
  });

  it("recupera partes previas al exceder el límite MIME", async () => {
    const partes = Array.from(
      { length: 300 },
      (_, i) =>
        "--prueba\nContent-Type: text/plain; charset=UTF-8\n\nParte " +
        i +
        "\n",
    );
    const m = await leerMail(
      "From: a@empresa.example\nContent-Type: multipart/mixed; boundary=prueba\n\n" +
        partes.join("") +
        "--prueba--\n",
    );
    expect(m.avisos).toContain("lectura_parcial");
    expect(m.remitente?.direccion).toBe("a@empresa.example");
    expect(m.texto).toContain("Parte 0");
  });

  it("en multipart usa texto plano para palabras y solo HTML para enlaces", async () => {
    const m = await leerMail(
      [
        "From: a@empresa.example",
        "Content-Type: multipart/alternative; boundary=prueba",
        "",
        "--prueba",
        "Content-Type: text/plain; charset=UTF-8",
        "",
        "Hola https://plano.example/",
        "--prueba",
        "Content-Type: text/html; charset=UTF-8",
        "",
        '<script>urgente</script><style>clave</style><a href="https://html.example">Hola</a>',
        '<area href="https://mapa.example/" alt="Mapa"><form action="https://formulario.example/"><input type="password"></form>',
        "--prueba--",
      ].join("\r\n"),
    );
    expect(m.texto).toContain("plano.example");
    expect(m.enlaces.map((e) => e.host)).toEqual([
      "html.example",
      "mapa.example",
      "formulario.example",
    ]);
    expect(m.html).toEqual({ formularios: 1, campoClave: true });
    expect(codigos(m)).not.toContain("contenido.urgencia");
  });

  it("desenvuelve dos wrappers, ignora esquemas de contacto y normaliza IP decimal", async () => {
    const destino = "http://3405803786/factura";
    const google =
      "https://www.google.com/url?q=" + encodeURIComponent(destino);
    const safe =
      "https://ejemplo.safelinks.protection.outlook.com/?url=" +
      encodeURIComponent(google);
    const m = await leerEntrada({
      texto:
        "Mirá " +
        safe +
        " y brou-seguro.example/login), mailto:a@base.example, tel:123, cid:uno",
    });
    expect(m.enlaces.map((e) => e.host)).toEqual([
      "203.0.113.10",
      "brou-seguro.example",
    ]);
    expect(m.enlaces[0].hrefOriginal).toBe(safe);
    expect(m.enlaces[1].href).toBe("https://brou-seguro.example/login");
    expect(codigos(m)).toContain("enlace.ip");
  });

  it("acepta un enlace visible al mismo dominio y limita la lista", async () => {
    const html = '<a href="https://www.empresa.example/">empresa.example</a>';
    const m = await leerMail(
      "From: a@empresa.example\nContent-Type: text/html\n\n" + html,
    );
    expect(codigos(m)).not.toContain("enlace.texto_enganoso");
    const largo = await leerEntrada({
      texto: Array.from(
        { length: 105 },
        (_, i) => "https://empresa.example/" + i,
      ).join(" "),
    });
    expect(largo.enlaces).toHaveLength(100);
    expect(largo.avisos).toContain("enlaces_truncados");
  });

  it("conserva el fragmento que identifica un formulario sin acción", async () => {
    const m = await leerMail(
      'From: a@empresa.example\nContent-Type: text/html\n\n<FORM><input type="password"></FORM>',
    );
    const hallazgo = informe(m).senales.find(
      (s) => s.codigo === "contenido.formulario",
    );
    expect(hallazgo?.evidencia).toEqual(["<FORM", 'type="password"']);
  });
});

describe("marcas", () => {
  it.each([
    "br0u.com.uy",
    "brou.com",
    "brou-seguro.example",
    "ebrou-login.example",
    "brouseguro.example",
    "brou.com.uy.verificacion.example",
    "rnicrosoft.example",
    "santnader.example",
    "microsoft-casilla.example",
  ])("marca el parecido de %s", (host) => {
    expect(esParecido(host)).not.toBeNull();
  });

  it.each([
    "itau.com.uy",
    "comunicaciones.itau.com.uy",
    "mail.brou.com.uy",
    "dgi.gub.uy",
    "broucher.example",
    "capitaulo.example",
    "computer.example",
  ])("descarta parecido en %s", (host) => {
    expect(esParecido(host)).toBeNull();
  });

  it("aplica contexto, posición y mayúsculas de las siglas", async () => {
    expect(
      detectarMarca(
        await leerMail(
          "From: tienda@negocio.example\nSubject: Aviso\n\nAceptamos Mercado Pago.",
        ),
      ),
    ).toBeNull();
    expect(
      detectarMarca(await leerEntrada({ texto: "UTE: aviso" }))?.marca.id,
    ).toBe("ute");
    expect(
      detectarMarca(await leerEntrada({ texto: "ute: aviso" })),
    ).toBeNull();
    expect(
      detectarMarca(await leerEntrada({ texto: "a".repeat(161) + " BROU" })),
    ).toBeNull();
    expect(
      detectarMarca(
        await leerEntrada({ texto: "Un aviso", remitenteManual: "BROU" }),
      )?.marca.id,
    ).toBe("brou");
  });

  it("omite el nombre de una lista y marca una casilla gratuita que reclama la marca", async () => {
    expect(
      codigos(
        await leerMail(
          'From: "Juan vía usuario@persona.example" <lista@grupos.example>\nSubject: Lista\n\nHola.',
        ),
      ),
    ).not.toContain("remitente.nombre_con_otra_direccion");
    expect(
      codigos(
        await leerMail(
          'From: "Microsoft" <alguien@outlook.com>\nSubject: Aviso\n\nHola.',
        ),
      ),
    ).toContain("remitente.marca_desde_casilla_gratuita");
  });
});

describe("adjuntos", () => {
  it("lee archivos inventados sin conservar sus bytes", async () => {
    const zip = zipSync({ "datos.txt": strToU8("Ejemplo") });
    const office = await adjunto("archivo.docx", zip);
    expect(office.firma).toBe("zip");
    expect(office.sha256).toMatch(/^[a-f0-9]{64}$/u);
    expect(office).not.toHaveProperty("content");
    const m = await leerEntrada({ texto: "Ejemplo" });
    const adjuntos = [
      office,
      await adjunto(
        "factura          .exe",
        strToU8("MZesto no es un programa"),
      ),
      await adjunto("reporte\u202e.txt", strToU8("Ejemplo")),
      await adjunto("roto.zip", strToU8("ZIP inventado")),
      await adjunto("imagen.svg", strToU8("<svg></svg>")),
    ];
    expect(codigos({ ...m, adjuntos })).toEqual([
      "adjunto.ejecutable",
      "adjunto.nombre_enganoso",
      "adjunto.svg",
      "adjunto.comprimido_irregular",
    ]);
    expect(
      informe({ ...m, adjuntos }).senales.find(
        (s) => s.codigo === "adjunto.nombre_enganoso",
      )?.evidencia,
    ).toContain("reporte\\u202e[.]txt");
    expect(adjuntos[3].zip?.error).toBeTruthy();
  });

  it("limita el directorio de ZIP a 500 nombres", async () => {
    const zip = zipSync(
      Object.fromEntries(
        Array.from({ length: 501 }, (_, i) => [
          "ejemplo-" + i + ".txt",
          strToU8("A"),
        ]),
      ),
    );
    const a = await adjunto("muchos.zip", zip);
    expect(a.zip?.truncado).toBe(true);
    expect(a.zip?.archivos).toHaveLength(500);
  });
});

describe("informe y textos", () => {
  it("normaliza tildes y conserva la evidencia original", () => {
    expect(detectarPalabras("VERIFICÁ TU IDENTIDAD").credenciales).toEqual([
      "VERIFICÁ TU IDENTIDAD",
    ]);
    expect(detectarPalabras("clave").credenciales).toEqual([]);
    expect(detectarPalabras("pal \u200b\u200d\u2060 abra").invisibles).toEqual(
      [],
    );
    expect(
      detectarPalabras("p\u200ba\u200dl\u2060abra").invisibles,
    ).toHaveLength(3);
    expect(neutralizar("https://a.b.example/x?y=1")).toBe(
      "hxxps://a[.]b[.]example/x?y=1",
    );
    expect(neutralizar("(https://a.example/archivo.pdf)")).toBe(
      "(hxxps://a[.]example/archivo.pdf)",
    );
    expect(formatearFecha(new Date("2026-12-02T01:00:00Z"))).toBe("01/12/2026");
  });

  it("aplica los umbrales del veredicto", () => {
    expect(determinarVeredicto(Array(3).fill({ peso: "media" }))).toBe(
      "peligroso",
    );
    expect(determinarVeredicto(Array(4).fill({ peso: "baja" }))).toBe(
      "sospechoso",
    );
    expect(determinarVeredicto(Array(3).fill({ peso: "baja" }))).toBe(
      "sin_senales",
    );
  });

  it("consulta hasta diez dominios registrables, en orden y sin duplicados", async () => {
    const m = await leerMail(
      "From: a@correo.nueva-empresa.example\nReply-To: a@respuesta.example\n\n" +
        "https://www.nueva-empresa.example https://docs.google.com/forms/d/ejemplo https://brou.com.uy https://bit.ly/ejemplo " +
        Array.from(
          { length: 12 },
          (_, i) => "https://destino" + i + ".example",
        ).join(" "),
    );
    expect(dominiosAConsultar(m)).toEqual([
      "nueva-empresa.example",
      "respuesta.example",
      ...Array.from({ length: 8 }, (_, i) => "destino" + i + ".example"),
    ]);
  });

  it("agrupa evidencias y conserva el peso más alto, con un máximo de cinco fragmentos", async () => {
    const destinos = Array.from(
      { length: 8 },
      (_, i) => "https://archivo" + i + ".example/ejemplo.zip",
    );
    const m = await leerEntrada({
      texto: [...destinos, "https://app.example/ejemplo.apk"].join(" "),
    });
    const s = informe(m).senales.find(
      (s) => s.codigo === "enlace.archivo_peligroso",
    );
    expect(s?.peso).toBe("alta");
    expect(s?.evidencia).toHaveLength(5);
    expect(s?.evidencia[0]).toBe("hxxps://app[.]example/ejemplo.apk");
  });

  it("distingue RDAP ausente, error de consulta y respuesta sin fecha", async () => {
    const m = await leerEntrada({ texto: "https://empresa.uy" });
    const existe = { ok: false, motivo: "timeout" } as const;
    expect(
      armarInforme(m, { "empresa.uy": { existe, registrado: null } }, ahora, 0)
        .faltan,
    ).toContain("antiguedad");
    expect(
      armarInforme(
        m,
        { "empresa.uy": { existe, registrado: existe } },
        ahora,
        0,
      ).senales,
    ).toEqual([]);
    expect(
      armarInforme(
        m,
        { "empresa.uy": { existe, registrado: { ok: true, valor: null } } },
        ahora,
        0,
      ).faltan,
    ).not.toContain("antiguedad");
  });
});
