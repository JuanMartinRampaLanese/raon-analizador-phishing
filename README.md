# Analizador de phishing RAON

Pegá un mail o un mensaje sospechoso y en segundos sabés si es phishing y por qué.

[![CI](https://github.com/JuanMartinRampaLanese/raon-analizador-phishing/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/JuanMartinRampaLanese/raon-analizador-phishing/actions/workflows/ci.yml)

[Probá el analizador](https://raon-analizador-phishing.vercel.app)

![Recorrido por el analizador: un SMS falso del BROU y el informe de ejemplo](docs/demo.gif)

## El problema

- Los mensajes de phishing se hacen pasar por empresas, organismos o personas que conocés para pedirte plata, credenciales o datos.
- En un celular cuesta ver la dirección completa de un enlace. Un QR también puede ocultar el destino hasta que lo escaneás.
- En el primer semestre de 2026, CERTuy reportó un 25,15 % de phishing para obtener información y un 18,28 % de phishing en su distribución de técnicas observadas. [Estadísticas de CERTuy](https://www.gub.uy/centro-nacional-respuesta-incidentes-seguridad-informatica/datos-y-estadisticas/estadisticas/estadisticas-incidentes-seguridad-informacion-primer-semestre)

## Qué revisa

| Categoría     | Qué mira                                                | Por qué importa                                                                  |
| ------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Remitente     | Nombre, dirección, dominio y adónde va la respuesta     | Un nombre conocido puede esconder otra dirección.                                |
| Autenticación | SPF, DKIM y DMARC en los encabezados                    | El servidor que recibió el mail puede haber detectado una suplantación.          |
| Enlaces       | Destino, texto visible, dominios parecidos y antigüedad | El texto puede anunciar un sitio y la dirección llevar a otro.                   |
| Adjuntos      | Extensiones, firmas de archivo, ZIP y QR                | Un archivo puede estar disfrazado de documento y un QR puede ocultar el destino. |
| Contenido     | Pedidos de plata o credenciales, urgencia y ganchos     | Estas combinaciones pueden presionarte a actuar sin confirmar.                   |

## Probalo

- [Demo pública](https://raon-analizador-phishing.vercel.app): pegá un mensaje sospechoso y mirá el informe.
- [Informe de ejemplo con datos inventados](https://raon-analizador-phishing.vercel.app/ejemplo). En desarrollo abrí [el ejemplo local](http://localhost:3000/ejemplo).

Podés pegar un mail, un SMS o un WhatsApp, o subir un archivo `.eml` o `.msg`.

## Privacidad primero

El mensaje se procesa en un Web Worker. Solo salen los nombres de dominio que el informe necesita consultar. El lector de QR carga su WASM desde el mismo sitio.

```mermaid
flowchart LR
    subgraph Navegador["Navegador"]
        A["Mensaje o archivo"] --> B["Leer en el Web Worker"]
        B --> C["Evaluar señales"]
        C --> D["Mostrar el informe"]
        B --> E["Extraer nombres de dominio"]
    end
    subgraph Servidor["Servidor"]
        F["/api/dominios"] --> G["DNS y RDAP"]
    end
    E -->|"Solo dominios"| F
    G -->|"Existencia y fecha de registro"| C
```

## Decisiones técnicas

- El motor de lectura, evaluación e informe funciona en el navegador y en Node. Los QR se leen en el navegador con un binario WASM local.
- El analizador neutraliza los enlaces y extrae el texto del HTML. Inspecciona los adjuntos en memoria y decodifica imágenes únicamente para buscar QR. Nunca abre enlaces, renderiza el HTML del mensaje ni ejecuta los adjuntos.
- «No existe» y «No pudimos consultarlo» son resultados distintos. RDAP se consulta con una guardia SSRF que valida la IP al conectar y vuelve a validar cada redirección.
- Los códigos de señales son estables. Las listas de marcas y palabras se mantienen como datos. El catálogo se genera desde `lib/textos` con `npm run docs:reglas`. [Catálogo de señales](docs/REGLAS.md)

## Uso responsable

El resultado es orientativo. Si el mensaje pide plata, contraseñas o datos personales, confirmalo por un canal que ya conozcas. La herramienta mantiene el mensaje en memoria hasta que iniciás otro análisis o cerrás la página. El diseño toma como marco la Ley 18.331 de Uruguay.

## Correr localmente

Con Node.js 24 instalado, desde este repositorio:

```sh
npm ci
npm run dev
curl http://localhost:3000/ejemplo
```

También podés abrir [el analizador local](http://localhost:3000) en tu navegador.

### Usar la consola

```sh
npm run analizar -- test-data/mensajes/brou-puntos.eml --sin-red --ahora 2026-12-02T15:00:00Z
npm run analizar -- test-data/mensajes/outlook-inventado.msg --sin-red --json
npm run analizar -- --texto "Hola, te mando el presupuesto" --remitente "Equipo ficticio" --sin-red
```

Usá `--json` para obtener el informe en JSON y `--red ruta.json` para inyectar datos de prueba. `--sin-red` mantiene la consulta de dominios desactivada. La consola analiza `.eml` y `.msg` y omite la lectura de QR.

### Despliegue en Vercel

1. Importá este repositorio como proyecto Next.js y seleccioná Node.js 24.
2. Configurá `NEXT_PUBLIC_WHATSAPP` con el número de atención de RAON en formato internacional, solo dígitos. Usá `NEXT_PUBLIC_SITIO_URL` para indicar el origen público de tu dominio propio.
3. Usá `npm ci` y `npm run build`. El build copia el lector WASM a `public/`. Probá `/ejemplo` y analizá un mensaje inventado con QR desde `/`.

La cuota y la caché de dominios viven en la memoria de cada instancia. Las páginas usan una CSP con nonce por pedido.

## Roadmap

- Evaluar servicios externos de reputación de enlaces para uso comercial.
- Explorar análisis aislado de archivos, lectura de PDF y OCR de capturas.
- Preparar un buzón de reporte para clientes y evaluar explicaciones con IA según sus requisitos de privacidad.
- Considerar extensiones de correo, detección de suplantación de personas de la empresa e historial con cuentas de usuario.

## Autor

**RAON** — Juan Martín Rampa Lanese (JuanMa) · [contacto@raon.uy](mailto:contacto@raon.uy) · [WhatsApp](https://wa.me/59891203644) · [LinkedIn](https://www.linkedin.com/in/juanmartinrampa)

Otras herramientas de RAON: [chequeo de dominio y correo](https://raon-chequeo-dominio.vercel.app) y [vigilancia mensual](https://raon-vigilancia.vercel.app).

## Licencia

© 2026 RAON. Todos los derechos reservados. El código se publica para mostrar el trabajo; para usarlo en tu negocio, contactanos.
