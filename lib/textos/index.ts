import type { Veredicto } from "../modelo";

export const textosSenales = {
  "remitente.dominio_inexistente": [
    "El dominio del remitente no existe",
    "La consulta indicó que {dominio} no existe.",
    "Confirmá quién lo mandó por otro canal.",
  ],
  "remitente.caracteres_enganosos": [
    "El remitente usa caracteres engañosos",
    "El dominio {dominio} usa letras de otros alfabetos que se pueden confundir.",
    "Revisá la dirección por un canal conocido.",
  ],
  "remitente.parecido_a_marca": [
    "El dominio del remitente imita a una marca",
    "{dominio} se parece al dominio de {marca}.",
    "Entrá al sitio oficial escribiendo la dirección a mano.",
  ],
  "remitente.nombre_con_otra_direccion": [
    "El nombre visible muestra otra dirección",
    "La dirección en el nombre visible pertenece a un dominio distinto del remitente.",
    "Revisá la dirección real antes de responder.",
  ],
  "remitente.marca_desde_casilla_gratuita": [
    "El mensaje usa una casilla gratuita",
    "El mensaje dice ser de {marca} y se envió desde una casilla gratuita.",
    "Contactá a la marca por su canal oficial.",
  ],
  "remitente.marca_no_oficial": [
    "El remitente usa un dominio ajeno a la marca",
    "El nombre dice ser de {marca} y la dirección usa {dominio}.",
    "Contactá a la marca por su canal oficial.",
  ],
  "remitente.responder_a_otro": [
    "La respuesta va a otro dominio",
    "Si respondés, tu respuesta va a {dominio}.",
    "Escribí por un canal que ya conozcas.",
  ],
  "remitente.dominio_reciente": [
    "El dominio del remitente es reciente",
    "{dominio} se registró hace {dias} días.",
    "Confirmá quién lo mandó por otro canal.",
  ],
  "autenticacion.falla": [
    "Falló una verificación del remitente",
    "Según los encabezados, el servidor receptor detectó una falla de autenticación.",
    "Confirmá quién lo mandó por otro canal.",
  ],
  "autenticacion.no_verificado": [
    "La autenticación quedó sin confirmar",
    "Los encabezados indican que SPF falló y DKIM no confirmó el origen.",
    "Confirmá quién lo mandó por otro canal.",
  ],
  "enlace.esquema_peligroso": [
    "El enlace puede abrir código o archivos",
    "El tipo de enlace permite abrir código, datos o archivos.",
    "Evitá abrirlo.",
  ],
  "enlace.texto_enganoso": [
    "El enlace no va a donde dice",
    "El enlace muestra {visible} pero te lleva a {destino}.",
    "Entrá al sitio oficial escribiendo la dirección a mano.",
  ],
  "enlace.caracteres_enganosos": [
    "El enlace usa caracteres engañosos",
    "El dominio {dominio} usa letras de otros alfabetos que se pueden confundir.",
    "Entrá al sitio oficial escribiendo la dirección a mano.",
  ],
  "enlace.parecido_a_marca": [
    "El enlace imita a una marca",
    "{dominio} se parece al dominio de {marca}.",
    "Entrá al sitio oficial escribiendo la dirección a mano.",
  ],
  "enlace.usuario_en_direccion": [
    "El enlace oculta el destino después de la arroba",
    "El destino del enlace es {host}, que aparece después de la arroba.",
    "Evitá abrirlo.",
  ],
  "enlace.archivo_peligroso": [
    "El enlace apunta a un tipo de archivo riesgoso",
    "La extensión del enlace corresponde a un formato que puede contener código.",
    "Evitá descargarlo.",
  ],
  "enlace.marca_no_oficial": [
    "El enlace apunta fuera del sitio oficial",
    "Dice ser de {marca}, cuyo sitio oficial es {sitioOficial}.",
    "Escribí el sitio oficial a mano.",
  ],
  "enlace.ip": [
    "El enlace apunta a una dirección IP",
    "El destino del enlace es la dirección IP {host}.",
    "Confirmá el destino por otro canal.",
  ],
  "enlace.acortado": [
    "El enlace oculta el destino",
    "Se usó un acortador y el destino queda oculto.",
    "Pedí la dirección por un canal que ya conozcas.",
  ],
  "enlace.plataforma_gratuita": [
    "El enlace usa una plataforma abierta",
    "Cualquiera puede publicar una página en {plataforma}.",
    "Confirmá quién publicó la página por otro canal.",
  ],
  "enlace.terminacion_enganosa": [
    "El dominio parece un archivo",
    "La terminación del dominio se puede confundir con la extensión de un archivo.",
    "Evitá abrirlo.",
  ],
  "enlace.dominio_reciente": [
    "El dominio del enlace es reciente",
    "{dominio} se registró hace {dias} días.",
    "Confirmá el destino por otro canal.",
  ],
  "enlace.sin_cifrar": [
    "El enlace usa una conexión sin cifrar",
    "El mensaje pide datos y el enlace usa HTTP.",
    "Evitá poner tus datos.",
  ],
  "adjunto.ejecutable": [
    "El adjunto puede ejecutar código",
    "{nombre} tiene el formato o la extensión de un programa.",
    "Evitá abrirlo.",
  ],
  "adjunto.nombre_enganoso": [
    "El nombre del adjunto oculta el tipo de archivo",
    "El nombre {nombre} puede ocultar su extensión real.",
    "Evitá abrirlo.",
  ],
  "adjunto.disfrazado": [
    "El adjunto tiene un formato distinto",
    "El contenido de {nombre} corresponde a otro formato.",
    "Pedí el archivo por un canal que ya conozcas.",
  ],
  "adjunto.macros": [
    "El adjunto puede tener macros",
    "El formato de {nombre} permite incluir macros.",
    "Evitá habilitar contenido.",
  ],
  "adjunto.pagina_web": [
    "El adjunto contiene una página web",
    "{nombre} puede mostrar formularios o ejecutar código al abrirlo.",
    "Evitá abrirlo.",
  ],
  "adjunto.comprimido_con_peligro": [
    "El ZIP contiene archivos que pueden ejecutar código",
    "Dentro de {nombre} hay archivos de un tipo que puede ejecutar código.",
    "Evitá abrirlos.",
  ],
  "adjunto.comprimido_cifrado": [
    "El comprimido está cifrado",
    "El cifrado limita la revisión del contenido de {nombre}.",
    "Confirmá el envío por otro canal.",
  ],
  "adjunto.svg": [
    "El adjunto es una imagen SVG",
    "El formato SVG puede incluir enlaces y contenido activo.",
    "Confirmá el envío antes de abrirlo.",
  ],
  "adjunto.qr": [
    "Tiene un código QR",
    "Tiene un código QR: se usan para que abras el enlace en el celular, donde es más difícil ver la dirección.",
    "Si necesitás entrar, escribí la dirección oficial a mano.",
  ],
  "adjunto.comprimido_irregular": [
    "El adjunto es un ZIP irregular",
    "No lo pudimos abrir para revisarlo: está armado de una forma rara, y distintos programas pueden mostrar distinto contenido. Así se esconden programas.",
    "No lo abras. Pedí que te lo manden de otra forma.",
  ],
  "adjunto.comprimido": [
    "El adjunto es un archivo comprimido",
    "La revisión se limita a los metadatos de {nombre}.",
    "Confirmá el envío antes de abrirlo.",
  ],
  "contenido.formulario": [
    "El mail contiene un formulario o un campo de contraseña",
    "El mensaje puede pedirte que ingreses datos dentro del propio mail.",
    "Usá el sitio oficial para ingresar tus datos.",
  ],
  "contenido.pedido_de_dinero_urgente": [
    "Pide plata con apuro o en secreto",
    "Es una forma habitual del fraude del jefe o del proveedor falso.",
    "Llamá a un número que ya tengas antes de hacer el pago.",
  ],
  "contenido.cambio_de_cuenta": [
    "El mensaje indica un cambio de cuenta",
    "Te pide cambiar los datos de una cuenta bancaria.",
    "Confirmalo llamando a un número que ya tengas.",
  ],
  "contenido.pide_credenciales": [
    "El mensaje pide datos de acceso",
    "Te pide claves, datos de acceso o que confirmes tu identidad.",
    "Entrá por tu cuenta al sitio oficial.",
  ],
  "contenido.pide_pago": [
    "El mensaje menciona un pago",
    "El mensaje contiene una solicitud o instrucción de pago.",
    "Confirmá los datos antes de pagar.",
  ],
  "contenido.cobro_con_gancho": [
    "El mensaje pide un pago con una excusa típica",
    "Te pide pagar desde un enlace con una excusa típica de estafa: un paquete retenido, una multa, un premio.",
    "No pagues desde el enlace. Entrá al sitio de la empresa escribiéndolo a mano o llamá a un número que ya tengas.",
  ],
  "contenido.caracteres_invisibles": [
    "Hay caracteres invisibles dentro de palabras",
    "Estos caracteres pueden dificultar que los filtros reconozcan palabras.",
    "Revisá el contexto del mensaje antes de actuar.",
  ],
  "contenido.lectura_parcial": [
    "El mail se pudo leer solo en parte",
    "El mail superó uno de los límites de lectura. Una estructura así puede dificultar la revisión de los filtros.",
    "Confirmá el mensaje por otro canal antes de actuar.",
  ],
  "contenido.urgencia": [
    "El mensaje mete apuro",
    "El texto intenta que actúes rápido.",
    "Tomate tiempo para confirmarlo.",
  ],
  "contenido.gancho": [
    "El mensaje usa un gancho habitual",
    "La frase coincide con una excusa común en mensajes de phishing.",
    "Confirmá el motivo por otro canal.",
  ],
  "contenido.secreto": [
    "El mensaje pide discreción",
    "El pedido de secreto puede dificultar que confirmes el mensaje.",
    "Consultalo por un canal que ya tengas.",
  ],
  "contenido.saludo_generico": [
    "El saludo es genérico",
    "El saludo se dirige a un cliente o usuario sin identificarlo.",
    "Revisá las demás señales antes de actuar.",
  ],
} as const;
export type CodigoSenal = keyof typeof textosSenales;

