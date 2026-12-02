# SPEC — Analizador de phishing

> Producto de **RAON** (agencia de automatización, IA y ciberseguridad para pymes, Montevideo). Es el producto 2 de la línea de ciberseguridad. El producto 1 es el chequeo de dominio y correo (`raon-chequeo-dominio`).
> Este archivo es la fuente de verdad. Codex implementa una fase por tarea y marca los ítems al terminar.

---

## 1. Qué es

Una web donde pegás un mail, un SMS o un WhatsApp sospechoso (o subís el mail como archivo `.eml` o `.msg`) y en segundos ves:
- un **veredicto** con ícono y texto: **Peligroso**, **Sospechoso** o **Sin señales claras**;
- **por qué**: cada señal en lenguaje simple, con el fragmento exacto que la disparó (remitente falso, enlaces que no van a donde dicen, adjuntos que son programas, pedidos de plata o de contraseñas con apuro);
- si el mensaje **dice ser de una marca** (BROU, Itaú, DGI, Correo Uruguayo, Microsoft…), cuál es su sitio oficial;
- **qué hacer ahora**, incluido qué hacer si ya hiciste clic;
- un botón para pedir ayuda a RAON por WhatsApp.

**El mensaje se analiza en el navegador de la persona y no se manda a ningún lado.** Lo único que sale del navegador son los nombres de dominio del remitente y de los enlaces (por ejemplo `brou-beneficios.example`), para saber si existen y hace cuánto se registraron. El contenido, las direcciones de mail y los adjuntos no salen nunca.

La herramienta **nunca** abre los enlaces del mensaje, nunca muestra el HTML del mail y nunca abre ni ejecuta los adjuntos (sección 13).

## 2. Para qué lo usa RAON
- **Gancho para personas y pymes:** «¿Te llegó algo raro? Pegalo acá». Más del 40 % de los incidentes que atendió CERTuy en el primer semestre de 2026 fueron phishing: 25,15 % phishing para obtener información y 18,28 % phishing (Estadísticas CERTuy, primer semestre 2026).
- **Demo en reuniones:** se muestra con el ejemplo (`/ejemplo`) o con un mail sospechoso que tenga el cliente.
- **Consola para RAON:** `npm run analizar -- mail.eml` para revisar rápido lo que le reenvía un cliente.
- **Base para más adelante:** el motor es una función pura que recibe un mensaje y devuelve un informe con códigos estables. Sirve para el buzón de reporte de los clientes con abono (roadmap, sección 22).
- Para quién: dueños y empleados de pymes (estudios contables, inmobiliarias) y personas comunes. Sin vocabulario técnico en lo principal; el detalle técnico va en desplegables.

## 3. Stack
- Next.js (versión estable actual, App Router) + TypeScript `strict`
- Tailwind CSS + shadcn/ui (solo los componentes que se usen)
- Zod, Vitest
- `postal-mime` (lee el mail: funciona igual en el navegador y en Node, con tipos de TypeScript y límites configurables)
- `htmlparser2` (lee el HTML del mail sin mostrarlo; funciona en el navegador y en Node)
- `tldts` (dominio registrable con la Public Suffix List: `empresa.com.uy`, no `com.uy`; `getDomainWithoutSuffix` para la etiqueta)
- `punycode` de npm, importado como `punycode/` (no el módulo de Node, que está deprecado), para pasar dominios `xn--` a Unicode
- `fflate` (solo para **listar** los archivos de un ZIP sin descomprimirlos: `unzipSync(datos, { filter(info) { lista.push(info); return false; } })`)
- `ipaddr.js` (clasificar IPs en los enlaces y en la guardia SSRF)
- Servidor (solo `/api/dominios`): `node:dns/promises` y `fetch` de Node para RDAP, con la guardia SSRF. `runtime = 'nodejs'`.
- Fase 3: `@kenjiuno/msgreader` (archivos `.msg` de Outlook) y `zxing-wasm` (códigos QR en imágenes, con el `.wasm` servido desde nuestro propio dominio).
- Versiones en `package.json` con `^` según `package-lock.json`, nunca `latest`. `postal-mime` va con versión exacta porque el lector usa una parte interna (sección 6.2).
- Sin base de datos, sin cookies, sin analítica.
- Vercel.

## 4. Estructura de carpetas

```
app/
  page.tsx                  inicio: formulario y resultado (componente cliente)
  ejemplo/page.tsx          análisis de ejemplo, sin red
  api/dominios/route.ts     existencia y antigüedad de dominios (lo único que corre en el servidor)
lib/
  leer/                     detectar tipo de entrada, leer el mail (postal-mime), HTML, enlaces, adjuntos, ZIP
  listas/                   casillas gratuitas, acortadores, plataformas, redirectores de envío, extensiones
  marcas/                   marcas, dominios oficiales, parecidos, caracteres engañosos
  evaluar/                  un evaluador puro por categoría
  informe/                  armarInforme, veredicto, orden de las señales
  textos/                   textos por código, palabras clave, neutralizar enlaces, fechas es-UY
  consultas/                lo único que toca la red: DNS, RDAP y guardia SSRF (servidor y consola)
  servicio/                 obtenerDatosDominios: caché, límite de pedidos y tiempo máximo (servidor)
  navegador/                Web Worker del análisis y llamada a /api/dominios
scripts/analizar.ts         consola
test-data/
  mensajes/<nombre>.eml|.msg|.txt   mensajes inventados
  red/<nombre>.json            datos de dominios inventados (opcional, por caso)
  esperado/<nombre>.json       resultado esperado, escrito a mano
referencia/                 analizar_mail.py y consultas/ del chequeo de dominio
docs/REGLAS.md              (Fase 3) catálogo de señales
```

## 5. Modelo de datos (TypeScript)

```ts
type Peso = 'alta' | 'media' | 'baja';
type Categoria = 'remitente' | 'autenticacion' | 'enlaces' | 'adjuntos' | 'contenido';
type Veredicto = 'peligroso' | 'sospechoso' | 'sin_senales';
type TipoEntrada = 'mail_completo' | 'texto';
type FaltaDato = 'remitente' | 'autenticacion' | 'antiguedad';

interface Senal {
  codigo: string;                  // estable, ej. 'enlace.texto_enganoso'
  categoria: Categoria;
  peso: Peso;
  titulo: string;                  // «El enlace no va a donde dice»
  explicacion: string;             // una o dos frases para el dueño
  evidencia: string[];             // fragmentos exactos, neutralizados (sección 10), máximo 5
  queHacer?: string;
  datos: Record<string, string | number | boolean | null>;
}

interface Remitente {
  nombre: string | null;           // nombre visible
  direccion: string | null;
  dominio: string | null;          // en ASCII (punycode)
  organizacional: string | null;   // dominio registrable (tldts)
  casillaGratuita: boolean;
}

interface Enlace {
  href: string;                    // ya desenvuelto (SafeLinks, google.com/url)
  hrefOriginal: string | null;     // si venía envuelto
  textoVisible: string | null;     // texto del <a>, si vino del HTML
  host: string | null;             // en ASCII
  organizacional: string | null;
  origen: 'html' | 'texto' | 'formulario' | 'qr';
}

type Firma = 'exe' | 'elf' | 'zip' | 'rar' | '7z' | 'gzip' | 'ole' | 'pdf' | 'png' | 'jpeg' | 'gif' | 'iso' | 'desconocida';

interface Adjunto {
  nombre: string | null;
  extensiones: string[];           // todas, en minúscula: ['.pdf', '.exe']
  tipoDeclarado: string;           // mimeType
  tamano: number;                  // bytes
  sha256: string;
  firma: Firma;                    // por los primeros bytes
  zip?: { cifrado: boolean; archivos: string[]; peligrosos: string[]; truncado: boolean; error: string | null };
  activo?: { script: boolean; formulario: boolean; redireccion: boolean }; // solo HTML y SVG, leídos como texto
}

interface Autenticacion {
  servidor: string | null;         // authserv-id del encabezado usado
  spf: string | null;              // 'pass' | 'fail' | 'softfail' | 'neutral' | 'none' | …
  dkim: string | null;             // 'pass' si alguna firma dio pass
  dmarc: string | null;
  compauth: string | null;         // Microsoft
}

interface MensajeLeido {
  tipo: TipoEntrada;
  remitente: Remitente | null;     // en modo texto, solo si la persona lo escribió
  responderA: Remitente[];
  returnPath: string | null;
  asunto: string | null;
  fecha: string | null;
  autenticacion: Autenticacion | null; // null si no hay Authentication-Results
  texto: string;                   // cuerpo en texto plano (text/plain, o el HTML sin etiquetas)
  enlaces: Enlace[];               // sin mailto:, tel:, cid: ni anclas #
  adjuntos: Adjunto[];             // sin el contenido: solo metadatos
  html: { formularios: number; campoClave: boolean } | null;
  avisos: string[];                // 'enlaces_truncados', 'adjuntos_truncados', 'lectura_parcial'…
}

type Resultado<T> = { ok: true; valor: T } | { ok: false; motivo: 'timeout' | 'error' };

interface DatosDominio {
  existe: Resultado<boolean>;               // NS del dominio
  registrado: Resultado<string | null> | null; // fecha ISO del evento 'registration' en RDAP; valor null = RDAP no la informa;
                                            // null (sin Resultado) = la terminación no tiene RDAP (ej. .uy)
}

interface Informe {
  version: 1;
  tipo: TipoEntrada;
  fecha: string;                   // ISO 8601 con zona: cuándo se analizó
  veredicto: Veredicto;
  resumen: string;                 // frase del veredicto (sección 11)
  marcaReclamada: { id: string; nombre: string; sitioOficial: string } | null;
  remitenteVerificado: boolean;    // DMARC pass (sección 8.2)
  senales: Senal[];                // orden de la sección 9
  faltan: FaltaDato[];             // lo que no se pudo revisar
  notas: string[];                 // informativas, nunca tranquilizadoras de más (ej. «El mail viene realmente de x.com…»)
  mensaje: Pick<MensajeLeido, 'remitente' | 'responderA' | 'returnPath' | 'asunto' | 'fecha' | 'autenticacion' | 'enlaces' | 'adjuntos'>;
  dominios: Record<string, DatosDominio>;
  duracionMs: number;
}
```

Regla general (igual que en el chequeo): **«no existe» no es lo mismo que «no se pudo consultar»**. Un timeout o un error de red deja el dato en `sin_datos` y suma un `FaltaDato`; nunca dispara una señal.

## 6. Entrada (`lib/leer/`)

`leerEntrada(entrada: { texto?: string; archivo?: Uint8Array; nombreArchivo?: string; remitenteManual?: string }): Promise<MensajeLeido>`. Es asíncrona (postal-mime y SHA-256 lo son), pero no toca la red ni lee el reloj.

### 6.1 Qué tipo de entrada es
- **Archivo `.eml` o `.msg`** → `mail_completo`. Para `.msg` se usan los encabezados de transporte y el cuerpo que entrega `@kenjiuno/msgreader`.
- **Texto pegado:** buscar en las primeras 80 líneas la primera línea que empiece con `Delivered-To:`, `Return-Path:`, `Received:`, `ARC-Seal:`, `Authentication-Results:`, `From:` o `Message-ID:` y que esté seguida de al menos otra línea de encabezado (`Nombre: valor` o continuación con espacio). Si existe → `mail_completo`, leyendo **desde esa línea** (así funciona aunque la persona copie también el resumen que muestra Gmail arriba). Si no → `texto`.
- Límites: archivo de hasta **25 MB**, texto pegado de hasta **2 MB**. Si se pasa → error `muy_grande` («El mensaje es muy grande para analizarlo acá. Escribinos por WhatsApp.»). Vacío → error `vacio`.

### 6.2 Mail completo
- `PostalMime.parse(bytes, opciones)` con `attachmentEncoding: 'arraybuffer'` y límites conservadores en `maxNestingDepth`, `maxPartCount` y `maxHeadersSize` (anotá en el registro los valores elegidos). Si el parser corta por un límite → `avisos: ['lectura_parcial']` y se analiza lo que se pudo leer.
- **Remitente:** el primer `From`. Si el nombre visible está vacío, `nombre = null`. Dominio en minúscula y ASCII; `organizacional` con `tldts.getDomain`; `casillaGratuita` según la lista de la sección 7.
- **Responder a:** todos los `Reply-To`. **Return-Path:** solo se muestra en los datos técnicos (no es señal: los servicios de envío masivo lo cambian siempre).
- **Autenticación:** se usa **solo el primer** encabezado `Authentication-Results` (el de más arriba, que agrega el servidor que recibió el mail; los de más abajo los puede haber escrito el que lo mandó). Leer los tokens `spf=`, `dkim=`, `dmarc=` y `compauth=` sin distinguir mayúsculas. Si hay varios `dkim=`, vale `pass` si alguno dio `pass`. Funciona con el formato de Gmail (`mx.google.com; dkim=pass …`) y con el de Microsoft (sin servidor al principio, con `compauth=`). Si no hay encabezado → `autenticacion = null`.
- **Texto:** `text` del parser; si no hay, el `html` sin etiquetas (ver abajo). Si hay los dos, se usa `text` para las palabras y el `html` para enlaces y formularios.
- **HTML:** se recorre con `htmlparser2` **sin mostrarlo nunca**. Se juntan: `<a href>` y `<area href>` con su texto visible, `action` de cada `<form>` (origen `formulario`), si hay `<input type="password">`. El contenido de `<script>` y `<style>` se ignora.
- **Adjuntos:** todo lo que postal-mime lista en `attachments` (incluidas las imágenes `inline`). Por cada uno, sección 6.4. Máximo 50 adjuntos (el resto → aviso `adjuntos_truncados`).

