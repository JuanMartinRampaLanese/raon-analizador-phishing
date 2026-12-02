import { firmaDe } from "../leer/adjuntos";

type Dimensiones = { ancho: number; alto: number };

export const MAX_PIXELES = 16_000_000;

function dimensionesJpeg(vista: DataView): Dimensiones | undefined {
  let cursor = 2;
  while (cursor < vista.byteLength && vista.getUint8(cursor) === 0xff) {
    do {
      cursor++;
    } while (cursor < vista.byteLength && vista.getUint8(cursor) === 0xff);
    if (cursor + 3 > vista.byteLength) return;
    const marcador = vista.getUint8(cursor++);
    if (marcador === 0xda || marcador === 0xd9) return;
    const longitud = vista.getUint16(cursor);
    if (longitud < 2 || cursor + longitud > vista.byteLength) return;
    // SOF, excluyendo tablas Huffman, extensión JPG y codificación aritmética.
    if (
      marcador >= 0xc0 &&
      marcador <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marcador)
    ) {
      if (longitud >= 8)
        return {
          ancho: vista.getUint16(cursor + 5),
          alto: vista.getUint16(cursor + 3),
        };
      return;
    }
    cursor += longitud;
  }
}

function dimensionesWebp(vista: DataView): Dimensiones | undefined {
  if (vista.byteLength < 20) return;
  const tipo = vista.getUint32(12);
  const longitud = vista.getUint32(16, true);
  if (longitud > vista.byteLength - 20) return;
  // VP8X usa dos enteros de 24 bits. VP8L empaqueta dos de 14 bits.
  if (tipo === 0x56503858 && longitud >= 10) {
    const entero24 = (i: number) =>
      vista.getUint16(i, true) + vista.getUint8(i + 2) * 65536;
    return { ancho: 1 + entero24(24), alto: 1 + entero24(27) };
  }
  if (tipo === 0x5650384c && longitud >= 5 && vista.getUint8(20) === 0x2f) {
    const campos = vista.getUint32(21, true);
    return {
      ancho: 1 + (campos & 0x3fff),
      alto: 1 + ((campos >>> 14) & 0x3fff),
    };
  }
  if (
    tipo === 0x56503820 &&
    longitud >= 10 &&
    (vista.getUint8(20) & 1) === 0 &&
    vista.getUint8(23) === 0x9d &&
    vista.getUint16(24) === 0x012a
  ) {
    return {
      ancho: vista.getUint16(26, true) & 0x3fff,
      alto: vista.getUint16(28, true) & 0x3fff,
    };
  }
}

export function dimensionesImagen(
  bytes: Uint8Array,
): Dimensiones | "invalida" | undefined {
  const firma = firmaDe(bytes);
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (firma === "png") {
    if (
      bytes.length < 33 ||
      vista.getUint32(4) !== 0x0d0a1a0a ||
      vista.getUint32(8) !== 13 ||
      vista.getUint32(12) !== 0x49484452
    )
      return "invalida";
    return { ancho: vista.getUint32(16), alto: vista.getUint32(20) };
  }
  if (firma === "jpeg") return dimensionesJpeg(vista) ?? "invalida";
  if (firma === "gif") {
    if (bytes.length < 13 || ![0x3761, 0x3961].includes(vista.getUint16(4)))
      return "invalida";
    return { ancho: vista.getUint16(6, true), alto: vista.getUint16(8, true) };
  }
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    if (bytes.length < 26) return "invalida";
    const longitud = vista.getUint32(14, true);
    if (longitud > bytes.length - 14) return "invalida";
    if (longitud === 12)
      return {
        ancho: vista.getUint16(18, true),
        alto: vista.getUint16(20, true),
      };
    if (longitud >= 16)
      return {
        ancho: vista.getInt32(18, true),
        alto: Math.abs(vista.getInt32(22, true)),
      };
    return "invalida";
  }
  if (
    bytes.length >= 12 &&
    vista.getUint32(0) === 0x52494646 &&
    vista.getUint32(8) === 0x57454250
  ) {
    return dimensionesWebp(vista) ?? "invalida";
  }
}
