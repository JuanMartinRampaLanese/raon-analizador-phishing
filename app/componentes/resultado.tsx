"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { enlacesDeTexto } from "../../lib/leer/enlaces";
import type {
  Categoria,
  DatosDominio,
  Informe,
  MensajeLeido,
  Peso,
  Remitente,
} from "../../lib/modelo";
import {
  formatearFecha,
  pasos,
  textosFaltan,
  veredictos,
} from "../../lib/textos";
import { neutralizar } from "../../lib/textos/neutralizar";

const categorias: [Categoria, string][] = [
  ["remitente", "Remitente"],
  ["autenticacion", "Autenticación"],
  ["enlaces", "Enlaces"],
  ["adjuntos", "Adjuntos"],
  ["contenido", "Contenido"],
];
const etiquetasPeso: Record<Peso, string> = {
  alta: "Alta",
  media: "Media",
  baja: "Baja",
};
const pesos: Peso[] = ["alta", "media", "baja"];
const bytes = new Intl.NumberFormat("es-UY", { maximumFractionDigits: 1 });

function tira(informe: Informe) {
  const { senales, tipo, faltan } = informe;
  return (
    <ul className="tira" aria-label="Categorías del análisis">
      {categorias.map(([id, etiqueta]) => {
        const encontradas = senales.filter((s) => s.categoria === id);
        const peso = pesos.find((p) => encontradas.some((s) => s.peso === p));
        const sinDatos =
          (id === "adjuntos" && tipo === "texto") ||
          (id === "remitente" && faltan.includes("remitente")) ||
          (id === "autenticacion" && faltan.includes("autenticacion"));
        const estado = peso ?? (sinDatos ? "sin-datos" : "sin-senales");
        const texto =
          encontradas.length === 1
            ? "1 señal"
            : encontradas.length
              ? encontradas.length + " señales"
              : sinDatos
                ? "Sin datos"
                : "Nada raro";
        return (
          <li key={id} data-estado={estado}>
            <strong>{etiqueta}</strong>
            <span>
              <span className="punto" aria-hidden="true" />
              {texto}
              {peso && (
                <span className="solo-lector">. Peso máximo {peso}.</span>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function fechaVisible(valor: string | null | undefined): string {
  if (!valor) return "Sin datos";
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime())
    ? neutralizar(valor)
    : formatearFecha(fecha);
}

function persona(valor: Remitente | null): string {
  return (
    [valor?.nombre, valor?.direccion]
      .filter(Boolean)
      .map((v) => neutralizar(v ?? ""))
      .join(" · ") || "Sin datos"
  );
}

function neutralizarPlano(texto: string): string {
  return texto
    .split(/(\r\n|\r|\n|\t)/u)
    .map((parte, indice) => (indice % 2 ? parte : neutralizar(parte)))
    .join("");
}

function TextoDelMensaje({ texto }: { texto: string }) {
  if (!texto.trim()) return <p>El mensaje no tiene texto para mostrar.</p>;
  const limite = 64 * 1024;
  const vista = texto.slice(0, limite).replace(/[\uD800-\uDBFF]$/u, "");
  const fragmentos: ReactNode[] = [];
  let inicio = 0;
  for (const { fragmento, indice } of enlacesDeTexto(vista)) {
    if (fragmentos.length >= 200) break;
    fragmentos.push(neutralizarPlano(vista.slice(inicio, indice)));
    fragmentos.push(<mark key={indice}>{neutralizar(fragmento)}</mark>);
    inicio = indice + fragmento.length;
  }
  fragmentos.push(neutralizarPlano(vista.slice(inicio)));
  return (
    <>
      <div className="cuerpo-mensaje">{fragmentos}</div>
      {texto.length > limite && (
        <p>El mensaje es largo. Acá ves solo el comienzo.</p>
      )}
    </>
  );
}

function ListaDatos({ datos }: { datos: [string, ReactNode][] }) {
  return (
    <dl className="datos">
      {datos.map(([etiqueta, valor]) => (
        <div key={etiqueta}>
          <dt>{etiqueta}</dt>
          <dd>{valor ?? "Sin datos"}</dd>
        </div>
      ))}
    </dl>
  );
}

function CopiarHash({ hash }: { hash: string }) {
  const [estado, fijarEstado] = useState("");
  async function copiar() {
    try {
      await navigator.clipboard.writeText(hash);
      fijarEstado("Hash copiado.");
    } catch {
      fijarEstado("No pudimos copiarlo. Podés seleccionar el hash a mano.");
    }
  }
  return (
    <div className="acciones-hash no-imprimir">
      <button type="button" className="enlace-boton" onClick={copiar}>
        Copiar
      </button>
      {/^[a-f\d]{64}$/u.test(hash) && (
        <a
          target="_blank"
          rel="noopener noreferrer"
          href={"https://www.virustotal.com/gui/file/" + hash}
        >
          Buscar el hash en VirusTotal
        </a>
      )}
      <span role="status">{estado}</span>
    </div>
  );
}

function tamano(n: number): string {
  if (n < 1024) return bytes.format(n) + " B";
  if (n < 1024 ** 2) return bytes.format(n / 1024) + " KB";
  return bytes.format(n / 1024 ** 2) + " MB";
}

function Adjuntos({ adjuntos }: { adjuntos: MensajeLeido["adjuntos"] }) {
  if (!adjuntos.length) return null;
  return (
    <div className="adjuntos">
      <h3>Adjuntos</h3>
      <p className="no-imprimir nota">
        VirusTotal recibe solo el hash si elegís buscarlo.
      </p>
      <table aria-label="Metadatos de los adjuntos">
        <thead>
          <tr>
            <th scope="col">Nombre</th>
            <th scope="col">Tipo</th>
            <th scope="col">Tamaño</th>
            <th scope="col">SHA-256</th>
          </tr>
        </thead>
        <tbody>
          {adjuntos.map((a, indice) => (
            <tr key={a.sha256 + indice}>
              <td data-etiqueta="Nombre">
                {neutralizar(a.nombre || "Sin nombre")}
              </td>
              <td data-etiqueta="Tipo">{neutralizar(a.tipoDeclarado)}</td>
              <td data-etiqueta="Tamaño" className="numeros">
                {tamano(a.tamano)}
              </td>
              <td data-etiqueta="SHA-256">
                <code>{a.sha256}</code>
                <CopiarHash hash={a.sha256} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function fechaDeRegistro(
  dato: DatosDominio["registrado"],
  fechaAnalisis: string,
): string {
  if (!dato?.ok) return "Sin datos";
  if (!dato.valor) return "Fecha no informada";
  const fecha = fechaVisible(dato.valor);
  const dias = Math.floor(
    (Date.parse(fechaAnalisis) - Date.parse(dato.valor)) / 86_400_000,
  );
  if (!Number.isFinite(dias) || dias < 0) return fecha;
  const antiguedad =
    dias === 0
      ? "hoy"
      : "hace " + bytes.format(dias) + (dias === 1 ? " día" : " días");
  return fecha + " · " + antiguedad;
}

function Tecnicos({
  informe,
  mensaje,
}: {
  informe: Informe;
  mensaje: MensajeLeido;
}) {
  const a = mensaje.autenticacion;
  const dominios = Object.entries(informe.dominios);
  const avisos: Record<string, string> = {
    lectura_parcial: "El mail superó un límite de lectura.",
    enlaces_truncados: "Se revisaron hasta 100 enlaces.",
    adjuntos_truncados: "Se revisaron hasta 50 adjuntos.",
    qr_incompleto: "No revisamos todas las imágenes en busca de códigos QR",
  };
  return (
    <details className="desplegable datos-tecnicos">
      <summary>Datos técnicos</summary>
      <div className="detalle">
        <ListaDatos
          datos={[
            ["SPF", a?.spf],
            ["DKIM", a?.dkim],
            ["DMARC", a?.dmarc],
            ["CompAuth", a?.compauth],
            ["Servidor", a?.servidor ? neutralizar(a.servidor) : null],
            [
              "Return-Path",
              mensaje.returnPath ? neutralizar(mensaje.returnPath) : null,
            ],
          ]}
        />
        <h3>Dominios consultados</h3>
        {dominios.length ? (
          <ul className="dominios">
            {dominios.map(([dominio, dato]) => (
              <li key={dominio}>
                <code>{neutralizar(dominio)}</code>
                <span>
                  Existencia{" "}
                  {dato.existe.ok
                    ? dato.existe.valor
                      ? "confirmada"
                      : "no encontrado"
                    : "sin datos"}
                </span>
                <span className="numeros">
                  Registro {fechaDeRegistro(dato.registrado, informe.fecha)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p>No hay resultados de consultas de dominio.</p>
        )}
        {mensaje.avisos.some((aviso) => Object.hasOwn(avisos, aviso)) && (
          <ul className="lista-texto">
            {mensaje.avisos
              .filter((aviso) => Object.hasOwn(avisos, aviso))
              .map((aviso) => (
                <li key={aviso}>{avisos[aviso]}</li>
              ))}
          </ul>
        )}
      </div>
    </details>
  );
}

const telefono = process.env.NEXT_PUBLIC_WHATSAPP;
const whatsapp =
  telefono && /^[1-9]\d{7,14}$/u.test(telefono) && telefono !== "59800000000"
    ? "https://wa.me/" +
      telefono +
      "?text=" +
      encodeURIComponent(
        "Hola, analicé un mensaje sospechoso en la web de RAON y necesito ayuda.",
      )
    : null;
const marcasBanco = new Set([
  "brou",
  "itau",
  "santander",
  "scotiabank",
  "bbva",
  "hsbc",
  "bhu",
]);

export function Resultado({
  informe,
  mensaje,
  ejemplo = false,
  reiniciar,
}: {
  informe: Informe;
  mensaje: MensajeLeido;
  ejemplo?: boolean;
  reiniciar?: () => void;
}) {
  const articulo = useRef<HTMLElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const {
    titulo: tituloVeredicto,
    icono,
    queHacer,
  } = veredictos[informe.veredicto];

  useEffect(() => {
    if (!ejemplo) titulo.current?.focus();
    const abiertos = new Map<HTMLDetailsElement, boolean>();
    const antes = () => {
      articulo.current
        ?.querySelectorAll<HTMLDetailsElement>("details")
        .forEach((d) => {
          if (!abiertos.has(d)) abiertos.set(d, d.open);
          d.open = true;
        });
    };
    const despues = () => {
      for (const [detalle, abierto] of abiertos) detalle.open = abierto;
      abiertos.clear();
    };
    window.addEventListener("beforeprint", antes);
    window.addEventListener("afterprint", despues);
    return () => {
      window.removeEventListener("beforeprint", antes);
      window.removeEventListener("afterprint", despues);
    };
  }, [ejemplo]);

  return (
    <article ref={articulo} className="informe">
      <div className="encabezado-informe">
        <strong className="firma solo-imprimir">
          RAON<span aria-hidden="true">.</span>
        </strong>
        <h1 ref={titulo} tabIndex={-1}>
          {ejemplo ? "Ejemplo de análisis" : "Resultado del análisis"}
        </h1>
        <div className="fecha-informe">
          {ejemplo && <span>Ejemplo con datos inventados</span>}
          <time dateTime={informe.fecha}>{fechaVisible(informe.fecha)}</time>
        </div>
      </div>
      <section
        className="dictamen"
        data-veredicto={informe.veredicto}
        aria-label="Veredicto"
      >
        <div>
          <h2>
            <span aria-hidden="true" className="icono-veredicto">
              {icono}
            </span>
            {tituloVeredicto}
          </h2>
          <p className="frase-veredicto">{informe.resumen}</p>
          <p>{queHacer}</p>
        </div>
        <div className="orientacion">
          <h2>Qué hacer ahora</h2>
          <ol>
            {pasos.slice(0, 3).map((paso) => (
              <li key={paso}>{paso}</li>
            ))}
          </ol>
          <details>
            <summary>Si ya hiciste clic o pusiste datos</summary>
            <p>{pasos[3]}</p>
          </details>
        </div>
      </section>
      {informe.marcaReclamada && (
        <section
          className="marca-reclamada"
          aria-label="Marca que reclama el mensaje"
        >
          <p>
            <strong>Dice ser de {informe.marcaReclamada.nombre}.</strong>{" "}
            Escribí el sitio oficial{" "}
            <code>{informe.marcaReclamada.sitioOficial}</code> a mano en el
            navegador.
          </p>
          {marcasBanco.has(informe.marcaReclamada.id) && (
            <p>
              Tu banco nunca te va a pedir tu contraseña ni los códigos de tu
              llave digital.
            </p>
          )}
        </section>
      )}
      {tira(informe)}
      <section className="razones" aria-labelledby="razones-titulo">
        <div className="titulo-razones">
          <h2 id="razones-titulo">Por qué</h2>
          <p>
            {informe.senales.length}{" "}
            {informe.senales.length === 1 ? "señal" : "señales"}
          </p>
        </div>
        {informe.senales.length ? (
          <ol className="senales">
            {informe.senales.map((s) => (
              <li data-peso={s.peso} key={s.codigo}>
                <span className="peso">{etiquetasPeso[s.peso]}</span>
                <div>
                  <h3>{s.titulo}</h3>
                  <p>{s.explicacion}</p>
                  {!!s.evidencia.length && (
                    <ul aria-label="Evidencia">
                      {s.evidencia.map((e) => (
                        <li key={e}>
                          <code>{e}</code>
                        </li>
                      ))}
                    </ul>
                  )}
                  {s.queHacer && <p className="accion-senal">{s.queHacer}</p>}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p>No encontramos señales en las categorías revisadas.</p>
        )}
      </section>
      {informe.faltan.length > 0 && (
        <section className="faltantes">
          <h2>No pudimos revisar</h2>
          <ul>
            {informe.faltan.map((falta) => (
              <li key={falta}>{textosFaltan[falta]}</li>
            ))}
          </ul>
        </section>
      )}
      {informe.notas.length > 0 && (
        <section className="faltantes" aria-labelledby="notas-informe">
          <h2 id="notas-informe">Notas del análisis</h2>
          <ul>
            {informe.notas.map((nota) => (
              <li key={nota}>{nota}</li>
            ))}
          </ul>
        </section>
      )}
      <details className="desplegable">
        <summary>El mensaje</summary>
        <div className="detalle">
          <ListaDatos
            datos={[
              ["De", persona(mensaje.remitente)],
              [
                "Responder a",
                mensaje.responderA.length
                  ? mensaje.responderA.map(persona).join(", ")
                  : null,
              ],
              ["Asunto", mensaje.asunto ? neutralizar(mensaje.asunto) : null],
              [
                "Fecha",
                <span key="fecha" className="numeros">
                  {fechaVisible(mensaje.fecha)}
                </span>,
              ],
            ]}
          />
          <TextoDelMensaje texto={mensaje.texto} />
          {mensaje.enlaces.length > 0 && (
            <div className="adjuntos">
              <h3>Enlaces del mensaje</h3>
              <ul className="lista-texto">
                {mensaje.enlaces.map((enlace) => (
                  <li key={enlace.href}>
                    <code>{neutralizar(enlace.href)}</code>
                    {enlace.origen === "qr" && " (código QR)"}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!!mensaje.codigosQr?.sinEnlace.length && (
            <div className="adjuntos">
              <h3>Códigos QR sin enlace</h3>
              <ul className="lista-texto">
                {mensaje.codigosQr.sinEnlace.map((nombre) => (
                  <li key={nombre}>{neutralizar(nombre)}</li>
                ))}
              </ul>
            </div>
          )}
          <Adjuntos adjuntos={mensaje.adjuntos} />
        </div>
      </details>
      <Tecnicos informe={informe} mensaje={mensaje} />
      <section className="ayuda-raon no-imprimir">
        <h2>¿Dudas o ya hiciste clic? Escribinos</h2>
        {whatsapp ? (
          <a
            className="boton principal"
            href={whatsapp}
            target="_blank"
            rel="noopener noreferrer"
          >
            Escribir por WhatsApp
          </a>
        ) : (
          <p>El contacto por WhatsApp todavía no está configurado.</p>
        )}
      </section>
      <div className="acciones-informe no-imprimir">
        {reiniciar ? (
          <button type="button" className="boton principal" onClick={reiniciar}>
            Analizar otro mensaje
          </button>
        ) : (
          // eslint-disable-next-line @next/next/no-html-link-for-pages -- La navegación completa descarta el informe en memoria.
          <a href="/" className="boton principal">
            Analizar otro mensaje
          </a>
        )}
        <button
          type="button"
          className="boton secundario"
          onClick={() => window.print()}
        >
          Imprimir o guardar en PDF
        </button>
      </div>
      <p className="pie-impresion solo-imprimir">
        Análisis automático. No reemplaza la revisión de un especialista.
      </p>
    </article>
  );
}