### 6.3 Texto (SMS, WhatsApp o mail sin encabezados)
- Todo el texto es el cuerpo. Sin autenticación ni adjuntos.
- `remitenteManual` (campo opcional «¿Quién te lo mandó?»): si es una dirección de mail válida, se arma el `remitente` con ella; si es otra cosa (un número o un nombre como «BROU»), se agrega al principio del texto para detectar la marca. En el informe se aclara: «El nombre que aparece en un SMS se puede falsificar».

### 6.4 Adjuntos: solo metadatos
Nunca se abren, nunca se ejecutan, nunca se muestran. De cada adjunto se obtiene:
- `nombre` (sin cambiarlo; para mostrarlo se neutraliza, sección 10) y `extensiones` (todas las que tenga: `comprobante.pdf.exe` → `['.pdf', '.exe']`).
- `sha256` con `crypto.subtle.digest` (existe en el navegador y en Node 20+).
- `firma` por los primeros bytes: `MZ` → `exe`; `\x7fELF` → `elf`; `PK\x03\x04` → `zip`; `Rar!` → `rar`; `7z\xBC\xAF\x27\x1C` → `7z`; `\x1f\x8b` → `gzip`; `\xD0\xCF\x11\xE0` → `ole`; `%PDF` → `pdf`; `\x89PNG` → `png`; `\xFF\xD8\xFF` → `jpeg`; `GIF8` → `gif`; `CD001` en el byte 32769 → `iso`; si no, `desconocida`.
- **ZIP** (por extensión o por firma): listar los nombres con `fflate` sin descomprimir nada. `archivos` guarda los primeros 500 para mostrar (más → `truncado: true`), pero **todos** los nombres se revisan: los que tienen extensión de `ejecutables`, `macros` o `paginas` van a `peligrosos` (máximo 20), estén donde estén en el ZIP. `cifrado`: bit 0 del campo de banderas de cualquier entrada del directorio central (firma `PK\x01\x02`, banderas en el byte 8 de la entrada). Si el ZIP está roto → `error` con el mensaje y se sigue. **Además**, se recorren todos los encabezados locales (`PK\x03\x04`) del archivo, de principio a fin, y sus nombres también se revisan para `peligrosos` (sin descomprimir; nombre de hasta 1024 bytes; máximo 5000 encabezados). Así se detectan los ZIP concatenados o con datos antes del comienzo: el directorio no se puede leer, pero WinRAR o 7-Zip los abren igual y muestran el programa. No se abren ZIP dentro de ZIP.
- **HTML y SVG** (`.html`, `.htm`, `.shtml`, `.xhtml`, `.mht`, `.mhtml`, `.svg`): se leen **como texto** (máximo 2 MB) solo para buscar: `<script`, atributos `on…=`, `<foreignObject`, `<form`, `<meta http-equiv="refresh"`, `window.location`, `location.href`, `atob(`. Nunca se renderizan.
- Después de esto se descarta el contenido: el `MensajeLeido` no lo guarda.

### 6.5 Enlaces
- Fuentes: si el mail tiene HTML, los enlaces salen **solo del HTML** (`<a>`, `<area>`, `<form action>`), para no contar dos veces lo que el HTML muestra como texto. Si no tiene HTML (o es modo texto), salen del texto plano. En texto plano se buscan URLs con esquema (`https?://…`), las que empiezan con `www.` y dominios sueltos con ruta o sin ella (`brou-seguro.example/login`) cuando son **dominios reconocibles**: terminación ICANN según `tldts`, o `.example` (reservada para pruebas, RFC 2606; nunca aparece en mensajes reales). Se recortan los signos de puntuación finales (`.`, `,`, `)`, `»`).
- Se ignoran `mailto:`, `tel:`, `sms:`, `cid:` y las anclas `#…`.
- **Desenvolver** (hasta 2 niveles): Microsoft SafeLinks (`*.safelinks.protection.outlook.com`, parámetro `url`) y Google (`www.google.com/url`, parámetros `q` o `url`). El original queda en `hrefOriginal`.
- Host en minúscula y ASCII (`new URL()` ya lo pasa a punycode). IPs en notación decimal o hexadecimal (`http://3232235777/`) cuentan como IP: el `URL` de WHATWG las normaliza a IPv4.
- Se eliminan duplicados por `href`. Máximo 100 enlaces (el resto → aviso `enlaces_truncados`).

## 7. Listas (`lib/listas/`)

Listas iniciales. **Son datos, no reglas**: cuando un mail real dé un falso positivo, se corrige la lista y se agrega un test.

- **Casillas gratuitas** (igual que en el chequeo): `gmail.com`, `googlemail.com`, `hotmail.com`, `hotmail.es`, `outlook.com`, `outlook.es`, `live.com`, `msn.com`, `yahoo.com`, `yahoo.es`, `yahoo.com.ar`, `icloud.com`, `me.com`, `proton.me`, `protonmail.com`, `adinet.com.uy`.
- **Acortadores:** `bit.ly`, `tinyurl.com`, `t.co`, `cutt.ly`, `is.gd`, `ow.ly`, `rebrand.ly`, `s.id`, `rb.gy`, `shorturl.at`, `t.ly`, `tiny.cc`, `lnkd.in`, `buff.ly`, `qrco.de`, `goo.su`.
- **Plataformas donde cualquiera publica** (patrón de host; algunos con ruta): `sites.google.com`, `docs.google.com/forms`, `forms.gle`, `forms.office.com`, `*.sharepoint.com`, `*.onmicrosoft.com`, `onedrive.live.com`, `1drv.ms`, `*.web.app`, `*.firebaseapp.com`, `*.pages.dev`, `*.workers.dev`, `*.r2.dev`, `*.netlify.app`, `*.vercel.app`, `*.github.io`, `*.glitch.me`, `*.weebly.com`, `*.wixsite.com`, `*.wordpress.com`, `*.blogspot.com`, `*.webflow.io`, `*.framer.website`, `*.notion.site`, `*.typeform.com`, `*.jotform.com`, `storage.googleapis.com`, `*.s3.amazonaws.com`, `*.blob.core.windows.net`, `*.azurewebsites.net`, `*.herokuapp.com`, `ipfs.io`, `*.ipfs.dweb.link`. Algunas son de una marca de la sección 8: de Microsoft, `forms.office.com`, `*.sharepoint.com`, `*.onmicrosoft.com`, `onedrive.live.com` y `1drv.ms`; de Google, `sites.google.com`, `docs.google.com/forms`, `forms.gle` y `storage.googleapis.com`.
- **Redirectores de servicios de envío** (seguimiento de clics de newsletters; no se ve el destino; se comparan por dominio registrable): `list-manage.com`, `mailchimp.com`, `sendgrid.net`, `mandrillapp.com`, `rs6.net`, `hubspotlinks.com`, `exct.net`, `sparkpostmail.com`, `mjt.lu`, `awstrack.me`, `klclick.com`, `mlsend.com`, `createsend.com`. Lista inicial: completala con lo que aparezca en mails reales y anotalo.
- **Extensiones:**
  - `ejecutables`: `.exe`, `.scr`, `.com`, `.pif`, `.bat`, `.cmd`, `.js`, `.jse`, `.vbs`, `.vbe`, `.wsf`, `.wsh`, `.ps1`, `.psm1`, `.hta`, `.msi`, `.msp`, `.msix`, `.msixbundle`, `.appx`, `.appxbundle`, `.appinstaller`, `.jar`, `.lnk`, `.url`, `.scf`, `.reg`, `.cpl`, `.dll`, `.iso`, `.img`, `.vhd`, `.vhdx`, `.one`, `.xll`, `.application`, `.chm`, `.library-ms`, `.apk`, `.dmg`, `.pkg`, `.sh`.
  - `macros`: `.docm`, `.dotm`, `.xlsm`, `.xltm`, `.xlam`, `.xlsb`, `.pptm`, `.potm`, `.ppsm`, `.ppam`, `.sldm`.
  - `paginas`: `.html`, `.htm`, `.shtml`, `.xhtml`, `.mht`, `.mhtml`.
  - `comprimidos`: `.zip`, `.rar`, `.7z`, `.gz`, `.tgz`, `.tar`, `.cab`, `.arj`, `.ace`, `.xz`, `.bz2`, `.z`.
  - `documentos` (para detectar disfraces): `.pdf`, `.jpg`, `.jpeg`, `.png`, `.gif`, `.txt`.
- **Terminaciones que imitan archivos:** `.zip`, `.mov`.

## 8. Marcas (`lib/marcas/`)

### 8.1 Lista
Cada marca: `id`, `nombre` para mostrar, `palabras` (cómo se la nombra en un mensaje), `etiquetas` (para detectar dominios parecidos), `oficiales` (dominios registrables propios) y `sitioOficial` (el que se le recomienda escribir a mano).

| id | nombre | palabras | etiquetas | oficiales |
|---|---|---|---|---|
| brou | Banco República (BROU) | BROU, eBROU, Banco República | brou, ebrou | brou.com.uy |
| itau | Itaú | Itaú | itau | itau.com.uy, itau.com.br |
| santander | Santander | Santander | santander | santander.com.uy, santander.com |
| scotiabank | Scotiabank | Scotiabank | scotiabank | scotiabank.com.uy, scotiabank.com |
| bbva | BBVA | BBVA | bbva | bbva.com.uy, bbva.com |
| hsbc | HSBC | HSBC | hsbc | hsbc.com.uy, hsbc.com |
| bhu | Banco Hipotecario (BHU) | BHU, Banco Hipotecario | bhu | bhu.com.uy |
| oca | OCA | OCA | oca | oca.uy, oca.com.uy, ocablue.uy |
| prex | Prex | Prex | prex | prexcard.com |
| midinero | Mi Dinero | Mi Dinero | midinero | midinero.com.uy |
| mercadolibre | Mercado Libre | Mercado Libre, MercadoLibre | mercadolibre | mercadolibre.com.uy, mercadolibre.com |
| mercadopago | Mercado Pago | Mercado Pago, MercadoPago | mercadopago | mercadopago.com.uy, mercadopago.com |
| abitab | Abitab | Abitab | abitab | abitab.com.uy |
| redpagos | Redpagos | Redpagos | redpagos | redpagos.com.uy |
| antel | Antel | Antel | antel | antel.com.uy |
| ute | UTE | UTE | ute | ute.com.uy |
| ose | OSE | OSE | ose | ose.com.uy |
| correo | Correo Uruguayo | Correo Uruguayo | correouruguayo | correo.com.uy |
| bse | BSE | BSE, Banco de Seguros | bse | bse.com.uy |
| dgi | DGI | DGI | dgi | dgi.gub.uy, `*.gub.uy` |
| bps | BPS | BPS | bps | bps.gub.uy, `*.gub.uy` |
| sucive | SUCIVE | SUCIVE | sucive | sucive.gub.uy, `*.gub.uy` |
| intendencia | Intendencia de Montevideo | Intendencia de Montevideo | intendencia | montevideo.gub.uy, `*.gub.uy` |
| estado | Estado uruguayo | (solo por dominio) | — | `*.gub.uy` (sitio oficial: gub.uy) |
| microsoft | Microsoft | Microsoft, Microsoft 365, Office 365, Outlook, OneDrive, SharePoint, Teams | microsoft, office365, outlook, onedrive | microsoft.com, office.com, office365.com, microsoftonline.com, microsoft365.com, sharepointonline.com, live.com, outlook.com, cloud.microsoft |
| google | Google | Google, Gmail, Google Drive, Google Workspace | google, gmail | google.com, gmail.com |
| apple | Apple | Apple, iCloud, Apple ID | apple, icloud | apple.com, icloud.com |
| meta | Meta | WhatsApp, Facebook, Instagram | whatsapp, facebook, instagram | whatsapp.com, facebook.com, facebookmail.com, instagram.com, meta.com |
| netflix | Netflix | Netflix | netflix | netflix.com |
| dhl | DHL | DHL | dhl | dhl.com |
| paypal | PayPal | PayPal | paypal | paypal.com |
| docusign | DocuSign | DocuSign | docusign | docusign.com, docusign.net |
| amazon | Amazon | Amazon | amazon | amazon.com |

- `sitioOficial` es el primer dominio de la columna «oficiales».
- `*.gub.uy` = cualquier dominio registrable que termine en `.gub.uy` (lo usa solo el Estado).
- **Una casilla gratuita nunca cuenta como oficial para el remitente**, aunque esté en la lista (un mail de `alguien@outlook.com` no es de Microsoft).
- Siglas (`BROU`, `OCA`, `UTE`, `OSE`, `BSE`, `BHU`, `BPS`, `DGI`, `SUCIVE`, `HSBC`, `BBVA`, `DHL`) se buscan **en mayúsculas y como palabra entera**. Los nombres se buscan sin distinguir mayúsculas ni tildes, como palabra o frase entera.
- **Confirmá cada dominio oficial antes de publicar** (anotalo en «Probar a mano»). Verificados al escribir esta SPEC: brou.com.uy, itau.com.uy, santander.com.uy, bbva.com.uy, scotiabank.com.uy, oca.uy, oca.com.uy, ocablue.uy, prexcard.com y sucive.gub.uy.

### 8.2 Marca que dice ser (`marcaReclamada`)
En este orden, la primera que aparezca:
1. Si el remitente no es casilla gratuita: si su organizacional es el `sitioOficial` de una marca → esa; si es otro dominio oficial de una marca (sin contar `*.gub.uy`) → esa; si es otro `*.gub.uy` → `estado`.
2. Si el nombre visible del remitente contiene una dirección de mail con dominio oficial de una marca → esa.
3. Palabras de una marca en el **nombre visible** del remitente.
4. Palabras de una marca en el **asunto**.
5. Solo en modo `texto`: palabras de una marca en los primeros 160 caracteres (más `remitenteManual` si no era un mail), **después de sacar de ese tramo las URLs y los dominios**. Un enlace a `maps.google.com` no quiere decir que el mensaje diga ser de Google; los dominios que imitan a una marca ya los detectan las reglas de enlaces.

