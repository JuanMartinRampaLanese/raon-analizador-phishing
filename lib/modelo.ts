export type Peso = "alta" | "media" | "baja";
export type Categoria =
  "remitente" | "autenticacion" | "enlaces" | "adjuntos" | "contenido";
export type Veredicto = "peligroso" | "sospechoso" | "sin_senales";
export type TipoEntrada = "mail_completo" | "texto";
export type FaltaDato = "remitente" | "autenticacion" | "antiguedad";
export type MotivoFallo = "timeout" | "error";
export type Resultado<T> =
  { ok: true; valor: T } | { ok: false; motivo: MotivoFallo };
export interface Senal {
  codigo: string;
  categoria: Categoria;
  peso: Peso;
  titulo: string;
  explicacion: string;
  evidencia: string[];
  queHacer?: string;
  datos: Record<string, string | number | boolean | null>;
}
export interface Remitente {
  nombre: string | null;
  direccion: string | null;
  dominio: string | null;
  organizacional: string | null;
  casillaGratuita: boolean;
}
export interface Enlace {
  href: string;
  hrefOriginal: string | null;
  textoVisible: string | null;
  host: string | null;
  organizacional: string | null;
  origen: "html" | "texto" | "formulario" | "qr";
}
export type Firma =
  | "exe"
  | "elf"
  | "zip"
  | "rar"
  | "7z"
  | "gzip"
  | "ole"
  | "pdf"
  | "png"
  | "jpeg"
  | "gif"
  | "iso"
  | "desconocida";
export interface Adjunto {
  nombre: string | null;
  extensiones: string[];
  tipoDeclarado: string;
  tamano: number;
  sha256: string;
  firma: Firma;
  zip?: {
    cifrado: boolean;
    archivos: string[];
    peligrosos: string[];
    truncado: boolean;
    error: string | null;
  };
  activo?: { script: boolean; formulario: boolean; redireccion: boolean };
}
export interface Autenticacion {
  servidor: string | null;
  spf: string | null;
  dkim: string | null;
  dmarc: string | null;
  compauth: string | null;
}
export interface MensajeLeido {
  tipo: TipoEntrada;
  remitente: Remitente | null;
  responderA: Remitente[];
  returnPath: string | null;
  asunto: string | null;
  fecha: string | null;
  autenticacion: Autenticacion | null;
  texto: string;
  remitenteManual?: string;
  enlaces: Enlace[];
  adjuntos: Adjunto[];
  codigosQr?: {
    destinos: Pick<Enlace, "href" | "organizacional">[];
    sinEnlace: string[];
  };
  html: { formularios: number; campoClave: boolean } | null;
  evidenciaFormulario?: string[];
  avisos: string[];
}
export interface DatosDominio {
  existe: Resultado<boolean>;
  registrado: Resultado<string | null> | null;
}
export interface Informe {
  version: 1;
  tipo: TipoEntrada;
  fecha: string;
  veredicto: Veredicto;
  resumen: string;
  marcaReclamada: { id: string; nombre: string; sitioOficial: string } | null;
  remitenteVerificado: boolean;
  senales: Senal[];
  faltan: FaltaDato[];
  notas: string[];
  mensaje: Pick<
    MensajeLeido,
    | "remitente"
    | "responderA"
    | "returnPath"
    | "asunto"
    | "fecha"
    | "autenticacion"
    | "enlaces"
    | "adjuntos"
  >;
  dominios: Record<string, DatosDominio>;
  duracionMs: number;
}
