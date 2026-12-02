import type { Peso } from "../modelo";
import type { CodigoSenal } from "./index";

type Regla = {
  peso: Peso | `${Peso} / ${Peso}` | `${Peso} / ${Peso} / ${Peso}`;
  regla: string;
};

export const reglas = {
  "remitente.dominio_inexistente": {
    peso: "alta",
    regla:
      "`dominios[organizacional].existe` es `{ ok: true, valor: false }`. «El dominio del remitente no existe: el mail tiene un remitente inventado.»",
  },
  "remitente.caracteres_enganosos": {
    peso: "alta",
    regla: "`esParecido` da `caracteres_enganosos`.",
  },
  "remitente.parecido_a_marca": {
    peso: "alta",
    regla:
      "`esParecido` da otro tipo. `datos`: `marca`, `tipo`. «{dominio} se parece a {marca}, pero no es de {marca}.»",
  },
  "remitente.nombre_con_otra_direccion": {
    peso: "alta / media",
    regla:
      "El nombre visible contiene una dirección de mail cuyo organizacional es distinto del del remitente. **alta** si ese dominio es oficial de una marca; **media** si no. No aplica si el nombre contiene ` via ` o ` vía ` (listas de correo).",
  },
  "remitente.marca_desde_casilla_gratuita": {
    peso: "alta",
    regla:
      "Hay `marcaReclamada` por el nombre visible o el asunto y el remitente es casilla gratuita.",
  },
  "remitente.marca_no_oficial": {
    peso: "media",
    regla:
      "`marcaReclamada` salió del **nombre visible** y el organizacional del remitente no es oficial de esa marca. No se emite si ya salió `remitente.caracteres_enganosos`, `remitente.parecido_a_marca`, `remitente.nombre_con_otra_direccion` o `remitente.marca_desde_casilla_gratuita`.",
  },
  "remitente.responder_a_otro": {
    peso: "alta / media",
    regla:
      "Algún `Reply-To` tiene organizacional distinto del remitente. **alta** si el `Reply-To` es casilla gratuita y el remitente no; **media** si no. «Si respondés, tu respuesta va a {dominio}, no a quien dice mandarlo.»",
  },
  "remitente.dominio_reciente": {
    peso: "alta / media",
    regla:
      "Con `registrado` conocido: **alta** si tiene menos de 7 días a la fecha `ahora`; **media** si tiene menos de 30. `datos.dias`.",
  },
  "autenticacion.falla": {
    peso: "alta",
    regla:
      "`dmarc=fail` o `compauth=fail`. «El servidor que recibió el mail detectó que el remitente está falsificado.»",
  },
  "autenticacion.no_verificado": {
    peso: "media",
    regla:
      "DMARC ausente, `none`, `temperror` o `permerror`; `spf` es `fail` o `softfail`; y `dkim` no es `pass`.",
  },
  "enlace.esquema_peligroso": {
    peso: "alta",
    regla: "Esquema `javascript:`, `data:` o `file:`.",
  },
  "enlace.texto_enganoso": {
    peso: "alta / media",
    regla:
      "El texto visible contiene una URL o un dominio reconocible (sección 6.5) cuyo organizacional es distinto del del `href`. **No se emite** si el `href` es de un redirector de envío (sección 7). **media** si `remitenteVerificado` y el dominio del texto visible es el del remitente (newsletter propia con seguimiento); si no, **alta**. «El enlace muestra {visible} pero te lleva a {destino}.»",
  },
  "enlace.caracteres_enganosos": {
    peso: "alta",
    regla: "`esParecido` da `caracteres_enganosos`.",
  },
  "enlace.parecido_a_marca": {
    peso: "alta",
    regla: "`esParecido` da otro tipo.",
  },
  "enlace.usuario_en_direccion": {
    peso: "alta",
    regla:
      "La URL tiene usuario antes del host (`https://www.itau.com.uy@login.example/`). «Lo que está antes de la @ no importa: el enlace va a {host}.»",
  },
  "enlace.archivo_peligroso": {
    peso: "alta / media",
    regla:
      "La ruta termina en una extensión de `ejecutables`, `macros` o `paginas` → **alta**; de `comprimidos` → **media**.",
  },
  "enlace.marca_no_oficial": {
    peso: "alta / media",
    regla:
      "Hay `marcaReclamada`, **no** `remitenteOficialVerificado`, y el organizacional del enlace no es oficial de esa marca, ni es un redirector de envío, ni es una plataforma de esa misma marca (sección 7: esas ya disparan `enlace.plataforma_gratuita`). Los acortadores **sí** cuentan. **alta** si `flags.credenciales`, `flags.pago`, `flags.transferencia` o `flags.urgencia`; si no, **media**. «Dice ser de {marca}, pero el enlace no lleva a {sitioOficial}.»",
  },
  "enlace.ip": {
    peso: "media",
    regla: "El host es una dirección IP.",
  },
  "enlace.acortado": {
    peso: "media",
    regla: "El host es un acortador. «No se puede ver a dónde lleva.»",
  },
  "enlace.plataforma_gratuita": {
    peso: "media",
    regla:
      "El host (y la ruta, si el patrón la tiene) coincide con una plataforma de la sección 7. «Es una página que cualquiera puede crear gratis en {plataforma}.»",
  },
  "enlace.terminacion_enganosa": {
    peso: "media",
    regla:
      "La terminación es `.zip` o `.mov`. «Parece un archivo, pero es una página web.»",
  },
  "enlace.dominio_reciente": {
    peso: "alta / media",
    regla:
      "Igual que `remitente.dominio_reciente`, para el organizacional del enlace.",
  },
  "enlace.sin_cifrar": {
    peso: "baja",
    regla: "Esquema `http:` y `flags.credenciales`.",
  },
  "adjunto.ejecutable": {
    peso: "alta",
    regla:
      "La última extensión está en `ejecutables`, o la firma es `exe` o `elf`. «{nombre} es un programa. Si lo abrís, se ejecuta en tu computadora.»",
  },
  "adjunto.nombre_enganoso": {
    peso: "alta",
    regla:
      "El nombre tiene el carácter de dirección derecha a izquierda (U+202E); o dos extensiones o más y la última es de `ejecutables`, `macros` o `paginas`; o 5 espacios o puntos seguidos antes de la extensión.",
  },
  "adjunto.disfrazado": {
    peso: "alta",
    regla:
      "La extensión está en `documentos` y la firma es `exe`, `elf`, `zip`, `rar`, `7z` u `ole`. (Un `.docx`, `.xlsx` o `.pptx` con firma `zip` es normal: no cuenta.)",
  },
  "adjunto.macros": {
    peso: "alta",
    regla:
      'La última extensión está en `macros`. «Puede traer macros: si te pide "Habilitar contenido", no lo hagas.»',
  },
  "adjunto.pagina_web": {
    peso: "alta",
    regla:
      "La extensión está en `paginas`; o es `.svg` y `activo` tiene `script`, `formulario` o `redireccion`. «Es una página web disfrazada de archivo: al abrirla te puede pedir la contraseña.»",
  },
  "adjunto.comprimido_con_peligro": {
    peso: "alta",
    regla:
      "`zip.peligrosos` no está vacío. Se revisan los nombres del directorio central y los encabezados locales, incluidos los que quedan fuera de los 500 nombres que se muestran. Evidencia: esos nombres.",
  },
  "adjunto.comprimido_cifrado": {
    peso: "alta / media",
    regla:
      "`zip.cifrado`. **alta** si el texto menciona `contrasena`, `clave` o `password`; si no, **media**. «Viene con contraseña para que el antivirus no pueda revisarlo.»",
  },
  "adjunto.svg": {
    peso: "media",
    regla: "`.svg` sin nada activo.",
  },
  "adjunto.comprimido_irregular": {
    peso: "media",
    regla:
      "ZIP (por extensión o por firma, salvo los documentos de Office) con `zip.error` y sin `adjunto.comprimido_con_peligro`.",
  },
  "adjunto.comprimido": {
    peso: "baja",
    regla:
      "Comprimido (extensión de `comprimidos`, o firma `zip`, `rar`, `7z` o `gzip` salvo los documentos de Office) que no disparó ninguna de las anteriores. Incluye RAR y 7z, que no se abren.",
  },
  "contenido.formulario": {
    peso: "alta",
    regla:
      "El HTML del cuerpo tiene `<form>` o un campo de contraseña. «Los bancos y servicios nunca te piden datos en un formulario dentro del mail.»",
  },
  "contenido.pedido_de_dinero_urgente": {
    peso: "alta",
    regla:
      "(`flags.transferencia` o `flags.cambio_de_cuenta`) y (`flags.urgencia` o `flags.secreto`), y no `remitenteOficialVerificado`. Un «pagá» o una factura que «vence hoy» no alcanzan: tiene que pedir mover plata. «Pide plata con apuro o en secreto: así es el fraude del jefe o del proveedor falso.»",
  },
  "contenido.cambio_de_cuenta": {
    peso: "media",
    regla:
      "`flags.cambio_de_cuenta` sin la anterior. Qué hacer: «Confirmalo llamando a un número que ya tengas, no al que viene en el mail.»",
  },
  "contenido.pide_credenciales": {
    peso: "alta / media / baja",
    regla:
      "`flags.credenciales`. Con enlaces o formulario: **alta** si `flags.urgencia`, **media** si no. Sin enlaces ni formulario: **baja**. No se emite si `remitenteOficialVerificado` y todos los enlaces son de dominios oficiales de esa marca.",
  },
  "contenido.pide_pago": {
    peso: "baja",
    regla:
      "`flags.pago` o `flags.transferencia`, sin `cambio_de_cuenta` ni `pedido_de_dinero_urgente`.",
  },
  "contenido.cobro_con_gancho": {
    peso: "media",
    regla:
      "`flags.gancho` y `flags.pago` y `hayEnlaces`, y no `remitenteVerificado`. Se emite además de `contenido.pide_pago` y `contenido.gancho`. «Te pide pagar desde un enlace con una excusa típica de estafa: un paquete retenido, una multa, un premio.» Qué hacer: «No pagues desde el enlace. Entrá al sitio de la empresa escribiéndolo a mano o llamá a un número que ya tengas.» Es el SMS del paquete retenido cuando no nombra a la empresa.",
  },
  "contenido.caracteres_invisibles": {
    peso: "media",
    regla:
      "3 o más caracteres invisibles **entre dos letras** (no cuentan los que están entre espacios, como el relleno de los newsletters). «Tiene letras invisibles metidas en las palabras para engañar a los filtros.»",
  },
  "contenido.lectura_parcial": {
    peso: "media",
    regla:
      "`avisos` incluye `lectura_parcial`: el mail pasó algún límite de lectura (encabezados de más de 256 KB, demasiadas partes o capas) y no se pudo leer entero. «El mail está armado de una forma rara y no lo pudimos leer entero. Así se esquivan los filtros.» Un mail normal nunca llega a esos límites.",
  },
  "contenido.urgencia": {
    peso: "baja",
    regla: "`flags.urgencia`.",
  },
  "contenido.gancho": {
    peso: "baja",
    regla: "`flags.gancho`.",
  },
  "contenido.secreto": {
    peso: "baja",
    regla: "`flags.secreto`.",
  },
  "contenido.saludo_generico": {
    peso: "baja",
    regla: "`flags.saludo_generico`.",
  },
  "adjunto.qr": {
    peso: "media",
    regla:
      "Se detectó un código QR con un enlace durante el análisis en el navegador. Si el remitente pasó DMARC y todos los destinos pertenecen a su dominio organizacional o son oficiales de la marca reclamada, se omite la señal. Los QR sin enlace se listan en «El mensaje».",
  },
} satisfies Record<CodigoSenal, Regla>;
