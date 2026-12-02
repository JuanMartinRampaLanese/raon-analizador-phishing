# Analizador de phishing RAON

Revisá un mail, un SMS o un mensaje de WhatsApp sospechoso y entendé qué señales tiene.

El motor analiza remitente, autenticación, enlaces, adjuntos y contenido. El veredicto es orientativo. Si el mensaje te pide plata o datos, confirmalo por un canal que ya conozcas.

## Probalo en el navegador

```sh
npm ci
npm run dev
```

Abrí [el analizador local](http://localhost:3000) o [el ejemplo sin consultas externas](http://localhost:3000/ejemplo).

## Despliegue en Vercel

1. Importá este repositorio como proyecto Next.js y seleccioná Node.js 24.
2. Configurá `NEXT_PUBLIC_WHATSAPP` con el número de atención de RAON en formato internacional, solo dígitos. Podés usar `NEXT_PUBLIC_SITIO_URL` para indicar el origen público si usás un dominio propio.
3. Conservá `npm ci` y `npm run build` como comandos de instalación y compilación. Después del deploy, probá `/ejemplo` y analizá un mensaje inventado desde `/`.

El límite de pedidos y la caché de dominios viven en la memoria de cada instancia de Vercel y se reinician cuando la instancia se reemplaza. La página emite una CSP con nonce por pedido y se renderiza dinámicamente.

## Probalo desde la consola

```sh
npm ci
npm run analizar -- test-data/mensajes/brou-puntos.eml --sin-red --ahora 2026-12-02T15:00:00Z
npm run analizar -- --texto "Hola, te mando el presupuesto" --sin-red
```

Usá `--remitente` para agregar una dirección o un nombre, `--json` para obtener el informe en JSON y `--red ruta.json` para inyectar datos de prueba. La consulta en vivo solo envía nombres de dominio para DNS y RDAP. Usá `--sin-red` para mantener todo el análisis local. Tratá la salida de la consola como datos del mensaje.

## Privacidad

El mensaje se analiza en un Web Worker del navegador. Solo se envían nombres de dominio a `/api/dominios`, donde se consultan DNS y RDAP. El motor inspecciona el HTML y los metadatos sin renderizar el mensaje, abrir enlaces ni ejecutar adjuntos. El contenido queda en memoria hasta que iniciás otro análisis o cerrás la página. La Ley 18.331 de Uruguay es un marco que el diseño tiene en cuenta.

## Roadmap

La Fase 3 suma archivos de Outlook y lectura de códigos QR.

**RAON** — Juan Martín Rampa Lanese (JuanMa).

© 2026 RAON. Todos los derechos reservados. El código se publica para mostrar el trabajo. Para usarlo en tu negocio, contactanos.
