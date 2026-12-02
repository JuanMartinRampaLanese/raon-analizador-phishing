export const MAX_ARCHIVO = 25 * 1024 * 1024;
export const MAX_TEXTO = 2 * 1024 * 1024;

export const erroresEntrada = {
  muy_grande:
    "El mensaje es muy grande para analizarlo acá. Escribinos por WhatsApp.",
  vacio: "Pegá un mensaje o subí un mail para analizarlo.",
  archivo_invalido:
    "No pudimos leer el archivo como un mail. ¿Es un .eml o .msg?",
} as const;

export function nombreDeMail(nombre: string): boolean {
  return /\.(?:eml|msg)$/iu.test(nombre);
}

export class ErrorEntrada extends Error {
  constructor(public readonly codigo: keyof typeof erroresEntrada) {
    super(erroresEntrada[codigo]);
  }
}
