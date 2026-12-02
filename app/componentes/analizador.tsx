"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { MAX_ARCHIVO, MAX_TEXTO, nombreDeMail } from "../../lib/leer/entrada";
import { neutralizar } from "../../lib/textos/neutralizar";
import { analizarEnNavegador } from "../../lib/navegador";
import {
  ErrorAnalisis,
  erroresAnalisis,
  type CodigoError,
  type EntradaNavegador,
  type ResultadoNavegador,
} from "../../lib/navegador/protocolo";
import { Cabecera } from "./cabecera";
import { Resultado } from "./resultado";

const pestañas = [
  { id: "texto", etiqueta: "Pegar el mensaje", icono: "▤" },
  { id: "archivo", etiqueta: "Subir el mail", icono: "↑" },
] as const;
type Pestaña = (typeof pestañas)[number]["id"];

export function Analizador() {
  const [pestaña, fijarPestaña] = useState<Pestaña>("texto");
  const [texto, fijarTexto] = useState("");
  const [remitente, fijarRemitente] = useState("");
  const [archivo, fijarArchivo] = useState<File>();
  const [arrastrando, fijarArrastrando] = useState(false);
  const [analizando, fijarAnalizando] = useState(false);
  const [error, fijarError] = useState<CodigoError>();
  const [resultado, fijarResultado] = useState<ResultadoNavegador>();
  const entradaArchivo = useRef<HTMLInputElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const solicitud = useRef<AbortController | null>(null);
  const volverAlInicio = useRef(false);

  useEffect(() => {
    const evitarAperturaDeArchivos = (evento: DragEvent) => {
      if (evento.dataTransfer?.types.includes("Files")) evento.preventDefault();
    };
    window.addEventListener("dragover", evitarAperturaDeArchivos);
    window.addEventListener("drop", evitarAperturaDeArchivos);
    return () => {
      solicitud.current?.abort();
      window.removeEventListener("dragover", evitarAperturaDeArchivos);
      window.removeEventListener("drop", evitarAperturaDeArchivos);
    };
  }, []);
  useEffect(() => {
    if (!resultado && volverAlInicio.current) {
      volverAlInicio.current = false;
      titulo.current?.focus();
    }
  }, [resultado]);

  function cambiarPestaña(destino: Pestaña) {
    fijarPestaña(destino);
    fijarError(undefined);
  }

  function navegar(evento: KeyboardEvent<HTMLButtonElement>) {
    const teclas = {
      ArrowLeft: pestaña === "texto" ? "archivo" : "texto",
      ArrowRight: pestaña === "texto" ? "archivo" : "texto",
      Home: "texto",
      End: "archivo",
    } as const;
    const destino = teclas[evento.key as keyof typeof teclas];
    if (!destino || !Object.hasOwn(teclas, evento.key)) return;
    evento.preventDefault();
    cambiarPestaña(destino);
    document.getElementById("tab-" + destino)?.focus();
  }

  function seleccionar(nuevo?: File) {
    if (!nuevo) return;
    fijarArchivo(undefined);
    if (!nombreDeMail(nuevo.name)) fijarError("archivo_invalido");
    else if (nuevo.size > MAX_ARCHIVO) fijarError("muy_grande");
    else {
      fijarArchivo(nuevo);
      fijarError(undefined);
    }
  }

  async function analizar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (solicitud.current) return;
    const controlador = new AbortController();
    solicitud.current = controlador;
    fijarError(undefined);
    fijarAnalizando(true);
    try {
      let entrada: EntradaNavegador;
      if (pestaña === "archivo") {
        if (!archivo) throw new ErrorAnalisis(error ?? "vacio");
        entrada = {
          archivo: await archivo.arrayBuffer(),
          nombreArchivo: archivo.name,
        };
      } else {
        if (texto.length + remitente.length > MAX_TEXTO)
          throw new ErrorAnalisis("muy_grande");
        if (!texto.trim()) throw new ErrorAnalisis("vacio");
        entrada = { texto, remitenteManual: remitente };
      }
      if (controlador.signal.aborted) return;
      const datos = await analizarEnNavegador(entrada, {
        signal: controlador.signal,
      });
      fijarResultado(datos);
      fijarTexto("");
      fijarRemitente("");
      fijarArchivo(undefined);
    } catch (causa) {
      if (!controlador.signal.aborted)
        fijarError(
          causa instanceof ErrorAnalisis ? causa.codigo : "inesperado",
        );
    } finally {
      solicitud.current = null;
      if (!controlador.signal.aborted) fijarAnalizando(false);
    }
  }

  function reiniciar() {
    fijarTexto("");
    fijarRemitente("");
    fijarArchivo(undefined);
    fijarPestaña("texto");
    fijarError(undefined);
    volverAlInicio.current = true;
    fijarResultado(undefined);
  }

  return (
    <>
      <Cabecera />
      {resultado ? (
        <main id="principal" className="ancho pagina-informe">
          <Resultado {...resultado} reiniciar={reiniciar} />
        </main>
      ) : (
        <main id="principal" className="ancho pagina-inicio">
          <section className="entrada" aria-labelledby="titulo-entrada">
            <div className="introduccion">
              <h1 id="titulo-entrada" ref={titulo} tabIndex={-1}>
                ¿Te llegó un mail o un mensaje raro?
              </h1>
              <p className="bajada">
                Pegalo acá y te decimos si es phishing y por qué. Se analiza en
                tu navegador: el mensaje no se manda a ningún lado.
              </p>
              <div className="privacidad">
                <span className="icono-privacidad" aria-hidden="true">
                  ◈
                </span>
                <p>
                  <strong>El análisis es local</strong>
                  <br />
                  Solo consultamos los nombres de dominio para saber si existen
                  y cuándo se registraron.
                </p>
              </div>
            </div>
            <div className="mesa">
              <form
                onSubmit={analizar}
                aria-busy={analizando}
                autoComplete="off"
              >
                <fieldset disabled={analizando}>
                  <div
                    role="tablist"
                    aria-label="Formato del mensaje"
                    className="pestanas"
                  >
                    {pestañas.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        id={"tab-" + tab.id}
                        aria-selected={pestaña === tab.id}
                        aria-controls={"panel-" + tab.id}
                        tabIndex={pestaña === tab.id ? 0 : -1}
                        onClick={() => cambiarPestaña(tab.id)}
                        onKeyDown={navegar}
                      >
                        <span aria-hidden="true">{tab.icono}</span>{" "}
                        {tab.etiqueta}
                      </button>
                    ))}
                  </div>
                  <div
                    className="panel-entrada"
                    id="panel-texto"
                    role="tabpanel"
                    aria-labelledby="tab-texto"
                    hidden={pestaña !== "texto"}
                  >
                    <label htmlFor="mensaje">Mensaje</label>
                    <textarea
                      id="mensaje"
                      value={texto}
                      onChange={(e) => {
                        fijarTexto(e.target.value);
                        fijarError(undefined);
                      }}
                      spellCheck={false}
                      autoComplete="off"
                      autoCapitalize="off"
                      placeholder="Pegá el mail, SMS o mensaje de WhatsApp…"
                      aria-invalid={
                        pestaña === "texto" &&
                        (error === "vacio" || error === "muy_grande")
                      }
                      aria-describedby={
                        error && pestaña === "texto"
                          ? "error-analisis"
                          : undefined
                      }
                    />
                    <label htmlFor="remitente">
                      ¿Quién te lo mandó?{" "}
                      <span className="opcional">Opcional</span>
                    </label>
                    <input
                      id="remitente"
                      value={remitente}
                      onChange={(e) => {
                        fijarRemitente(e.target.value);
                        fijarError(undefined);
                      }}
                      spellCheck={false}
                      autoComplete="off"
                      autoCapitalize="off"
                      placeholder="Nombre, número o dirección de mail"
                    />
                  </div>
                  <div
                    className="panel-entrada"
                    id="panel-archivo"
                    role="tabpanel"
                    aria-labelledby="tab-archivo"
                    hidden={pestaña !== "archivo"}
                  >
                    <p className="etiqueta">Archivo del mail</p>
                    <input
                      type="file"
                      accept=".eml,.msg,message/rfc822,application/vnd.ms-outlook"
                      ref={entradaArchivo}
                      hidden
                      onChange={(e) => {
                        seleccionar(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                    <button
                      type="button"
                      className="soltar"
                      data-arrastrando={arrastrando}
                      aria-describedby={
                        error ? "error-analisis" : "ayuda-archivo"
                      }
                      onClick={() => entradaArchivo.current?.click()}
                      onDragOver={(e) => {
                        e.preventDefault();
                        fijarArrastrando(true);
                      }}
                      onDragLeave={() => fijarArrastrando(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        fijarArrastrando(false);
                        seleccionar(e.dataTransfer.files[0]);
                      }}
                    >
                      <span className="subida" aria-hidden="true">
                        ↑
                      </span>
                      <strong>
                        {archivo
                          ? "Elegir otro archivo"
                          : "Elegir archivo .eml o .msg"}
                      </strong>
                      <span id="ayuda-archivo">
                        También lo podés soltar acá. Hasta 25 MB.
                      </span>
                    </button>
                    {archivo && (
                      <p className="archivo-elegido">
                        Seleccionado <bdi>{neutralizar(archivo.name)}</bdi>
                      </p>
                    )}
                  </div>
                </fieldset>
                {error && (
                  <p
                    id="error-analisis"
                    className="error-analisis"
                    role="alert"
                  >
                    <span aria-hidden="true">!</span>
                    {erroresAnalisis[error]}
                  </p>
                )}
                <div className="acciones-formulario">
                  <button
                    className="boton principal"
                    type="submit"
                    disabled={analizando}
                  >
                    {analizando ? "Analizando mensaje…" : "Analizar mensaje"}
                  </button>
                  <p role="status">
                    {analizando ? "Estamos revisando el mensaje." : ""}
                  </p>
                </div>
              </form>
              <details className="ayuda">
                <summary>Cómo conseguir el mail completo</summary>
                <dl>
                  <dt>Gmail en la computadora</dt>
                  <dd>
                    Abrí el mail y usá el menú ⋮. Elegí «Descargar mensaje» para
                    subir el .eml, o «Mostrar original» y «Copiar al
                    portapapeles» para pegarlo.
                  </dd>
                  <dt>Outlook en la web</dt>
                  <dd>
                    Abrí el mail, elegí «Más acciones», «Ver» y «Ver origen del
                    mensaje». Copiá todo el texto y pegalo acá.
                  </dd>
                  <dt>Outlook de escritorio</dt>
                  <dd>
                    Arrastrá el mail al Escritorio y subí el archivo .msg que se
                    guarda.
                  </dd>
                  <dt>Desde el celular</dt>
                  <dd>
                    Copiá el texto y pegalo acá. Con el texto podemos revisar
                    enlaces y contenido. Para revisar la autenticación
                    necesitamos los encabezados.
                  </dd>
                </dl>
              </details>
              <noscript>
                <p className="error-analisis">
                  Para analizar el mensaje sin mandarlo a ningún lado
                  necesitamos JavaScript. Activalo y volvé a intentar.
                </p>
              </noscript>
            </div>
          </section>
        </main>
      )}
    </>
  );
}