El cuerpo de un mail completo **no** se usa para esto: una tienda puede nombrar a «Mercado Pago» sin decir que es Mercado Pago.

`remitenteVerificado` = hay autenticación con `dmarc=pass`.
`remitenteOficialVerificado` = `remitenteVerificado` y el `organizacional` del remitente está entre los oficiales de `marcaReclamada` y no es casilla gratuita.

### 8.3 Dominios parecidos (`esParecido(host): { marca, tipo } | null`)
Sobre el `organizacional` del host (o del remitente). Si es oficial de alguna marca → `null`. Si no, en este orden:
1. **`contiene_dominio_oficial`:** el host contiene un dominio oficial seguido de `.` o `-` y el organizacional es otro (`brou.com.uy.verificacion.example`, `www.itau.com.uy-login.example`).
2. **`caracteres_enganosos`:** la forma Unicode (con `punycode/`) de alguna etiqueta mezcla alfabetos (latino con cirílico o griego, con `\p{Script=…}`), o usa solo letras cirílicas/griegas que parecen latinas. Si además su esqueleto coincide con una marca (paso 3), se anota en `marca` para explicarlo («imita a Santander»), pero el tipo sigue siendo `caracteres_enganosos`: devuelve un solo resultado.
3. Calcular el **esqueleto** de la etiqueta (`tldts.getDomainWithoutSuffix`) y de cada etiqueta de marca, en este orden: minúsculas; letras cirílicas y griegas parecidas → latinas (`а→a`, `е→e`, `о→o`, `р→p`, `с→c`, `у→y`, `х→x`, `і→i`, `ј→j`, `ѕ→s`, `ԁ→d`, `ο→o`, `α→a`, `ν→v`, `ρ→p`, `ι→i`, `κ→k`); primero los pares `rn→m` y `vv→w`; después `0→o`, `1→l`, `i→l`, `5→s`. Todas las comparaciones de abajo (incluida la lista de palabras de relleno) se hacen entre esqueletos.
   - **`misma_marca`:** el esqueleto es igual al de la etiqueta de marca (`br0u.com.uy`, `brou.com`, `1tau.example`).
   - **`contiene_marca`:** la etiqueta, partida por `-`, `_` o `.`, tiene un pedazo cuyo esqueleto (también sin los dígitos del final: `brou2026` → `brou`) es igual a una etiqueta de marca (`brou-seguro`, `br0u-seguro`, `ute-pagos`, `microsoft-login`); o empieza o termina con una etiqueta de marca de 4 letras o más y lo que sobra es una de estas palabras: `seguro`, `segura`, `seguridad`, `login`, `online`, `web`, `app`, `cliente`, `clientes`, `soporte`, `casilla`, `verificacion`, `acceso`, `uy`, `beneficios`, `puntos`, `pagos`, `cuenta`, `banca` (`brouseguro`, `itauonline`).
   - **`tipeo`:** para etiquetas de marca de 5 letras o más, distancia de Damerau-Levenshtein 1 entre esqueletos (2 si tiene 9 letras o más): `santnader`, `scotiabnak`.

## 9. Señales y reglas (`lib/evaluar/`)

Cada evaluador es una función pura `(m: MensajeLeido, ctx: Contexto) => Senal[]`, con `Contexto = { dominios: Record<string, DatosDominio>, ahora: Date, marca, remitenteVerificado, remitenteOficialVerificado, flags }`. Sin red, sin leer el reloj del sistema.

Una señal por código: si el mismo código se dispara varias veces (por ejemplo, dos enlaces engañosos), se junta en una sola señal con la evidencia de todos (máximo 5) y el peso más alto.

**Orden de las señales en el informe:** por peso (alta, media, baja) y, dentro de cada peso, en el orden en que aparecen en esta sección.

### 9.1 Palabras (`flags`, se calculan primero)
Sobre `asunto + texto` normalizado: minúsculas, sin tildes (NFD y sacar marcas), sin caracteres invisibles (U+200B–U+200D, U+2060, U+FEFF, U+00AD), espacios colapsados, y sin los nombres de marca que contienen estas palabras (`mercado pago`, `mercadopago`: nombrar a Mercado Pago no es pedir un pago). Cada patrón es una expresión regular con límites de palabra. Listas iniciales en `lib/textos/palabras.ts`:

- `urgencia`: `urgente`, `hoy mismo`, `vence hoy`, `vencen hoy`, `expira hoy`, `expiran hoy`, `ultimo aviso`, `de inmediato`, `inmediatamente`, `24 (horas|hs)`, `48 (horas|hs)`, `en las proximas horas`, `(sera|seran|fue|fueron) (suspendid|bloquead|cancelad|deshabilitad)\w*`, `(sera|sera dada|fue dada) de baja`, `accion requerida`, `action required`, `urgent`, `immediately`, `suspended`.
- `credenciales`: `(tu|su) (contrasena|clave|usuario|pin|token)`, `usuario y (contrasena|clave)`, `datos de acceso`, `clave (de acceso|personal|secreta)`, `llave digital`, `codigo de (verificacion|seguridad)`, `(verifica|verificar|verifique|valida|validar|valide|confirma|confirmar|confirme|actualiza|actualizar|actualice) (tu|su|tus|sus) (cuenta|identidad|datos)`, `(ingresa|ingrese|inicia|inicie|iniciar) sesion`, `ingresa (tu|con tu)`, `reactiva(r)? (tu|su) cuenta`, `numero de (tu )?tarjeta`, `cvv`, `verify your account`, `sign in`, `password`.
- `pago`: `pag(o|os|a|as|ar|arla|arlo|ue|ues)`, `abon(a|ar|e|ala|alo)`, `arancel`, `factura (vencida|pendiente|impaga)`, `pago pendiente`, `deuda`.
- `transferencia` (mover plata a otra cuenta, lo que pide el fraude del jefe o del proveedor falso): `transferencia`, `transferir`, `transferi`, `deposit(o|ar|a)`, `tarjetas? de regalo`, `gift cards?`, `wire transfer`.
- `cambio_de_cuenta`: `cambio de cuenta`, `cambiamos (de |la )?cuenta`, `(nueva|otra) cuenta( bancaria)?`, `cuenta nueva`, `nuevos datos bancarios`, `(actualizamos|cambiamos) (nuestros |los )?datos bancarios`.
- `gancho`: `ganaste`, `ganador(a)?`, `premio`, `sorteo`, `reembolso`, `devolucion`, `reintegro`, `beneficio exclusivo`, `puntos (por vencer|vencen)`, `paquete (esta )?(retenido|pendiente)`, `envio (esta )?(retenido|pendiente)`, `direccion incompleta`, `no pudimos entregar`, `reprogramar (la )?entrega`, `aduana`, `multa`, `infraccion`, `embargo`.
- `secreto`: `confidencial`, `no (lo )?comentes`, `discrecion`, `estoy en (una )?reunion`, `no puedo atender`, `no me llames`, `solo por (este )?mail`, `no le digas`.
- `saludo_generico`: `estimad[oa]s? (cliente|clienta|usuari[oa])`, `querid[oa] (cliente|usuari[oa])`, `dear (customer|user)`.

`hayEnlaces` = al menos un enlace (de cualquier origen).

### 9.2 Remitente (si hay `remitente`)
| Código | Peso | Regla |
|---|---|---|
| `remitente.dominio_inexistente` | alta | `dominios[organizacional].existe` es `{ ok: true, valor: false }`. «El dominio del remitente no existe: el mail tiene un remitente inventado.» |
| `remitente.caracteres_enganosos` | alta | `esParecido` da `caracteres_enganosos`. |
| `remitente.parecido_a_marca` | alta | `esParecido` da otro tipo. `datos`: `marca`, `tipo`. «{dominio} se parece a {marca}, pero no es de {marca}.» |
| `remitente.nombre_con_otra_direccion` | alta / media | El nombre visible contiene una dirección de mail cuyo organizacional es distinto del del remitente. **alta** si ese dominio es oficial de una marca; **media** si no. No aplica si el nombre contiene ` via ` o ` vía ` (listas de correo). |
| `remitente.marca_desde_casilla_gratuita` | alta | Hay `marcaReclamada` por el nombre visible o el asunto y el remitente es casilla gratuita. |
| `remitente.marca_no_oficial` | media | `marcaReclamada` salió del **nombre visible** y el organizacional del remitente no es oficial de esa marca. No se emite si ya salió `remitente.caracteres_enganosos`, `remitente.parecido_a_marca`, `remitente.nombre_con_otra_direccion` o `remitente.marca_desde_casilla_gratuita`. |
| `remitente.responder_a_otro` | alta / media | Algún `Reply-To` tiene organizacional distinto del remitente. **alta** si el `Reply-To` es casilla gratuita y el remitente no; **media** si no. «Si respondés, tu respuesta va a {dominio}, no a quien dice mandarlo.» |
| `remitente.dominio_reciente` | alta / media | Con `registrado` conocido: **alta** si tiene menos de 7 días a la fecha `ahora`; **media** si tiene menos de 30. `datos.dias`. |

### 9.3 Autenticación (si hay `autenticacion`; si no, `faltan` incluye `autenticacion`)
| Código | Peso | Regla |
|---|---|---|
| `autenticacion.falla` | alta | `dmarc=fail` o `compauth=fail`. «El servidor que recibió el mail detectó que el remitente está falsificado.» |
| `autenticacion.no_verificado` | media | DMARC ausente, `none`, `temperror` o `permerror`; `spf` es `fail` o `softfail`; y `dkim` no es `pass`. |

Si `dmarc=pass`: nota «El mail viene realmente de {dominio}. Eso no dice si {dominio} es de confianza.»

### 9.4 Enlaces
Por enlace; después se agrupan por código. Un dominio que ya disparó `enlace.parecido_a_marca` o `enlace.caracteres_enganosos` no dispara `enlace.marca_no_oficial`. Un dominio que ya disparó `remitente.dominio_reciente` no dispara `enlace.dominio_reciente`.

| Código | Peso | Regla |
|---|---|---|
| `enlace.esquema_peligroso` | alta | Esquema `javascript:`, `data:` o `file:`. |
| `enlace.texto_enganoso` | alta / media | El texto visible contiene una URL o un dominio reconocible (sección 6.5) cuyo organizacional es distinto del del `href`. **No se emite** si el `href` es de un redirector de envío (sección 7). **media** si `remitenteVerificado` y el dominio del texto visible es el del remitente (newsletter propia con seguimiento); si no, **alta**. «El enlace muestra {visible} pero te lleva a {destino}.» |
| `enlace.caracteres_enganosos` | alta | `esParecido` da `caracteres_enganosos`. |
| `enlace.parecido_a_marca` | alta | `esParecido` da otro tipo. |
| `enlace.usuario_en_direccion` | alta | La URL tiene usuario antes del host (`https://www.itau.com.uy@login.example/`). «Lo que está antes de la @ no importa: el enlace va a {host}.» |
| `enlace.archivo_peligroso` | alta / media | La ruta termina en una extensión de `ejecutables`, `macros` o `paginas` → **alta**; de `comprimidos` → **media**. |
| `enlace.marca_no_oficial` | alta / media | Hay `marcaReclamada`, **no** `remitenteOficialVerificado`, y el organizacional del enlace no es oficial de esa marca, ni es un redirector de envío, ni es una plataforma de esa misma marca (sección 7: esas ya disparan `enlace.plataforma_gratuita`). Los acortadores **sí** cuentan. **alta** si `flags.credenciales`, `flags.pago`, `flags.transferencia` o `flags.urgencia`; si no, **media**. «Dice ser de {marca}, pero el enlace no lleva a {sitioOficial}.» |
| `enlace.ip` | media | El host es una dirección IP. |
| `enlace.acortado` | media | El host es un acortador. «No se puede ver a dónde lleva.» |
| `enlace.plataforma_gratuita` | media | El host (y la ruta, si el patrón la tiene) coincide con una plataforma de la sección 7. «Es una página que cualquiera puede crear gratis en {plataforma}.» |
| `enlace.terminacion_enganosa` | media | La terminación es `.zip` o `.mov`. «Parece un archivo, pero es una página web.» |
| `enlace.dominio_reciente` | alta / media | Igual que `remitente.dominio_reciente`, para el organizacional del enlace. |
| `enlace.sin_cifrar` | baja | Esquema `http:` y `flags.credenciales`. |

### 9.5 Adjuntos
| Código | Peso | Regla |
|---|---|---|
| `adjunto.ejecutable` | alta | La última extensión está en `ejecutables`, o la firma es `exe` o `elf`. «{nombre} es un programa. Si lo abrís, se ejecuta en tu computadora.» |
| `adjunto.nombre_enganoso` | alta | El nombre tiene el carácter de dirección derecha a izquierda (U+202E); o dos extensiones o más y la última es de `ejecutables`, `macros` o `paginas`; o 5 espacios o puntos seguidos antes de la extensión. |
| `adjunto.disfrazado` | alta | La extensión está en `documentos` y la firma es `exe`, `elf`, `zip`, `rar`, `7z` u `ole`. (Un `.docx`, `.xlsx` o `.pptx` con firma `zip` es normal: no cuenta.) |
| `adjunto.macros` | alta | La última extensión está en `macros`. «Puede traer macros: si te pide "Habilitar contenido", no lo hagas.» |
| `adjunto.pagina_web` | alta | La extensión está en `paginas`; o es `.svg` y `activo` tiene `script`, `formulario` o `redireccion`. «Es una página web disfrazada de archivo: al abrirla te puede pedir la contraseña.» |
| `adjunto.comprimido_con_peligro` | alta | `zip.peligrosos` no está vacío (se revisan todos los nombres del ZIP, no solo los 500 que se muestran). Evidencia: esos nombres. |
| `adjunto.comprimido_cifrado` | alta / media | `zip.cifrado`. **alta** si el texto menciona `contrasena`, `clave` o `password`; si no, **media**. «Viene con contraseña para que el antivirus no pueda revisarlo.» |
| `adjunto.svg` | media | `.svg` sin nada activo. |
| `adjunto.qr` | media | Se detectó un código QR **con un enlace** en una imagen adjunta o en el cuerpo del mensaje, durante el análisis en el navegador. Los destinos se revisan también como enlaces. **No se emite** si `remitenteVerificado` y todos los destinos de los QR son del organizacional del remitente o oficiales de `marcaReclamada` (una entrada o un turno que manda la propia empresa). Un QR sin enlace no suma señal: se lista en «El mensaje». |
| `adjunto.comprimido_irregular` | media | ZIP (por extensión o por firma, salvo los documentos de Office) con `zip.error` y sin `adjunto.comprimido_con_peligro`. «No lo pudimos abrir para revisarlo: está armado de una forma rara, y distintos programas pueden mostrar distinto contenido. Así se esconden programas.» Qué hacer: «No lo abras. Pedí que te lo manden de otra forma.» |
| `adjunto.comprimido` | baja | Comprimido (extensión de `comprimidos`, o firma `zip`, `rar`, `7z` o `gzip` salvo los documentos de Office) que no disparó ninguna de las anteriores. Incluye RAR y 7z, que no se abren: «No pudimos ver qué tiene adentro». |

