import type { Metadata } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";
import "./globals.css";

function baseDelSitio(): URL {
  for (const valor of [
    process.env.NEXT_PUBLIC_SITIO_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL &&
      "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ]) {
    if (!valor) continue;
    try {
      const url = new URL(valor);
      if (url.protocol === "http:" || url.protocol === "https:")
        return new URL(url.origin);
    } catch {
      // Una URL sin configurar no impide abrir la herramienta.
    }
  }
  return new URL("http://localhost:3000");
}

const descripcion =
  "Revisá un mail, SMS o WhatsApp sospechoso en tu navegador y entendé qué señales tiene.";

export const metadata: Metadata = {
  metadataBase: baseDelSitio(),
  title: { default: "Analizador de phishing | RAON", template: "%s | RAON" },
  description: descripcion,
  openGraph: {
    type: "website",
    siteName: "RAON",
    locale: "es_UY",
    title: "Analizador de phishing | RAON",
    description: descripcion,
  },
  formatDetection: { telephone: false, email: false, address: false },
};

export default async function Layout({ children }: { children: ReactNode }) {
  await connection();
  return (
    <html lang="es-UY">
      <body>
        <a href="#principal" className="salto">
          Saltar al contenido
        </a>
        {children}
      </body>
    </html>
  );
}
