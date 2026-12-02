import { strFromU8, unzipSync } from "fflate";
import type { Attachment } from "postal-mime";
import { extensionPeligrosa, paginas } from "../listas";
import type { Adjunto, Firma } from "../modelo";

const firmas: [Firma, number[]][] = [
  ["exe", [0x4d, 0x5a]],
  ["elf", [0x7f, 0x45, 0x4c, 0x46]],
  ["zip", [0x50, 0x4b, 3, 4]],
  ["rar", [0x52, 0x61, 0x72, 0x21]],
  ["7z", [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]],
  ["gzip", [0x1f, 0x8b]],
  ["ole", [0xd0, 0xcf, 0x11, 0xe0]],
  ["pdf", [0x25, 0x50, 0x44, 0x46]],
  ["png", [0x89, 0x50, 0x4e, 0x47]],
  ["jpeg", [0xff, 0xd8, 0xff]],
  ["gif", [0x47, 0x49, 0x46, 0x38]],
];

export function extensionesDe(nombre: string): string[] {
  const base = nombre.split(/[/\\]/u).at(-1) ?? "";
  return base.toLowerCase().match(/\.[a-z\d][a-z\d-]*(?=\.|$)/gu) ?? [];
}

export function firmaDe(bytes: Uint8Array): Firma {
  return (
    firmas.find(([, firma]) =>
      firma.every((byte, i) => bytes[i] === byte),
    )?.[0] ??
    (new TextDecoder().decode(bytes.subarray(32769, 32774)) === "CD001"
      ? "iso"
      : "desconocida")
  );
}

function validarDirectorio(bytes: Uint8Array) {
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const limite = Math.max(0, bytes.length - 65557);
  let fin = bytes.length - 22;
  while (
    fin >= limite &&
    !(
      vista.getUint32(fin, true) === 0x06054b50 &&
      fin + 22 + vista.getUint16(fin + 20, true) === bytes.length
    )
  )
    fin--;
  if (fin < limite) throw new Error("No se encontró el directorio ZIP.");
  let cantidad = vista.getUint16(fin + 10, true);
  let tamano = vista.getUint32(fin + 12, true);
  let cursor = vista.getUint32(fin + 16, true);
  const localizador = fin - 20;
  const zip64 =
    localizador >= 0 && vista.getUint32(localizador, true) === 0x07064b50;
  if (
    vista.getUint32(fin + 4, true) !== 0 ||
    vista.getUint16(fin + 8, true) !== cantidad
  )
    throw new Error("Directorio ZIP dividido o inconsistente.");

  let finDirectorio = fin;
  if (
    zip64 ||
    cantidad === 0xffff ||
    tamano === 0xffffffff ||
    cursor === 0xffffffff
  ) {
    if (
      !zip64 ||
      vista.getUint32(localizador + 4, true) !== 0 ||
      vista.getUint32(localizador + 16, true) !== 1
    )
      throw new Error("Directorio ZIP64 incompleto.");
    const inicio64 = Number(vista.getBigUint64(localizador + 8, true));
    if (
      inicio64 + 56 > localizador ||
      vista.getUint32(inicio64, true) !== 0x06064b50 ||
      vista.getBigUint64(inicio64 + 4, true) !==
        BigInt(localizador - inicio64 - 12) ||
      vista.getBigUint64(inicio64 + 16, true) !== 0n ||
      vista.getBigUint64(inicio64 + 24, true) !==
        vista.getBigUint64(inicio64 + 32, true)
    )
      throw new Error("Directorio ZIP64 inválido.");
    cantidad = Number(vista.getBigUint64(inicio64 + 32, true));
    tamano = Number(vista.getBigUint64(inicio64 + 40, true));
    cursor = Number(vista.getBigUint64(inicio64 + 48, true));
    finDirectorio = inicio64;
  }
  if (
    cursor + tamano !== finDirectorio ||
    cantidad > Math.floor(tamano / 46) ||
    (cantidad === 0 && cursor !== 0)
  )
    throw new Error("Directorio ZIP inválido.");
  const inicioDirectorio = cursor;
  const datosLocales = new Map<number, number>();
  let cifrado = false;
  for (let i = 0; i < cantidad; i++) {
    if (
      cursor + 46 > finDirectorio ||
      vista.getUint32(cursor, true) !== 0x02014b50
    )
      throw new Error("Entrada ZIP inválida.");
    cifrado ||= (vista.getUint16(cursor + 8, true) & 1) !== 0;
    const largoNombre = vista.getUint16(cursor + 28, true);
    const inicioNombre = cursor + 46;
    const inicioExtra = inicioNombre + largoNombre;
    const finExtra = inicioExtra + vista.getUint16(cursor + 30, true);
    const siguiente = finExtra + vista.getUint16(cursor + 32, true);
    if (siguiente > finDirectorio) throw new Error("Entrada ZIP truncada.");

    let local = vista.getUint32(cursor + 42, true);
    let comprimido = vista.getUint32(cursor + 20, true);
    if (local === 0xffffffff || comprimido === 0xffffffff) {
      for (let extra = inicioExtra; extra + 4 <= finExtra;) {
        const finCampo = extra + 4 + vista.getUint16(extra + 2, true);
        if (finCampo > finExtra) break;
        if (vista.getUint16(extra, true) === 1) {
          const tieneComprimido = comprimido === 0xffffffff;
          let campo =
            extra +
            4 +
            8 * Number(vista.getUint32(cursor + 24, true) === 0xffffffff);
          if (tieneComprimido && campo + 8 <= finCampo)
            comprimido = Number(vista.getBigUint64(campo, true));
          if (tieneComprimido) campo += 8;
          if (local === 0xffffffff && campo + 8 <= finCampo)
            local = Number(vista.getBigUint64(campo, true));
          break;
        }
        extra = finCampo;
      }
    }
    if (
      local + 30 + largoNombre > inicioDirectorio ||
      vista.getUint32(local, true) !== 0x04034b50 ||
      vista.getUint16(local + 26, true) !== largoNombre ||
      !bytes
        .subarray(inicioNombre, inicioExtra)
        .every((valor, j) => valor === bytes[local + 30 + j])
    )
      throw new Error("El nombre ZIP no coincide con el encabezado local.");
    const finDatos =
      local + 30 + largoNombre + vista.getUint16(local + 28, true) + comprimido;
    if (finDatos > inicioDirectorio) throw new Error("Datos ZIP truncados.");
    datosLocales.set(local, finDatos);
    cursor = siguiente;
  }
  if (cursor !== finDirectorio) throw new Error("Directorio ZIP incompleto.");
  // fflate debe empezar por el mismo registro validado, aunque el comentario contenga su firma.
  return { cifrado, finArchivo: fin + 22, inicioDirectorio, datosLocales };
}