**Lectura de QR (solo navegador):** antes de decodificar una imagen se lee su ancho y alto del encabezado (PNG, JPEG, GIF, BMP, WebP); si pasa de 16 millones de píxeles se saltea **sin decodificarla**. Toda la lectura de QR tiene un tope de 5 s dentro del worker: al pasarlo no se leen más imágenes y el informe sale igual. Si se salteó alguna imagen (por tamaño, por tope de tiempo o por pasar de 10), se agrega el aviso `qr_incompleto`, que «Datos técnicos» muestra como «No revisamos todas las imágenes en busca de códigos QR».

### 9.6 Contenido
| Código | Peso | Regla |
|---|---|---|
| `contenido.formulario` | alta | El HTML del cuerpo tiene `<form>` o un campo de contraseña. «Los bancos y servicios nunca te piden datos en un formulario dentro del mail.» |
| `contenido.pedido_de_dinero_urgente` | alta | (`flags.transferencia` o `flags.cambio_de_cuenta`) y (`flags.urgencia` o `flags.secreto`), y no `remitenteOficialVerificado`. Un «pagá» o una factura que «vence hoy» no alcanzan: tiene que pedir mover plata. «Pide plata con apuro o en secreto: así es el fraude del jefe o del proveedor falso.» |
| `contenido.cambio_de_cuenta` | media | `flags.cambio_de_cuenta` sin la anterior. Qué hacer: «Confirmalo llamando a un número que ya tengas, no al que viene en el mail.» |
| `contenido.pide_credenciales` | alta / media / baja | `flags.credenciales`. Con enlaces o formulario: **alta** si `flags.urgencia`, **media** si no. Sin enlaces ni formulario: **baja**. No se emite si `remitenteOficialVerificado` y todos los enlaces son de dominios oficiales de esa marca. |
| `contenido.pide_pago` | baja | `flags.pago` o `flags.transferencia`, sin `cambio_de_cuenta` ni `pedido_de_dinero_urgente`. |
| `contenido.cobro_con_gancho` | media | `flags.gancho` y `flags.pago` y `hayEnlaces`, y no `remitenteVerificado`. Se emite además de `contenido.pide_pago` y `contenido.gancho`. «Te pide pagar desde un enlace con una excusa típica de estafa: un paquete retenido, una multa, un premio.» Qué hacer: «No pagues desde el enlace. Entrá al sitio de la empresa escribiéndolo a mano o llamá a un número que ya tengas.» Es el SMS del paquete retenido cuando no nombra a la empresa. |
| `contenido.caracteres_invisibles` | media | 3 o más caracteres invisibles **entre dos letras** (no cuentan los que están entre espacios, como el relleno de los newsletters). «Tiene letras invisibles metidas en las palabras para engañar a los filtros.» |
| `contenido.lectura_parcial` | media | `avisos` incluye `lectura_parcial`: el mail pasó algún límite de lectura (encabezados de más de 256 KB, demasiadas partes o capas) y no se pudo leer entero. «El mail está armado de una forma rara y no lo pudimos leer entero. Así se esquivan los filtros.» Un mail normal nunca llega a esos límites. |
| `contenido.urgencia` | baja | `flags.urgencia`. |
| `contenido.gancho` | baja | `flags.gancho`. |
| `contenido.secreto` | baja | `flags.secreto`. |
| `contenido.saludo_generico` | baja | `flags.saludo_generico`. |

## 10. Informe (`lib/informe/`)
- `armarInforme(m: MensajeLeido, dominios, ahora, duracionMs): Informe`, pura y determinística (misma entrada y mismo `ahora` → mismo informe, salvo `duracionMs`).
- **Veredicto:**
  - `peligroso`: al menos 1 señal **alta**, o 3 **media** o más;
  - `sospechoso`: al menos 1 **media**, o 4 **baja** o más;
  - `sin_senales`: el resto.
- `faltan`: `remitente` (no hay remitente: modo texto sin remitente o mail sin `From`), `autenticacion` (sin `Authentication-Results`), `antiguedad` (había dominios para consultar y alguno quedó sin fecha porque la consulta falló o no se hizo, o porque la terminación no tiene RDAP, como `.uy`). Un RDAP que respondió sin fecha o con `404` (`{ ok: true, valor: null }`) no cuenta como falta.
- **Neutralizar** (`lib/textos/neutralizar.ts`): toda URL y todo dominio que se muestra pasa por `neutralizar`: `https://` → `hxxps://`, `http://` → `hxxp://`, cada `.` del host → `[.]` (`hxxps://brou-beneficios[.]example/ingreso`). Se muestran como texto, **nunca** como enlace. Excepción: el `sitioOficial` de una marca sale de nuestra lista y se muestra tal cual (`brou.com.uy`), porque es lo que le pedimos a la persona que escriba a mano; tampoco es un enlace.

### 10.1 Dominios a consultar (`dominiosAConsultar(m): string[]`)
Organizacionales del remitente, de cada `Reply-To` y de los enlaces, en ese orden, sin repetir, **máximo 10**. Se excluyen: casillas gratuitas, dominios oficiales de marcas, `*.gub.uy`, acortadores, plataformas y redirectores de envío. Es pura: incluye los `.example` para que los tests usen `test-data/red/`; el navegador filtra antes de llamar a la API (sección 12.2).

## 11. Textos (`lib/textos/`)
- Un archivo con todos los textos por `codigo`: `titulo`, `explicacion` (plantilla), `queHacer`. Variables con una sola pasada de reemplazo: `{dominio}`, `{marca}`, `{sitioOficial}`, `{visible}`, `{destino}`, `{host}`, `{nombre}`, `{dias}`, `{plataforma}`.
- Para el dueño: frases cortas, sin alarmismo y sin inglés salvo los nombres (SPF, DKIM, DMARC, ZIP). Rioplatense, con «vos». **Nunca** la palabra «seguro» como veredicto, ni «100 %».
- Veredictos:
  - `peligroso`: «Es muy probable que sea phishing» — «No hagas clic, no descargues nada y no respondas.»
  - `sospechoso`: «Tiene señales de phishing» — «Antes de hacer nada, confirmalo por otro canal.»
  - `sin_senales`: «No encontramos señales claras» — «Que no encontremos señales no garantiza que sea legítimo. Si te pide plata, contraseñas o datos, confirmalo por otro canal.»
- Marca: «Dice ser de {marca}. Su sitio oficial es {sitioOficial}: entrá escribiéndolo a mano, no desde el mensaje.» Para bancos: «Tu banco nunca te va a pedir la contraseña ni los códigos de tu llave digital.»
- **Qué hacer ahora** (siempre, adaptado al veredicto):
  1. No hagas clic ni abras adjuntos.
  2. Si dice ser de una empresa u organismo, entrá a su sitio escribiéndolo a mano o llamá al número que ya tenés.
  3. Denuncialo: en Gmail, menú ⋮ → «Denunciar phishing»; en Outlook, «Informar» → «Informar sobre phishing». Si es una empresa u organismo uruguayo, también podés reportarlo a CERTuy (formulario en gub.uy o cert@cert.uy).
  4. **Si ya hiciste clic o pusiste datos:** cambiá la contraseña desde el sitio oficial, activá la verificación en dos pasos, si diste datos de tarjeta o del banco llamá ya a tu banco, y escribinos.
- Cómo conseguir el mail completo (las rutas de menú cambian: **verificalas antes de publicar**):
  - **Gmail (computadora):** abrí el mail → menú ⋮ → «Descargar mensaje» (guarda un `.eml` para subir) o «Mostrar original» → «Copiar al portapapeles» (para pegar).
  - **Outlook en la web:** abrí el mail → «…» (Más acciones) → «Ver» → «Ver origen del mensaje» → copiá todo.
  - **Outlook de escritorio:** arrastrá el mail al Escritorio (se guarda como `.msg`) y subilo. Esta opción se muestra recién con la Fase 3; antes, se sugiere abrir el mail en Outlook en la web o pegar el texto.
  - **Celular:** copiá el texto del mensaje y pegalo. Revisamos enlaces y contenido, pero no podemos verificar el remitente.
- Fechas `dd/mm/aaaa` en `America/Montevideo`.
- Toda la redacción se revisa con una persona antes de publicar (anotarlo en «Probar a mano»).

## 12. Pantallas
- `/` — Inicio (componente cliente). Título: «¿Te llegó un mail o un mensaje raro?». Bajada: «Pegalo acá y te decimos si es phishing y por qué. Se analiza en tu navegador: el mensaje no se manda a ningún lado.»
  - Dos pestañas: **«Pegar el mensaje»** (área de texto + campo opcional «¿Quién te lo mandó?») y **«Subir el mail»** (zona para soltar o elegir un `.eml`; en Fase 3 también `.msg`).
  - Botón «Analizar mensaje». Enlace «Ver un ejemplo». Desplegable «Cómo conseguir el mail completo» (sección 11).
  - `<noscript>`: «Para analizar el mensaje sin mandarlo a ningún lado necesitamos JavaScript. Activalo y volvé a intentar.»
- **Resultado** (en la misma página, sin cambiar la URL):
  1. Veredicto con ícono **y** texto, la frase y «Qué hacer ahora».
  2. Si hay `marcaReclamada`: el recuadro con el sitio oficial.
  3. **Tira de categorías** (elemento distintivo, sección 12.1).
  4. **Por qué:** las señales en orden, cada una con título, explicación, evidencia (monoespaciada, neutralizada) y qué hacer.
  5. «No pudimos revisar»: una línea por cada `FaltaDato` (por ejemplo: «El remitente: pegaste solo el texto, sin los encabezados»). Las `notas` del informe («El nombre que aparece en un SMS se puede falsificar», el aviso de DMARC) van **visibles** en el resultado, junto a esta sección y aunque no falte nada, no solo en «Datos técnicos».
  6. Desplegable **«El mensaje»**: De, Responder a, Asunto, Fecha y el texto plano con los enlaces neutralizados y resaltados. Tabla de adjuntos: nombre (neutralizado), tipo, tamaño, SHA-256 con «Copiar» y el enlace «Buscar el hash en VirusTotal» (`https://www.virustotal.com/gui/file/<sha256>`, `rel="noopener noreferrer"`; solo se manda el hash y solo si la persona hace clic; aclararlo al lado).
  7. Desplegable **«Datos técnicos»**: autenticación (SPF, DKIM, DMARC, servidor), Return-Path, dominios consultados con su antigüedad, avisos de lectura parcial.
  8. Recuadro: «¿Dudas o ya hiciste clic? Escribinos» → WhatsApp (`https://wa.me/${NEXT_PUBLIC_WHATSAPP}?text=…`) con «Hola, analicé un mensaje sospechoso en la web de RAON y necesito ayuda.» **Nunca** con contenido del mensaje.
  9. «Analizar otro mensaje» (borra todo de la memoria y vacía el formulario) e «Imprimir o guardar en PDF».
- `/ejemplo` — El informe de `test-data/mensajes/brou-puntos.eml` con la fecha fija de la sección 18, sin red, con la etiqueta «Ejemplo con datos inventados».
- Errores con el mismo diseño: vacío, muy grande, archivo que no es un mail («No pudimos leer el archivo como un mail. ¿Es un .eml o .msg?»), análisis que tardó demasiado.
- **Vista de impresión:** A4, sin botones ni formularios, con marca RAON, fecha, veredicto, señales, desplegables abiertos y la línea «Análisis automático. No reemplaza la revisión de un especialista.»
- Imagen para compartir (Open Graph) fija. `metadataBase` desde `NEXT_PUBLIC_SITIO_URL`, luego `https://${VERCEL_PROJECT_PRODUCTION_URL}`, luego `http://localhost:3000` (igual que el chequeo).
- Ícono del sitio (`app/icon.svg`): una «R» en azul tinta sobre fondo claro.

### 12.1 Diseño
- Identidad RAON, igual que el chequeo: azul tinta `#14213D`, azul de acción `#2347C5`, plateado `#C9CED6`, fondo `#F7F8FA`. Rojo ladrillo, ámbar, verde y gris **solo** para estados.
- Si existe `public/logo-raon.png`, usarlo; si no, la palabra RAON. Fuentes del sistema; números tabulares en fechas, tamaños y días.
- **Tira de categorías:** una barra con 5 segmentos con nombre visible (Remitente, Autenticación, Enlaces, Adjuntos, Contenido). Color del segmento: rojo si tiene alguna señal alta, ámbar si tiene media, gris azulado si solo baja, verde si ninguna, gris rayado si no se pudo revisar o no aplica (adjuntos en modo texto). Cada segmento con su texto («2 señales», «Nada raro», «Sin datos»). Mismo lenguaje visual que la tira del semáforo del chequeo; en el celular puede ir en dos filas.
- Nada de grillas de tarjetas iguales, gradientes decorativos ni etiquetas en MAYÚSCULAS. Botones con verbos concretos.
- Títulos con `letter-spacing` de -0.03em como mínimo: a 390 px las palabras se tienen que leer separadas.
- Responsive (390 px y 1440 px) y accesible: estado nunca solo con color, foco visible, contraste AA, área de texto con `<label>`.

