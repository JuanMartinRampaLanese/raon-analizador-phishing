export function Cabecera({ ejemplo = false }: { ejemplo?: boolean }) {
  return (
    <header className="cabecera no-imprimir">
      <div className="ancho barra">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- La navegación completa descarta el informe en memoria. */}
        <a href="/" className="firma" aria-label="RAON, inicio del analizador">
          RAON<span aria-hidden="true">.</span>
        </a>
        <span className="nombre-herramienta">Analizador de phishing</span>
        <nav aria-label="Navegación principal">
          <a className="enlace-nav" href={ejemplo ? "/" : "/ejemplo"}>
            {ejemplo ? "Analizar un mensaje" : "Ver un ejemplo"}
          </a>
        </nav>
      </div>
    </header>
  );
}
