import type { Metadata } from "next";
import { Cabecera } from "./componentes/cabecera";

export const metadata: Metadata = { title: "Página no encontrada" };

export default function NoEncontrada() {
  return (
    <>
      <Cabecera />
      <main id="principal" className="ancho pagina-informe">
        <section className="informe" aria-labelledby="titulo-no-encontrada">
          <div className="encabezado-informe">
            <h1 id="titulo-no-encontrada">No encontramos esta página</h1>
          </div>
          <p>
            Puede que la dirección esté mal escrita. Para revisar un mensaje
            sospechoso, volvé al inicio.
          </p>
          <div className="acciones-informe">
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- La navegación completa obtiene un nonce nuevo. */}
            <a href="/" className="boton principal">
              Analizar un mensaje
            </a>
          </div>
        </section>
      </main>
    </>
  );
}