### 12.2 Cómo corre en el navegador (`lib/navegador/`)
1. La página lee el archivo con `File.arrayBuffer()` o toma el texto.
2. Manda los bytes a un **Web Worker** (`new Worker(new URL('./analizador.worker.ts', import.meta.url), { type: 'module' })`), que corre `leerEntrada` y devuelve el `MensajeLeido` y `dominiosAConsultar`.
3. La página llama a `POST /api/dominios` con **solo** esa lista, sacando los dominios cuya terminación no es ICANN según `tldts` (como los `.example`), que quedan `sin_datos`. Si la lista queda vacía, no llama. Tiempo máximo 10 s; si falla, todos los dominios quedan `sin_datos`. `/ejemplo` no llama nunca.
4. El worker (o la página) corre `armarInforme` y se muestra.
5. El tiempo máximo del worker es 15 s y cuenta **solo su trabajo** (leer e informar), no la consulta a `/api/dominios`, que tiene su propio límite de 10 s. Si el worker no responde a tiempo → `worker.terminate()` y error «El análisis tardó demasiado. Probá con otro formato o escribinos.»
- Nada se guarda en `localStorage`, `sessionStorage`, IndexedDB, cookies ni en la URL. El área de texto con `autoComplete="off"` y `spellCheck={false}`.

## 13. Seguridad de la herramienta
- **El contenido no sale del navegador.** Solo `/api/dominios` recibe datos, y son nombres de dominio. Un test con `fetch` simulado verifica que el navegador no hace otro pedido.
- **Nunca se abre un enlace del mensaje:** no se hace `fetch`, ni prefetch, ni vista previa; los enlaces se muestran neutralizados como texto.
- **Nunca se renderiza el HTML del mensaje.** Prohibido `dangerouslySetInnerHTML`, `innerHTML`, `srcdoc` e `iframe` con contenido del mensaje. Todo lo que viene del mensaje (nombre visible, asunto, nombres de archivo, texto) se muestra como texto de React. Un test busca `dangerouslySetInnerHTML` en el repo y falla si aparece (salvo el script del nonce, si hiciera falta, en una lista permitida).
- **Nunca se abren ni ejecutan los adjuntos** (sección 6.4).
- **Límites contra mensajes armados para colgar la herramienta:** tamaño máximo, límites de postal-mime, máximo de partes, de enlaces, de adjuntos y de nombres por ZIP, Web Worker con tiempo máximo.
- **`/api/dominios`** (`lib/servicio/` + `lib/consultas/`):
  - `POST` con `{ dominios: string[] }` validado con Zod: de 1 a 10, cada uno normalizado como en el chequeo (sin IPs, sin `localhost`, terminación ICANN, máximo 253 caracteres). Respuesta `200` `{ resultados: Record<string, DatosDominio> }`; `400` si no valida; `429` con `Retry-After`.
  - **Existe:** consulta NS del dominio con `Resolver` (`1.1.1.1` y `8.8.8.8`, 3 s, 2 intentos). `ENOTFOUND` → `false`; con respuesta → `true`; timeout o `SERVFAIL` → `sin_datos`.
  - **Registrado:** RDAP. El archivo de IANA `https://data.iana.org/rdap/dns.json` se baja una vez y queda en memoria 24 h. Si la terminación no está (hoy `.uy` no está) → `registrado: null`. Si está: `GET {base}domain/{dominio}` con `Accept: application/rdap+json`, 5 s, respuesta de hasta 256 KB, hasta 2 redirecciones solo `https:`. Fecha = evento `registration` de `events`. `404` → `{ ok: true, valor: null }`.
  - **Guardia SSRF** en toda conexión (bootstrap y RDAP): la del chequeo (copiala de `referencia/consultas/`): resolver, validar que todas las IPs sean `unicast` públicas, conectar a la IP validada, validar cada redirección, solo puerto 443.
  - Límite: 30 pedidos por IP cada 10 minutos y 120 por minuto en total, en memoria. Caché por dominio 1 hora, máximo 2000 entradas. Tiempo máximo total del pedido: 8 s.
  - Sin CORS. `Cache-Control: no-store`. Logs solo con duración y códigos de error: **nunca** dominios ni IPs.
- **Encabezados propios:** CSP con nonce por pedido en **todas las páginas HTML, también la 404**, como en el chequeo (`proxy.ts`; el `matcher` excluye solo `api`, `_next/static`, `_next/image`, el ícono y la imagen Open Graph): `default-src 'self'`; `script-src 'self' 'nonce-…' 'strict-dynamic'` (en Fase 3 se suma `'wasm-unsafe-eval'` para el lector de QR); `connect-src 'self'`; `img-src 'self' data:` (así ninguna imagen remota se puede cargar); `worker-src 'self' blob:`; `object-src 'none'`; `base-uri 'none'`; `form-action 'self'`; `frame-ancestors 'none'`. Además `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, HSTS y `poweredByHeader: false`.
- `SECURITY.md`. CI con gitleaks y CodeQL; Dependabot semanal.

## 14. Modo ejemplo
- `/ejemplo` y `npm run analizar -- test-data/mensajes/brou-puntos.eml --sin-red --ahora 2026-12-02T15:00:00Z` analizan datos guardados, sin red.
- Los mensajes inventados usan dominios `.example` (RFC 2606), IPs de documentación (`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`) y, cuando hace falta, los dominios oficiales de la lista de marcas (como el sitio verdadero que el phishing imita).

## 15. Consola (`scripts/analizar.ts`)
- `npm run analizar -- mail.eml` → informe en la terminal con colores (respetar `NO_COLOR`): veredicto, marca, señales con evidencia neutralizada, lo que no se pudo revisar.
- `--texto "…"` en lugar de archivo; `--remitente x` para el remitente manual.
- `--json` → el `Informe` en JSON.
- `--sin-red` → no consulta dominios (todo `sin_datos`).
- `--red test-data/red/x.json` → datos de dominios inventados.
- `--ahora 2026-12-02T15:00:00Z` → fecha fija.
- Con red, usa `lib/consultas/` directamente (sin el límite del servicio).

## 16. API para más adelante
No hay API de análisis en el servidor: el contenido no sale del navegador. El buzón de reporte para clientes (roadmap) va a usar el mismo motor (`leerEntrada` + `armarInforme`) del lado del servidor, con otras reglas de privacidad. Por eso el motor no puede depender del DOM.

## 17. Privacidad
- Nada del mensaje se guarda ni se manda: ni en el servidor, ni en el navegador, ni en logs.
- `/api/dominios` no guarda nada fuera de la caché en memoria de 1 hora.
- La página explica en una línea qué se manda y qué no (sección 12).
- README: Ley 18.331 de Uruguay como marco que el diseño tiene en cuenta (sin afirmar certificaciones).

## 18. Datos de prueba
En `test-data/`, todo inventado. Fecha de referencia: **miércoles 02/12/2026 12:00 en Montevideo** (`2026-12-02T15:00:00Z`).
- `test-data/mensajes/<nombre>.eml`, `.msg` o `.txt`; `test-data/red/<nombre>.json` (opcional); `test-data/esperado/<nombre>.json` con `veredicto`, `marca`, la lista **completa** de señales (`codigo` + `peso`) y `faltan`. **El esperado se escribe a mano según la tabla, no generándolo con el motor.**
- Sin `red/<nombre>.json`, los dominios a consultar quedan `sin_datos`.
- **Nunca malware real.** Un «programa» de prueba son los bytes `MZ` seguidos de `esto no es un programa`. Los ZIP se arman en el test con `fflate.zipSync` o se guardan en base64 con nombres inventados; el ZIP «cifrado» se arma poniendo el bit de cifrado a mano.

| # | Archivo | Qué tiene | Esperado |
|---|---|---|---|
| 1 | `brou-puntos.eml` (el de `/ejemplo`) | «BROU Puntos» `<puntos@brou-beneficios.example>`, sin autenticación. Asunto «Tus puntos BROU vencen hoy». HTML: «Estimado cliente, tus puntos vencen hoy. Ingresá con tu usuario y contraseña para canjearlos.» Enlace con texto «www.brou.com.uy» a `http://brou-beneficios.example/ingreso` | `peligroso`, marca `brou`. Señales: `remitente.parecido_a_marca` alta, `enlace.texto_enganoso` alta, `enlace.parecido_a_marca` alta, `contenido.pide_credenciales` alta, `enlace.sin_cifrar` baja, `contenido.urgencia` baja, `contenido.gancho` baja, `contenido.saludo_generico` baja. Faltan: `autenticacion`, `antiguedad` |
| 2 | `factura-proveedor.eml` | `facturacion@proveedor-ficticio.example`, `dmarc=pass`. «Te adjuntamos la factura de noviembre. Podés pagarla por transferencia como siempre.» Adjunto `factura-0001-123.pdf` con firma `%PDF` | `sin_senales`, sin marca. Señales: `contenido.pide_pago` baja. Faltan: `antiguedad` |
| 3 | `fraude-gerente.eml` | «Martín Pérez» `<martin.perez.gerencia@gmail.com>`, `dmarc=pass`. Asunto «Urgente». «Necesito que hagas una transferencia hoy mismo a la cuenta que te paso. Es confidencial, estoy en una reunión y no puedo atender llamadas.» Sin enlaces | `peligroso`. Señales: `contenido.pedido_de_dinero_urgente` alta, `contenido.urgencia` baja, `contenido.secreto` baja. Faltan: ninguno |
| 4 | `sms-brou.txt` | «BROU: Tu cuenta fue bloqueada por seguridad. Ingresá a https://brou-uy.example/login y verificá tu identidad en las próximas 24 hs.» | `peligroso`, marca `brou`. Señales: `enlace.parecido_a_marca` alta, `contenido.pide_credenciales` alta, `contenido.urgencia` baja. Faltan: `remitente`, `autenticacion`, `antiguedad` |
| 5 | `sms-correo-paquete.txt` | «Correo Uruguayo: tu paquete está retenido por dirección incompleta. Pagá el arancel de $ 49 en https://bit.ly/ejemplo-envio para reprogramar la entrega.» | `peligroso`, marca `correo`. Señales: `enlace.marca_no_oficial` alta, `enlace.acortado` media, `contenido.cobro_con_gancho` media, `contenido.pide_pago` baja, `contenido.gancho` baja. Faltan: `remitente`, `autenticacion` |
| 6 | `buzon-de-voz-svg.eml` | «Microsoft 365» `<notificaciones@avisos-voz.example>`, `spf=softfail; dkim=none; dmarc=none`. «Tenés un mensaje de voz nuevo. Abrí el archivo adjunto para escucharlo.» Adjunto `mensaje-de-voz.svg` con `<script>` que redirige a `https://avisos-voz.example` | `peligroso`, marca `microsoft`. Señales: `adjunto.pagina_web` alta, `remitente.marca_no_oficial` media, `autenticacion.no_verificado` media. Faltan: `antiguedad` |
| 7 | `factura-html.eml` | `cobranzas@empresa-ficticia.example`, `dmarc=pass`. «Adjuntamos la factura pendiente de pago.» Adjunto `factura-pendiente.html` con un formulario | `peligroso`. Señales: `adjunto.pagina_web` alta, `contenido.pide_pago` baja. Faltan: `antiguedad` |
| 8 | `doble-extension.eml` | `dmarc=pass`. «Te envío el comprobante.» Adjunto `comprobante.pdf.exe` con firma `MZ` | `peligroso`. Señales: `adjunto.ejecutable` alta, `adjunto.nombre_enganoso` alta. Faltan: `antiguedad` |
| 9 | `zip-con-programa.eml` | `dmarc=pass`. «Adjunto los documentos.» `documentos.zip` con `comprobante.pdf.js` y `leeme.txt` | `peligroso`. Señales: `adjunto.comprimido_con_peligro` alta. Faltan: `antiguedad` |
| 10 | `zip-con-clave.eml` | `dmarc=pass`. «Te mando el pedido. La contraseña del archivo es 1234.» `pedido.zip` cifrado con `pedido.pdf` adentro | `peligroso`. Señales: `adjunto.comprimido_cifrado` alta. Faltan: `antiguedad` |
| 11 | `pdf-disfrazado.eml` | `dmarc=pass`. «Va la factura.» `factura.pdf` que en realidad es un ZIP (firma `PK`) con `datos.txt` adentro | `peligroso`. Señales: `adjunto.disfrazado` alta. Faltan: `antiguedad` |
| 12 | `dmarc-falla.eml` | «Banco Ficticio» `<avisos@banco-ficticio.example>`, `spf=fail; dkim=none; dmarc=fail`. «Revisá el movimiento de tu cuenta.» Enlace a `https://banco-ficticio.example/movimientos` | `peligroso`. Señales: `autenticacion.falla` alta. Faltan: `antiguedad` |
| 13 | `responder-a-gmail.eml` | «Ventas - Proveedor Ficticio» `<ventas@proveedor-ficticio.example>`, `dmarc=pass`, `Reply-To: proveedor.ficticio.pagos@gmail.com`. «Les informamos que cambiamos de cuenta bancaria. A partir de ahora, transferir a la nueva cuenta…» | `peligroso`. Señales: `remitente.responder_a_otro` alta, `contenido.cambio_de_cuenta` media. Faltan: `antiguedad` |
| 14 | `nombre-con-direccion.eml` | `"soporte@itau.com.uy" <alertas@envios-masivos.example>`, sin autenticación. Asunto «Actualizá tus datos». «Para seguir usando tu cuenta, actualizá tus datos en el siguiente enlace.» Enlace a `https://actualizacion-datos.example/itau` | `peligroso`, marca `itau`. Señales: `remitente.nombre_con_otra_direccion` alta, `enlace.marca_no_oficial` alta, `contenido.pide_credenciales` media. Faltan: `autenticacion`, `antiguedad` |
| 15 | `safelinks.eml` | «Mesa de ayuda» `<ayuda@empresa-ficticia.example>`, `dmarc=pass`. Asunto «Tu casilla está llena». «Tu casilla está llena. Ingresá acá para ampliarla.» Enlace «Ampliar casilla» envuelto en SafeLinks hacia `https://microsoft-casilla.example/ingreso` | `peligroso`. Señales: `enlace.parecido_a_marca` alta. Faltan: `antiguedad` |
| 16 | `homoglifo.eml` | «Notificaciones» `<notificaciones@aviso-cliente.example>`, `dmarc=pass`. «Tenés un aviso nuevo.» Enlace «Ver detalle» a `https://sаntander.example/aviso` (la «а» es cirílica) | `peligroso`. Señales: `enlace.caracteres_enganosos` alta (con `datos.marca` = `santander`). Faltan: `antiguedad` |
| 17 | `ip-y-arroba.eml` | `dmarc=pass`. «Te dejo los enlaces.» `http://203.0.113.10/factura` y `http://www.itau.com.uy@login-seguro.example/` | `peligroso`. Señales: `enlace.usuario_en_direccion` alta, `enlace.ip` media. Faltan: `antiguedad` |
| 18 | `newsletter.eml` | «Tienda Ficticia» `<novedades@tienda-ficticia.example>`, `dmarc=pass`. Asunto «Solo por 24 horas: 20 % en toda la tienda». Enlace con texto «www.tienda-ficticia.example» a `https://tienda-ficticia.us1.list-manage.com/track/click?u=1`. Relleno `&zwnj;` entre espacios | `sin_senales`. Señales: `contenido.urgencia` baja. Faltan: `antiguedad` |
| 19 | `formulario-google.eml` | «Soporte de correo» `<soporte.correo.ficticio@gmail.com>`, `dmarc=pass`. Asunto «Tu casilla será suspendida». «Verificá tu cuenta de correo en las próximas 24 horas: https://docs.google.com/forms/d/e/ejemplo/viewform» | `peligroso`. Señales: `contenido.pide_credenciales` alta, `enlace.plataforma_gratuita` media, `contenido.urgencia` baja. Faltan: ninguno |
| 20 | `mensaje-normal.txt` | «Hola Juan, te mando el presupuesto que hablamos. Cualquier cosa avisame. Saludos.» | `sin_senales`, sin señales. Faltan: `remitente`, `autenticacion` |
| 21 | `sms-app-banco.txt` | «Tu banco actualizó su aplicación. Descargá la nueva versión acá: https://app-bancaria.example/banco.apk» | `peligroso`. Señales: `enlace.archivo_peligroso` alta. Faltan: `remitente`, `autenticacion`, `antiguedad` |
| 22 | `formulario-en-el-mail.eml` | `<avisos@cobros-online.example>`, `dmarc=pass`. Asunto «Confirmá tu pago». HTML: «Ingresá tu clave para confirmar el pago.» con `<form action="https://cobros-online.example/pagar">` y `<input type="password">` | `peligroso`. Señales: `contenido.formulario` alta, `contenido.pide_credenciales` media, `contenido.pide_pago` baja. Faltan: `antiguedad` |
| 23 | `dominio-reciente.eml` + `red/dominio-reciente.json` | «Cobros» `<facturas@cobros-ya.example>`, `dmarc=pass`. «Te dejamos el enlace para ver tu factura: https://cobros-ya.example/factura/8841». Red: existe, registrado `2026-11-30T10:00:00Z` | `peligroso`. Señales: `remitente.dominio_reciente` alta (`dias` 2). Faltan: ninguno |
| 24 | `dgi-oficial.eml` | «DGI» `<notificaciones@dgi.gub.uy>`, `dmarc=pass`. Asunto «Recordatorio de vencimiento». «Te recordamos que el próximo vencimiento es el 15/12/2026. Podés consultar tu estado de cuenta en https://www.dgi.gub.uy» | `sin_senales`, marca `dgi`, `remitenteVerificado` true, sin señales. Faltan: ninguno |
| 25 | `remitente-inexistente.eml` + `red/remitente-inexistente.json` | «Aviso» `<aviso@dominio-que-no-existe.example>`, sin autenticación. «Revisá el documento.» Red: no existe (NS `ENOTFOUND`, RDAP `404`) | `peligroso`. Señales: `remitente.dominio_inexistente` alta. Faltan: `autenticacion` |
| 26 | `factura-oficial-vence-hoy.eml` | «Antel» `<facturas@antel.com.uy>`, `dmarc=pass`. Asunto «Tu factura vence hoy». HTML: «Tu factura vence hoy. Podés pagarla en antel.com.uy» con el enlace «antel.com.uy» a `https://www.antel.com.uy/pagar` | `sin_senales`, marca `antel`. Señales: `contenido.pide_pago` baja, `contenido.urgencia` baja. Faltan: ninguno |
| 27 | `newsletter-cuotas.eml` | «Tienda Ficticia» `<novedades@tienda-ficticia.example>`, `dmarc=pass`. Asunto «Solo por 24 horas: 12 cuotas sin recargo». «Aprovechá: pagá en 12 cuotas con Mercado Pago.» Enlace a `https://tienda-ficticia.example/ofertas` | `sin_senales`, sin marca. Señales: `contenido.pide_pago` baja, `contenido.urgencia` baja. Faltan: `antiguedad` |
| 28 | `sms-brou-bloqueo.txt` | «BROU: Tu cuenta fue bloqueada. Ingresá a https://seguridad-cuentas.example» | `peligroso`, marca `brou`. Señales: `enlace.marca_no_oficial` alta, `contenido.urgencia` baja. Faltan: `remitente`, `autenticacion`, `antiguedad` |
| 29 | `sharepoint-compartido.eml` | «Juan Pérez (vía SharePoint)» `<no-reply@sharepointonline.com>`, `dmarc=pass`. «Juan compartió un archivo con vos.» Enlace «Abrir» a `https://estudio-ficticio.sharepoint.com/:x:/s/conta/abc` | `sospechoso`, marca `microsoft`. Señales: `enlace.plataforma_gratuita` media. Faltan: ninguno |
| 30 | `whatsapp-ubicacion.txt` | «Te paso la ubicación del local: https://maps.google.com/?q=Montevideo y el catálogo en https://www.mitienda.example/catalogo» | `sin_senales`, sin marca, sin señales. Faltan: `remitente`, `autenticacion`, `antiguedad` |
| 31 | `sms-paquete-sin-marca.txt` | «Tu paquete está retenido. Pagá el envío en https://envios-retenidos.example/pago» | `sospechoso`, sin marca. Señales: `contenido.cobro_con_gancho` media, `contenido.pide_pago` baja, `contenido.gancho` baja. Faltan: `remitente`, `autenticacion`, `antiguedad` |
| 32 | `outlook-inventado.msg` | «Equipo Ficticio» `<avisos@notificaciones.example>`, asunto «Aviso de prueba», `Reply-To` del mismo dominio y `dmarc=pass` en el primer encabezado de autenticación. El HTML enlaza al catálogo del mismo dominio. | `sin_senales`, sin marca ni señales, `remitenteVerificado` true. Falta `antiguedad`. |
| 33 | `qr-en-linea.eml` | «Equipo Ficticio» `<avisos@notificaciones.example>` sin autenticación, con `turnos.png` referenciada por CID. El QR apunta a `https://consulta-catalogo.example/turnos`. | En el navegador, `sospechoso` con `adjunto.qr` media y un enlace de origen `qr`. En consola, `sin_senales` sin señales. En ambos, sin marca, faltan `autenticacion` y `antiguedad`. |
| 34 | `qr-propio.eml` | «Equipo Ficticio» `<avisos@notificaciones.example>`, `dmarc=pass`. «Te mandamos tu entrada.» Imagen `entrada.png` con un QR a `https://notificaciones.example/entrada/123` | En el navegador, `sin_senales`, sin marca ni señales, con el enlace de origen `qr` en «El mensaje». Falta `antiguedad`. En consola, igual |