function recorrerLocales(
  bytes: Uint8Array,
  registrar: (nombre: string) => void,
  directorio?: ReturnType<typeof validarDirectorio>,
): boolean {
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fin = directorio?.inicioDirectorio ?? bytes.length;
  let cantidad = 0;
  let truncado = false;
  for (let inicio = bytes.indexOf(0x50); inicio >= 0 && inicio + 30 <= fin;) {
    let siguiente = inicio + 1;
    if (vista.getUint32(inicio, true) === 0x04034b50) {
      if (++cantidad > 5000) return true;
      const largo = vista.getUint16(inicio + 26, true);
      const inicioNombre = inicio + 30;
      const finNombre = inicioNombre + largo;
      if (largo && finNombre + vista.getUint16(inicio + 28, true) <= fin) {
        if (largo <= 1024) {
          const nombre = bytes.subarray(inicioNombre, finNombre);
          try {
            registrar(
              strFromU8(nombre, !(vista.getUint16(inicio + 6, true) & 0x0800)),
            );
          } catch {
            registrar(strFromU8(nombre, true));
          }
        } else if (!directorio?.datosLocales.has(inicio)) {
          truncado = true;
        }
      }
      // Solo saltamos contenido cuando el directorio ya corroboró su intervalo.
      siguiente = directorio?.datosLocales.get(inicio) ?? siguiente;
    }
    inicio = bytes.indexOf(0x50, siguiente);
  }
  return truncado;
}

function leerZip(bytes: Uint8Array): NonNullable<Adjunto["zip"]> {
  const archivos: string[] = [];
  const peligrosos = new Set<string>();
  const registrar = (nombre: string) => {
    if (
      peligrosos.size < 20 &&
      extensionPeligrosa(extensionesDe(nombre).at(-1) ?? "")
    )
      peligrosos.add(nombre);
  };
  let truncado = false;
  let cifrado = false;
  let error: string | null = null;
  let directorio: ReturnType<typeof validarDirectorio> | undefined;
  try {
    directorio = validarDirectorio(bytes);
    cifrado = directorio.cifrado;
    unzipSync(bytes.subarray(0, directorio.finArchivo), {
      filter(info) {
        if (archivos.length < 500) archivos.push(info.name);
        else truncado = true;
        registrar(info.name);
        return false;
      },
    });
  } catch {
    error = "No pudimos leer el directorio del ZIP.";
  }
  const localesTruncados = recorrerLocales(bytes, registrar, directorio);
  return {
    cifrado,
    archivos,
    peligrosos: [...peligrosos],
    truncado: truncado || localesTruncados,
    error,
  };
}

export async function leerAdjunto(archivo: Attachment): Promise<Adjunto> {
  const contenido = archivo.content;
  if (typeof contenido === "string")
    throw new Error("Se esperaban bytes del adjunto.");
  const bytes =
    contenido instanceof Uint8Array ? contenido : new Uint8Array(contenido);
  const buffer =
    bytes.buffer instanceof ArrayBuffer
      ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      : new Uint8Array(bytes);
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  const extensiones = extensionesDe(archivo.filename ?? "");
  const ultima = extensiones.at(-1) ?? "";
  const firma = firmaDe(bytes);
  const adjunto: Adjunto = {
    nombre: archivo.filename,
    extensiones,
    tipoDeclarado: archivo.mimeType,
    tamano: bytes.byteLength,
    sha256: Array.from(new Uint8Array(hash), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join(""),
    firma,
  };
  if (ultima === ".zip" || firma === "zip") adjunto.zip = leerZip(bytes);
  if (ultima === ".svg" || paginas.has(ultima)) {
    const texto = new TextDecoder().decode(bytes.subarray(0, 2 * 1024 * 1024));
    adjunto.activo = {
      script: /<script\b|\bon[a-z]+\s*=|<foreignobject\b|\batob\s*\(/iu.test(
        texto,
      ),
      formulario: /<form\b/iu.test(texto),
      redireccion:
        /<meta\b[^>]*\bhttp-equiv\s*=\s*["']?refresh\b|\b(?:window\s*\.\s*location|location\s*\.\s*href)\b/iu.test(
          texto,
        ),
    };
  }
  return adjunto;
}