export const veredictos = {
  peligroso: {
    icono: "✖",
    titulo: "Peligroso",
    resumen: "Es muy probable que sea phishing",
    queHacer: "No hagas clic, no descargues nada y no respondas.",
  },
  sospechoso: {
    icono: "⚠",
    titulo: "Sospechoso",
    resumen: "Tiene señales de phishing",
    queHacer: "Antes de hacer nada, confirmalo por otro canal.",
  },
  sin_senales: {
    icono: "○",
    titulo: "Sin señales claras",
    resumen: "No encontramos señales claras",
    queHacer:
      "Que no encontremos señales no garantiza que sea legítimo. Si te pide plata, contraseñas o datos, confirmalo por otro canal.",
  },
} satisfies Record<
  Veredicto,
  { icono: string; titulo: string; resumen: string; queHacer: string }
>;

export const pasos = [
  "No hagas clic ni abras adjuntos.",
  "Si dice ser de una empresa u organismo, entrá a su sitio escribiendo la dirección a mano o llamá al número que ya tenés.",
  "En Gmail usá «Denunciar phishing» en el menú ⋮. En Outlook elegí «Informar» y después «Informar sobre phishing». Si dice ser de una organización uruguaya, también podés reportarlo a CERTuy por el formulario en gub.uy o por mail a cert@cert.uy.",
  "Cambiá la contraseña desde el sitio oficial y activá la verificación en dos pasos. Si diste datos de tarjeta o del banco, llamá ya a tu banco y escribinos.",
];

export const textosFaltan = {
  remitente: "El remitente. El mensaje no incluye una dirección de origen.",
  autenticacion:
    "La autenticación. El mensaje no tiene resultados de autenticación.",
  antiguedad: "La antigüedad de uno o más dominios.",
};

const fechas = new Intl.DateTimeFormat("es-UY", {
  timeZone: "America/Montevideo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

export function formatearFecha(fecha: Date): string {
  return fechas.format(fecha);
}