Tests extra (sin internet):
- **Parecidos:** `br0u.com.uy`, `brou.com`, `brou-seguro.example`, `ebrou-login.example`, `brouseguro.example`, `brou.com.uy.verificacion.example`, `rnicrosoft.example`, `santnader.example` → parecido. `itau.com.uy`, `comunicaciones.itau.com.uy`, `mail.brou.com.uy`, `dgi.gub.uy`, `broucher.example`, `capitaulo.example`, `computer.example` → no.
- **Marca reclamada:** el cuerpo de un mail completo no cuenta; los primeros 160 caracteres de un SMS sí; las siglas solo en mayúsculas («ute» en minúscula no es UTE).
- **Remitente:** «Juan vía Lista <lista@grupos.example>» no dispara `nombre_con_otra_direccion`; un mail de `alguien@outlook.com` que dice «Microsoft» dispara `marca_desde_casilla_gratuita`.
- **Autenticación:** se usa el primer `Authentication-Results` aunque más abajo haya otro con `dmarc=pass`; varias firmas DKIM con una `pass`; formato de Microsoft con `compauth=fail`.
- **Enlaces:** SafeLinks y `google.com/url` se desenvuelven; `mailto:` y `tel:` se ignoran; texto «empresa.example» con `href` a `www.empresa.example` no es engañoso; IP en notación decimal; un dominio suelto en un SMS (`brou-seguro.example/login`) se detecta.
- **Adjuntos:** nombre con U+202E; `factura          .exe`; `.docx` con firma `zip` no es disfraz; ZIP con más de 500 archivos → `truncado`; ZIP roto → `adjunto.comprimido_irregular` media; ZIP benigno concatenado con otro que tiene `factura.exe` → `adjunto.comprimido_con_peligro` alta; ZIP con 1000 bytes inventados antes del comienzo y `factura.exe` adentro → `adjunto.comprimido_con_peligro` alta; ZIP normal, ZIP con descriptores de datos y ZIP64 → sin `comprimido_irregular`; SVG sin script → `adjunto.svg` media.
- **Entrada:** texto copiado de «Mostrar original» con el resumen de Gmail arriba → `mail_completo`; archivo de 26 MB → `muy_grande`; texto vacío → `vacio`.
- **Palabras:** sin distinguir tildes ni mayúsculas; «clave» sola no es `credenciales`; caracteres invisibles entre letras sí, entre espacios no.
- **Veredicto:** 3 medias → `peligroso`; 4 bajas → `sospechoso`; 3 bajas → `sin_senales`.
- **Neutralizar:** `https://a.b.example/x?y=1` → `hxxps://a[.]b[.]example/x?y=1`.
- **Red:** NS con timeout → `sin_datos`; `.uy` sin RDAP → `registrado: null` y `faltan` incluye `antiguedad`; RDAP `404`; bootstrap con URL `http:` → rechazada; RDAP que resuelve a IP privada → rechazado; respuesta de más de 256 KB → cortada.
- **Servicio:** límite de pedidos y caché con reloj falso; más de 10 dominios → `400`.
- **Mensajes armados (se generan en el test, no se commitean):** ZIP con 600 archivos `.txt` y `ultimo.exe` al final → `adjunto.comprimido_con_peligro` alta; remitente `avisos@relleno.example` y un encabezado de 300 KB antes de un cuerpo con `https://brou-seguro.example` → `contenido.lectura_parcial` media y veredicto `sospechoso`; 40 niveles de multipart → `contenido.lectura_parcial`; mail sin `From` → `faltan` incluye `remitente`.

## 19. Calidad
- Tests de cada evaluador (todos los casos de la sección 18), de `leerEntrada`, de los parecidos, de las palabras, de `armarInforme`, de `neutralizar`, de la red falsa, del servicio y de la API.
- **Los tests nunca usan internet.** Si se agregan pruebas con dominios reales, van en `npm run test:red`, fuera del CI.
- Test de privacidad (Fase 2): con `fetch` simulado, analizar un mensaje en el cliente hace a lo sumo un pedido, a `/api/dominios`, con solo nombres de dominio en el cuerpo.
- GitHub Actions: `npm ci`, lint, typecheck, test y build en cada push y PR.

## 20. README (portfolio)
En español, con este orden:
1. Título + una línea: «Pegá un mail o un mensaje sospechoso y en segundos sabés si es phishing y por qué.»
2. Badge de CI.
3. GIF o captura (marcador `docs/demo.gif`).
4. **El problema** (3 viñetas, con el dato de CERTuy de la sección 2) y **qué revisa** (las 5 categorías en una tabla: qué mira, por qué importa).
5. **Probalo:** enlace a la demo (marcador) y a `/ejemplo`.
6. **Privacidad primero:** el mensaje se analiza en el navegador; solo salen nombres de dominio. Diagrama Mermaid: navegador (leer → evaluar → informe) y servidor (solo dominios → DNS y RDAP).
7. **Decisiones técnicas:** motor puro que funciona en el navegador y en Node, nunca abrir enlaces ni adjuntos ni mostrar el HTML, «no existe» distinto de «no se pudo consultar», guardia SSRF, códigos estables, listas como datos.
8. **Uso responsable:** resultados orientativos que no reemplazan a un especialista; no guarda datos; Ley 18.331 como marco que el diseño tiene en cuenta (sin afirmar certificaciones).
9. **Correr localmente** en 3 comandos y **usar la consola**.
10. Roadmap (sección 22).
11. Autor: **RAON** — Juan Martín Rampa Lanese (JuanMa), con LinkedIn `https://www.linkedin.com/in/juanmartinrampa` y marcadores para web y contacto.
12. Licencia: «© 2026 RAON. Todos los derechos reservados. El código se publica para mostrar el trabajo; para usarlo en tu negocio, contactanos.» (sin archivo de licencia open source).

