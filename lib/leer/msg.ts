import MsgReader from "@kenjiuno/msgreader";
import PostalMime, { type Email, type PostalMimeOptions } from "postal-mime";
import { ErrorEntrada } from "./entrada";

// El paquete CommonJS expone el constructor en default en Node ESM.
const LectorMsg =
  (MsgReader as typeof MsgReader & { default?: typeof MsgReader }).default ??
  MsgReader;

export async function leerMsg(datos: Uint8Array, limites: PostalMimeOptions) {
  try {
    const lector = new LectorMsg(
      new DataView(datos.buffer, datos.byteOffset, datos.byteLength),
    );
    const campos = lector.getFileData();
    if (
      campos.error ||
      campos.dataType !== "msg" ||
      (campos.messageClass && !/^IPM\.Note(?:\.|$)/iu.test(campos.messageClass))
    ) {
      throw new ErrorEntrada("archivo_invalido");
    }
    if (
      ![
        campos.headers,
        campos.subject,
        campos.body,
        campos.html,
        campos.bodyHtml,
        campos.senderEmail,
        campos.senderSmtpAddress,
        campos.attachments?.length,
      ].some(Boolean)
    ) {
      throw new ErrorEntrada("archivo_invalido");
    }

    const encabezados = (campos.headers ?? "").split(/\r?\n\r?\n/u, 1)[0];
    let email: Email = { headers: [], attachments: [], headerLines: [] };
    let parcial = false;
    if (encabezados) {
      try {
        email = await PostalMime.parse(encabezados + "\r\n\r\n", limites);
      } catch {
        parcial = true;
      }
    }
    if (
      !email.from &&
      (campos.senderName || campos.senderSmtpAddress || campos.senderEmail)
    ) {
      email.from = {
        name: campos.senderName ?? "",
        address: campos.senderSmtpAddress ?? campos.senderEmail ?? "",
      };
    }
    email.subject ??= campos.subject;
    email.date ??= campos.clientSubmitTime ?? campos.messageDeliveryTime;

    const adjuntos = campos.attachments ?? [];
    for (const campo of adjuntos.slice(0, 50)) {
      try {
        const adjunto = lector.getAttachment(campo);
        email.attachments.push({
          filename: campo.fileName || adjunto.fileName || null,
          mimeType:
            campo.attachMimeTag ||
            (campo.innerMsgContent
              ? "application/vnd.ms-outlook"
              : "application/octet-stream"),
          disposition: null,
          content: adjunto.content,
        });
      } catch {
        parcial = true;
      }
    }
    const html =
      campos.bodyHtml ||
      (campos.html?.length
        ? decodificarHtml(campos.html, campos.internetCodepage)
        : undefined);
    return {
      email,
      parcial,
      html,
      texto: campos.body || undefined,
      adjuntosTruncados: adjuntos.length > 50,
    };
  } catch {
    throw new ErrorEntrada("archivo_invalido");
  }
}

function decodificarHtml(bytes: Uint8Array, codepage?: number): string {
  const codificacion =
    codepage === 1200
      ? "utf-16le"
      : codepage === 1201
        ? "utf-16be"
        : codepage && codepage !== 65001
          ? "windows-" + codepage
          : "utf-8";
  try {
    return new TextDecoder(codificacion).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}
