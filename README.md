# Analizador de phishing RAON

Revisá un mail, un SMS o un mensaje de WhatsApp sospechoso y entendé qué señales tiene.

El motor analiza remitente, autenticación, enlaces, adjuntos y contenido. El veredicto es orientativo. Si el mensaje te pide plata o datos, confirmalo por un canal que ya conozcas.

## Probalo desde la consola

```sh
npm ci
npm run analizar -- test-data/mensajes/brou-puntos.eml --sin-red --ahora 2026-12-02T15:00:00Z
npm run analizar -- --texto "Hola, te mando el presupuesto" --sin-red
```

Usá `--remitente` para agregar una dirección o un nombre, `--json` para obtener el informe en JSON y `--red ruta.json` para inyectar datos de prueba. La consulta en vivo solo envía nombres de dominio para DNS y RDAP. Usá `--sin-red` para mantener todo el análisis local. Tratá la salida de la consola como datos del mensaje.

## Privacidad

El motor no tiene persistencia. Inspecciona el HTML y los metadatos sin renderizar el mensaje, abrir enlaces ni ejecutar adjuntos. La futura web analizará el mensaje en el navegador. La Ley 18.331 de Uruguay es un marco que el diseño tiene en cuenta.

## Roadmap

La Fase 2 incorpora la web y el ejemplo. La Fase 3 suma archivos de Outlook y lectura de códigos QR.

**RAON** — Juan Martín Rampa Lanese (JuanMa).

© 2026 RAON. Todos los derechos reservados. El código se publica para mostrar el trabajo. Para usarlo en tu negocio, contactanos.