---

## 21. Fases

### Fase 1 — Motor, consultas y consola
- [x] Proyecto Next.js + TypeScript strict + Tailwind + shadcn/ui + Vitest + ESLint + Prettier
- [x] `.gitignore` (incluye `*.eml` y `*.msg` fuera de `test-data/`), `.env.example` (`NEXT_PUBLIC_WHATSAPP=59800000000`), `SECURITY.md`, README inicial
- [x] CI (lint, typecheck, test, build), gitleaks, CodeQL y Dependabot
- [x] `lib/leer`: tipo de entrada, postal-mime con límites, autenticación, HTML con htmlparser2, enlaces (desenvolver, extraer de texto), adjuntos (firma, SHA-256, ZIP, HTML/SVG como texto) (sección 6)
- [x] `lib/listas` y `lib/marcas`: listas, marcas, marca reclamada, parecidos y esqueleto (secciones 7 y 8)
- [x] `lib/evaluar`: palabras y las señales de las 5 categorías (sección 9)
- [x] `lib/informe`: `armarInforme`, veredicto, orden, `faltan`, `dominiosAConsultar` (sección 10)
- [x] `lib/textos`: textos por código, veredictos, qué hacer, palabras, `neutralizar`, fechas (sección 11)
- [x] `lib/consultas`: DNS (NS), bootstrap de IANA, RDAP y guardia SSRF reutilizada del chequeo (sección 13)
- [x] `test-data/` con los 25 casos y sus esperados escritos a mano
- [x] Tests de la sección 18
- [x] Consola `npm run analizar` con `--texto`, `--remitente`, `--json`, `--sin-red`, `--red` y `--ahora` (sección 15)

#### Correcciones de la revisión (2026-12-02)
- [x] `contenido.pedido_de_dinero_urgente` solo si pide transferir plata o cambiar de cuenta (flag nuevo `transferencia`) y nunca con `remitenteOficialVerificado`; «Mercado Pago» no cuenta como pago (secciones 9.1 y 9.6). Hoy un newsletter «Solo por 24 horas… pagá en cuotas» y una factura real de Antel que «vence hoy» salen «Peligroso». Casos 26 y 27
- [x] ZIP: revisar todos los nombres, no solo los primeros 500 (secciones 5, 6.4 y 9.5). Hoy un ZIP con 600 archivos y un `.exe` al final sale «Sin señales claras». Test generado
- [x] Señal `contenido.lectura_parcial` (media) cuando el mail no se pudo leer entero (sección 9.6). Hoy un encabezado de 300 KB hace que el cuerpo no se lea y el resultado sea «Sin señales claras». Tests generados
- [x] `enlace.marca_no_oficial`: también **alta** con `flags.urgencia`, no se emite para plataformas de la misma marca, y `sharepointonline.com` es oficial de Microsoft (secciones 7, 8.1 y 9.4). Hoy un aviso real de SharePoint sale «Peligroso» y «BROU: tu cuenta fue bloqueada, ingresá a…» sale «Sospechoso». Casos 28 y 29
- [x] El sitio oficial de la marca se muestra sin neutralizar (sección 10). Hoy la consola dice «Su sitio oficial es brou[.]com[.]uy»
- [x] `faltan` incluye `remitente` también en un mail sin `From` (sección 10)
- [x] `package.json` sin `latest`: versiones con `^` según `package-lock.json`, salvo `postal-mime`, que queda fija (sección 3)
- [x] El test de casos pasa de 25 a 29 mensajes, con los esperados nuevos escritos a mano

### Fase 2 — Web
- [x] `lib/servicio`: `obtenerDatosDominios` con caché, límite de pedidos y tiempo máximo
- [x] `POST /api/dominios` (sección 13) con tests de códigos de respuesta y red falsa
- [x] `lib/navegador`: Web Worker con tiempo máximo y llamada a `/api/dominios` (sección 12.2)
- [x] `/` con las dos pestañas, ayuda para conseguir el mail completo, `<noscript>` y resultado completo (sección 12)
- [x] Tira de categorías, señales con evidencia neutralizada, desplegables «El mensaje» y «Datos técnicos», hash con VirusTotal, WhatsApp
- [x] `/ejemplo` sin red
- [x] Pantallas de error
- [x] Vista de impresión A4
- [x] Encabezados de seguridad con CSP con nonce, imagen Open Graph fija, `metadataBase` desde variables, `app/icon.svg`
- [x] Test de privacidad (sección 19) y test que prohíbe `dangerouslySetInnerHTML`
- [x] Diseño de la sección 12.1, revisado a 390 px y a 1440 px
- [x] Instrucciones de deploy en Vercel en el README

#### Correcciones de la revisión (2026-12-02)
- [x] Marca en modo texto sin URLs ni dominios (sección 8.2). Hoy «Te paso la ubicación: https://maps.google.com/… y el catálogo en https://www.mitienda.com.uy/catalogo» sale «Dice ser de Google» y «Sospechoso». Caso 30
- [x] Señal `contenido.cobro_con_gancho` media (sección 9.6). Hoy «Tu paquete está retenido. Pagá el envío en https://…» sale «Sin señales claras». Caso 31; cambia el esperado del caso 5
- [x] Las `notas` del informe visibles en el resultado (sección 12). Hoy «El nombre que aparece en un SMS se puede falsificar» queda dentro de «Datos técnicos», cerrado
- [x] Los 15 s del worker cuentan solo su trabajo, no la consulta (sección 12.2). Hoy una lectura de 6 s más una consulta de 10 s termina en «El análisis tardó demasiado» y se pierde el informe
- [x] CSP con nonce en todas las páginas HTML, también la 404 (sección 13). Hoy el `matcher` cubre solo `/` y `/ejemplo`
- [x] Títulos con `letter-spacing` de -0.03em como mínimo (sección 12.1). Hoy, con -0.085em, «mail o un» se lee «mailoun» a 390 px
- [x] «Qué hacer ahora» con los textos de la sección 11: el paso 3 dice cómo reportar a CERTuy (formulario en gub.uy o cert@cert.uy) y el paso 4 termina en «y escribinos»
- [x] Tests: casos 30 y 31 con sus esperados escritos a mano, esperado del caso 5 actualizado (el test de casos pasa de 29 a 31), lectura de 6 s más consulta de 10 s → informe sin error, worker colgado 15 s → error de tiempo, y la 404 con CSP

### Fase 3 — Formatos extra y pulido de portfolio
- [x] Archivos `.msg` de Outlook con `@kenjiuno/msgreader`: usar sus `headers` y su cuerpo para armar el mismo `MensajeLeido`; caso de prueba con un `.msg` inventado
- [x] Códigos QR en imágenes adjuntas o `inline` con `zxing-wasm`, solo en el navegador, con el `.wasm` servido desde `public/` (nunca desde un CDN) y `'wasm-unsafe-eval'` en la CSP. Cada QR se analiza como enlace de origen `qr` y suma la señal `adjunto.qr` (media): «Tiene un código QR: se usan para que abras el enlace en el celular, donde es más difícil ver la dirección.» Imágenes de hasta 5 MB, máximo 10 imágenes. En la consola, sin QR (anotarlo)
- [x] `docs/REGLAS.md` con el catálogo de señales (código, peso, regla, por qué) generado a partir de `lib/textos` con un script, para que no se desactualice
- [x] README final completo (sección 20) con los diagramas Mermaid

#### Correcciones de la revisión (2026-12-02)
- [x] QR: leer el tamaño de la imagen antes de decodificarla y saltear las de más de 16 MP; tope de 5 s para toda la lectura de QR; aviso `qr_incompleto` (sección 9.5). Hoy un mail de 440 KB con 10 imágenes PNG de 12000 × 12000 obliga a decodificar 5,7 GB de píxeles: tarda 4 s en una computadora y en un celular puede terminar en «El análisis tardó demasiado», sin informe. Así un phishing puede esquivar el análisis
- [x] `adjunto.qr` no se emite con remitente verificado y QR a su propio dominio u oficial de la marca, y un QR sin enlace no suma señal (sección 9.5). Hoy cualquier mail legítimo con una entrada o un turno en QR sale «Sospechoso». Caso 34
- [x] README: LinkedIn `https://www.linkedin.com/in/juanmartinrampa` (sección 20)
- [x] Tests: caso 34 con su esperado escrito a mano (el QR se puede simular con el lector inyectable de `recolectarQr`), imagen PNG de 12000 × 12000 que se saltea sin llamar al decodificador, lector de QR que tarda más de 5 s → informe sin error y con `qr_incompleto`, y QR sin enlace → sin `adjunto.qr`. Actualizá `docs/REGLAS.md` con el script

### Auditoría de seguridad — Correcciones de la revisión (2026-12-02)
- [x] ZIP concatenado o con datos antes del comienzo (secciones 6.4 y 9.5). Hoy un ZIP benigno seguido de otro con `factura.exe`, o un ZIP con bytes de relleno adelante, sale «Sin señales claras» (solo `adjunto.comprimido` baja), pero WinRAR y 7-Zip lo abren y muestran el `.exe`. Es una técnica conocida para esquivar antivirus. Recorrer los encabezados locales para `peligrosos` y nueva señal `adjunto.comprimido_irregular` (media) para el ZIP que no se puede leer
- [x] Tests de la sección 18 (Adjuntos), con los ZIP armados en el test con `fflate.zipSync` y concatenados a mano. Actualizá el test del adjunto `roto.zip` y regenerá `docs/REGLAS.md` con el script

## 22. Fuera de alcance (roadmap)
- **Reputación de enlaces en servicios externos.** La API de Google Safe Browsing es solo para uso no comercial; para un uso comercial Google ofrece Web Risk, que es pago. Evaluarlo cuando haya un cliente que lo pague.
- Abrir adjuntos en un entorno aislado, leer PDFs (enlaces y QR adentro de un PDF).
- Analizar capturas de pantalla (OCR).
- **Buzón de reporte para clientes con abono:** reenviar el mail sospechoso como adjunto a una casilla de RAON y recibir el informe. Va con la vigilancia mensual.
- Explicación con IA (implica mandar el contenido a un proveedor externo: hay que resolver la privacidad antes).
- Extensión para Gmail u Outlook.
- Detectar suplantación de personas concretas de la empresa (necesita la lista de empleados del cliente).
- Historial y cuentas de usuario.

## 23. Registro de avances
<!-- Codex: agregá una entrada por fase. Formato:
### Fase N — AAAA-MM-DD
- Hecho: ...
- Decisiones: ...
- Probar a mano: ...
-->

### Fase 1 — 2026-12-02

- Hecho: base de Next.js, TypeScript estricto, Tailwind y configuración de shadcn/ui, con ESLint, Prettier, Vitest, CI, Gitleaks, CodeQL y Dependabot. Se implementaron el lector de mensajes, las cinco categorías de señales, el informe, las consultas DNS/RDAP y la consola. Los 25 esperados de la sección 18 se transcribieron a mano. Los mensajes y los adjuntos son inventados, y todas las pruebas de red usan dobles.
- Decisiones: se reutilizaron la guardia SSRF y el resolvedor del chequeo de dominio. El transporte HTTPS fija la IP validada, comprueba el certificado y limita la respuesta. Se distingue NXDOMAIN de un error o una respuesta sin registros NS. El analizador de Python quedó como referencia conceptual. Se usa el veredicto por peso de la SPEC y Return-Path queda como dato técnico.
- Decisiones de lectura: límites MIME de 24 niveles, 256 partes y 256 KiB de encabezados. Los mails reenviados como adjuntos se tratan como adjuntos. Si PostalMime rechaza un mensaje por un límite, se intenta recuperar un prefijo acotado o los encabezados exteriores. Se fijó la versión de PostalMime para distinguir las partes HTML y texto originales, porque su salida pública puede sintetizar una representación a partir de la otra. Se agregó `casilla` a la lista de palabras del parecido de dominios para que la regla cubra el caso 15 (`microsoft-casilla.example`), con un test. Se conservó el esperado de la tabla.
- Decisiones de infraestructura: el build usa Webpack por un fallo de Turbopack al iniciar PostCSS en Windows. La página base permite compilar Next.js. La interfaz de análisis, las rutas de la Fase 2 y los formatos extra siguen pendientes según el orden de la SPEC.
- Probar a mano: correr el ejemplo `npm run analizar -- test-data/mensajes/brou-puntos.eml --sin-red --ahora 2026-12-02T15:00:00Z`. Revisar que diga «Peligroso», muestre la dirección neutralizada y liste la autenticación y la antigüedad como datos faltantes. Correr `npm run analizar -- test-data/mensajes/dominio-reciente.eml --red test-data/red/dominio-reciente.json --ahora 2026-12-02T15:00:00Z --json` y revisar la señal de dominio reciente con 2 días. Probar también `npm run analizar -- --texto "Tu cuenta fue bloqueada" --remitente BROU --sin-red`.
- Antes de publicar: confirmar los dominios oficiales pendientes de la sección 8, revisar la redacción con otra persona y confirmar en GitHub que corren los flujos de CI y seguridad en el repositorio remoto.

### Fase 1 — Correcciones de la revisión del 2026-12-02

