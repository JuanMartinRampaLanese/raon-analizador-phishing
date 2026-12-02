import { ImageResponse } from "next/og";

export const alt = "Analizador de phishing RAON";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function ImagenParaCompartir() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        padding: "68px 84px",
        background: "#F7F8FA",
        color: "#14213D",
      }}
    >
      <div
        style={{
          display: "flex",
          fontSize: 31,
          fontWeight: 700,
          color: "#2347C5",
        }}
      >
        RAON
      </div>
      <div
        style={{
          display: "flex",
          fontSize: 78,
          lineHeight: 1.02,
          maxWidth: 900,
          fontWeight: 700,
          marginTop: 82,
        }}
      >
        ¿Te llegó un mail o un mensaje raro?
      </div>
      <div style={{ display: "flex", fontSize: 32, marginTop: 28 }}>
        Analizalo en tu navegador.
      </div>
      <div
        style={{
          display: "flex",
          marginTop: 72,
          width: 160,
          height: 8,
          background: "#2347C5",
        }}
      />
    </div>,
    size,
  );
}