- Hecho: se distinguieron los pagos de las transferencias y se ajustaron las señales de urgencia, links de marca y lectura parcial. Se agregó `sharepointonline.com` a Microsoft, se registraron las plataformas de Microsoft y Google y se marcó como faltante el remitente en mails sin `From`. La consola muestra el dominio oficial tal cual y los enlaces del mensaje neutralizados.
- Hecho: se transcribieron a mano los esperados de los casos 26 a 29. El ZIP grande, los mails con límites de lectura y el mail sin `From` se arman en memoria dentro de los tests. El manifiesto y el lockfile ahora declaran rangos a partir de las versiones ya resueltas, con PostalMime fijo.
- Decisiones: se omiten las menciones de Mercado Pago sin desplazar las posiciones de la evidencia. Se conservan los límites MIME y la recuperación parcial existentes. El ZIP mantiene hasta 500 nombres para mostrar y hasta 20 nombres peligrosos detectados en todo el directorio, sin descomprimir.
- Probar a mano: corré `npm run analizar -- test-data/mensajes/factura-oficial-vence-hoy.eml --sin-red` y repetilo con `newsletter-cuotas.eml` y `sharepoint-compartido.eml`. Los primeros dos deben dar «Sin señales claras» y SharePoint «Sospechoso». Corré `npm run analizar -- --texto "BROU: Tu cuenta fue bloqueada. Ingresá a https://seguridad-cuentas.example" --sin-red` y confirmá «Peligroso», el sitio oficial `brou.com.uy` y el destino del mensaje neutralizado.

### Fase 2 — 2026-12-02

- Hecho: se implementaron las dos entradas de la web, el Worker de lectura e informe, los cuatro estados de error, la tira de categorías, el detalle del mensaje, los datos técnicos y la impresión A4. `/ejemplo` usa el mail BROU inventado y la fecha fija.
- Hecho: se implementó `POST /api/dominios` con validación Zod, caché y límites en memoria. Reutiliza las consultas DNS y RDAP de la Fase 1 con su guardia SSRF. Se agregaron pruebas con red simulada para los límites, la API, el Worker y el único pedido del navegador, además de una prueba que prohíbe renderizar HTML sin escapar. El proxy sigue el patrón de nonce por pedido del chequeo de dominio.
- Decisiones: el ejemplo se prepara en el servidor a partir del archivo inventado. En el flujo interactivo el contenido y el resultado quedan en memoria del navegador. El identificador para la cuota por IP se calcula con una clave efímera sobre el encabezado confiable de Vercel. En local los pedidos comparten una cuota. El contacto por WhatsApp se habilita con un número real en `NEXT_PUBLIC_WHATSAPP`. La navegación principal carga un documento nuevo para descartar el estado y obtener otro nonce.
- Verificación: se recorrieron las dos pestañas, los cuatro errores, los tres veredictos, los adjuntos y el ejemplo en Chrome a 1440 × 900 y 390 × 844. Se revisaron los PDF A4 del ejemplo y de un informe con adjunto. El verificador estético genérico pide un título y composiciones de portada distintos de los definidos en la sección 12. Se mantuvo el alcance de la SPEC. El build y las pruebas con Chrome se hicieron fuera del sandbox de Windows por sus restricciones sobre `.next` y localhost.
- Probar a mano: corré `npm run dev`. Pegá el contenido de `test-data/mensajes/sms-brou-bloqueo.txt`, probá «Analizar otro mensaje» y subí `test-data/mensajes/doble-extension.eml` para revisar el hash. En `/ejemplo`, imprimí con los desplegables cerrados y comprobá que aparezcan abiertos en el PDF. En el despliegue, configurá el número de RAON y verificá que WhatsApp abra el mensaje genérico. Antes de publicar, confirmá los menús de Gmail y Outlook, los dominios oficiales pendientes y la redacción con una persona.

### Fase 2 — Correcciones de la revisión del 2026-12-02

- Hecho: el modo texto omite las direcciones al buscar la marca reclamada. Se agregó la señal media de cobro con gancho y se escribieron a mano los esperados de los casos 5, 30 y 31 según la tabla. Las notas quedan visibles en el informe, los títulos respetan el límite de espaciado y la guía explica cómo reportar a CERTuy.
- Decisiones: se conserva el corte de 160 caracteres sobre el texto original antes de buscar palabras de marca. El Worker comparte sus 15 s entre lectura e informe. La consulta tiene su propio límite de 10 s. El proxy aplica el nonce por pedido a todas las páginas HTML, incluida la 404, y excluye la API y los recursos enumerados en la sección 13.
- Verificación: pasaron lint, tipos, los 130 tests, el build y el chequeo de formato. Se revisaron el inicio y el informe del caso 31 en Chrome a 1440 × 900 y 390 × 844, sin desborde horizontal. La 404 de producción devolvió una CSP cuyo nonce coincide con el de sus scripts y cambia entre pedidos.
- Probar a mano: corré `npm run dev` y pegá por separado los mensajes de `test-data/mensajes/whatsapp-ubicacion.txt` y `test-data/mensajes/sms-paquete-sin-marca.txt`. El primero debe dar «Sin señales claras» sin reclamar la marca Google. El segundo debe dar «Sospechoso» y mostrar la nota del SMS con «Datos técnicos» cerrado. En ese informe, revisá el paso de CERTuy y abrí «Si ya hiciste clic o pusiste datos» para leer el cierre «y escribinos».

### Fase 2 — Revisión de las correcciones (2026-12-02)

- Hecho en la revisión: `app/not-found.tsx` propia, en español y con el diseño del sitio. La 404 que trae Next.js usa estilos en línea que la CSP con nonce bloquea, y salía en inglés y sin formato.
- Verificado: 130 tests, lint, tipos, formato y build. La 404 a 390 y 1440 px no tiene errores de CSP en la consola. Los casos 5, 30 y 31 dan lo esperado y la nota del SMS se ve sin abrir «Datos técnicos».
- Probar a mano: abrí `http://localhost:3000/cualquier-cosa` y confirmá que diga «No encontramos esta página» con el botón «Analizar un mensaje».

### Fase 3 — 2026-12-02

- Hecho: la web y la consola aceptan `.msg`. El lector de Outlook reutiliza el procesamiento de encabezados, cuerpo y adjuntos del motor. Se agregaron dos mensajes inventados y se escribieron a mano sus esperados para el motor sin lector QR. El QR del caso 33 también se verificó con el WASM real en un test sin red.
- Hecho: se completó el README con el diagrama Mermaid y se generó `docs/REGLAS.md` a partir de `lib/textos`. CI comprueba que el catálogo esté actualizado. Quedan los marcadores de la captura, el badge de CI y las direcciones pendientes de publicación.
- Decisiones: se agregó el polyfill de `Buffer` para que la dependencia de lectura de texto ANSI de Outlook funcione en el bundle del navegador. Para el QR, el Worker decodifica hasta 10 imágenes raster de 5 MiB cada una, incluidas las MIME con CID y las imágenes Base64 del cuerpo. Cada destino nuevo pasa por las reglas de enlaces. Para un QR sin URL se muestra el nombre de la imagen como evidencia. La consola omite la lectura de QR.
- Decisiones de CSP: `npm run dev` y `npm run build` copian el WASM de la dependencia instalada a `public/zxing_reader.wasm`. El lector solicita ese archivo desde el mismo origen. El único permiso agregado a la CSP fue `'wasm-unsafe-eval'` en `script-src`.
- Verificación: pasaron lint, tipos, 137 tests, build, formato y el chequeo del catálogo. En Chrome con el build de producción, el `.msg` mostró sus encabezados y su cuerpo. El mail con QR dio «Sospechoso» y mostró el enlace neutralizado. Chrome registró un solo GET local del WASM, sin pedidos externos ni errores de CSP.
- Probar a mano: corré `npm run dev` y subí `test-data/mensajes/outlook-inventado.msg`. En «El mensaje», revisá el asunto «Aviso de prueba» y el enlace al catálogo. Subí `test-data/mensajes/qr-en-linea.eml` y confirmá «Tiene un código QR» junto a `hxxps://consulta-catalogo[.]example/turnos`. En Red de DevTools, revisá que `/zxing_reader.wasm` se sirva desde el sitio. En la consola, corré `npm run analizar -- test-data/mensajes/qr-en-linea.eml --sin-red` y confirmá «Sin señales claras». Antes de publicar, completá los marcadores del README y verificá la ayuda de Outlook de escritorio con el flujo de guardar un mensaje como `.msg`.

### Fase 3 — Correcciones de la revisión del 2026-12-02

- Hecho: antes de decodificar, se leen las dimensiones de PNG, JPEG, GIF, BMP y WebP. Se omiten las imágenes por encima de 16 millones de píxeles, 5 MiB o del cupo de 10. Cuando queda alguna sin revisar, «Datos técnicos» muestra el aviso `qr_incompleto`.
- Hecho: con DMARC válido se omite `adjunto.qr` si todos los destinos son del dominio organizacional del remitente u oficiales de la marca reclamada. Los enlaces siguen visibles y pasan por sus propias reglas. Los QR sin enlace se listan por nombre de imagen con su contenido fuera del informe. Se agregó el caso 34 con el esperado escrito a mano, se corrigió el enlace de LinkedIn y se regeneró `docs/REGLAS.md`.
- Decisiones: la decodificación corre en un Worker hijo. El Worker del análisis puede terminarlo a los 5 s incluso si el WASM sigue ocupado. Se conservan los enlaces obtenidos antes del vencimiento. Si un enlace ya estaba en el cuerpo, se mantiene una sola copia y se tiene en cuenta su destino para la regla de QR.
- Verificación: pasaron lint, tipos, 151 tests, build, formato y el chequeo del catálogo generado. En Chrome con el build de producción se verificaron los casos 33 y 34. Al detener el Worker de QR se obtuvo el informe a los 5 s con el aviso visible y el WASM se cargó desde el mismo sitio durante las lecturas completas.
- Probar a mano: corré `npm run dev` y subí `test-data/mensajes/qr-propio.eml`. Debe decir «Sin señales claras» y mostrar `hxxps://notificaciones[.]example/entrada/123` con la indicación «código QR» en «El mensaje». Comparalo con `test-data/mensajes/qr-en-linea.eml`, que debe decir «Sospechoso». Para ver el aviso, bloqueá o pausá la carga del lector WASM durante el análisis de una imagen y abrí «Datos técnicos».

### Auditoría de seguridad — 2026-12-02

- Inyección: se probaron nombres visibles, asuntos, adjuntos, texto y enlaces con etiquetas, atributos de eventos, `javascript:` y controles Unicode. Los campos se siguen mostrando como texto. Se amplió la neutralización para hacer visibles los controles, incluidos los de dirección y los separadores Unicode.
- Límites: se probaron encabezados grandes, anidamiento MIME profundo, 3500 partes, 3500 enlaces y un ZIP con más de 3500 nombres. El lector ZIP valida que el directorio declarado coincida con el intervalo real y los nombres locales. Usa ese mismo registro al pasarle el directorio a `fflate` y nunca descomprime su contenido. En la web la vista previa del cuerpo muestra hasta 64 Ki unidades UTF-16. El motor conserva su presupuesto de lectura y evalúa el texto que pudo recuperar.
- Red y privacidad: se verificaron los límites de 30 pedidos por cliente y 120 globales, `Retry-After`, y la ausencia de logs de datos del mensaje en la aplicación. Los pedidos que el navegador identifica como `cross-site` o `same-site` reciben `403` antes de consumir cuota. La red simulada cubrió IPv4 privadas, loopback, link-local, IPv6 privada y mapeada, una IPv6 pública, redirecciones RDAP y un cambio de DNS al redirigir. Se comprobó que se mantiene la IP validada en cada conexión.
- Historial y dependencias: `npm audit` devolvió cero vulnerabilidades conocidas en el lockfile. Gitleaks 8.30.1 no detectó secretos en los siete commits locales alcanzables, incluido el reflog. Se revisaron los 27 archivos de correo históricos. Todos pertenecen a `test-data/mensajes/`; la URL de SharePoint del caso 29 es el ejemplo inventado de la tabla. Hay un `.env.example` de configuración.
- Verificación: pasaron lint, tipos, 191 tests, build y formato. En Chrome con el build de producción se observó un único POST de datos, interceptado localmente, con solo nombres de dominio. Se verificaron la falta de persistencia, el HTML inerte, una imagen remota que quedó sin cargar y los encabezados de la 404. El escaneo del árbol de trabajo encontró claves generadas por Next.js en `.next/`. Se comprobó que esa carpeta está ignorada y que sus archivos no están versionados.
- Alcance pendiente: el checkout no tiene un remoto configurado. La revisión de logs se hizo sobre la aplicación y no incluyó los logs de infraestructura de Vercel ni historial remoto ausente del checkout.
- Probar a mano: desde `npm run dev`, subí `test-data/mensajes/buzon-de-voz-svg.eml` y confirmá que el adjunto aparezca como metadatos y que la pestaña Red no cargue el contenido del SVG. En el despliegue, revisá los encabezados y el registro de accesos de la plataforma con un mensaje inventado.

### Auditoría de seguridad — Correcciones de la revisión del 2026-12-02

- Hecho: la lectura de adjuntos combina los nombres del directorio central con los encabezados locales. Recupera los nombres peligrosos de ZIP concatenados y de ZIP con relleno inicial. Si el directorio falla y no aparece un nombre peligroso, un ZIP fuera de la excepción de Office recibe `adjunto.comprimido_irregular` (media). Se regeneró `docs/REGLAS.md`.
- Decisiones: se deduplican los nombres peligrosos y se conservan hasta 20. El recorrido local acepta nombres de hasta 1024 bytes y se detiene a los 5000 encabezados. El listado de `fflate` sigue revisando todo el directorio central y guarda los primeros 500 nombres. Cuando el directorio valida los intervalos, el recorrido salta los bytes de los adjuntos internos. Ninguna de las dos lecturas descomprime contenido.
- Verificación: pasaron lint, tipos, los 202 tests, build, formato y el chequeo del catálogo. La consola confirmó «Peligroso» para `zip-con-programa.eml` sin consultas de red.
- Probar a mano: corré `npm run analizar -- test-data/mensajes/zip-con-programa.eml --sin-red` y comprobá «Peligroso». Para comparar con «Sospechoso», subí un `.eml` inventado con un `roto.zip` que contenga solo texto de prueba. Corré `npm test -- tests/revision-auditoria-zip.test.ts` para repetir los casos concatenado, con relleno, descriptor y ZIP64 sin guardar ZIP de prueba.
