# AGENTS.md — Instrucciones para Codex

Proyecto: **Analizador de phishing RAON**. Es un repositorio **público** que funciona como portfolio y como herramienta para atraer clientes.
La especificación completa está en `SPEC.md`. Leela entera antes de tocar código.

## Cómo trabajar
- Implementá **solo la fase que pide la tarea**. No adelantes trabajo de otras fases.
- En `referencia/` hay dos cosas:
  - `analizar_mail.py`: el analizador original en Python. Sirve para ver la idea; las reglas que valen son las de la SPEC, que las cambian y amplían (por ejemplo, ya no hay puntaje de 0 a 100 y el Return-Path dejó de ser señal).
  - `consultas/`: la carpeta `lib/consultas/` del chequeo de dominio (`raon-chequeo-dominio`). Reutilizá su guardia SSRF y su resolvedor DNS; no los reescribas desde cero.
- Si el repo ya tiene código de una versión anterior, no lo tires: comparalo con la SPEC, reutilizá lo que sirva y anotá en el registro qué cambiaste y por qué.
- Al terminar una fase tienen que pasar: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` y `npm run format:check`.
- Marcá con `[x]` en `SPEC.md` los ítems terminados y escribí una entrada en «Registro de avances»: qué hiciste, qué decidiste y qué hay que probar a mano.
- Si algo es ambiguo, elegí la opción más simple y **más respetuosa de la privacidad** y anotala en el registro.

## Comandos
| Acción | Comando |
|---|---|
| Instalar | `npm ci` |
| Desarrollo | `npm run dev` |
| Lint | `npm run lint` |
| Tipos | `npm run typecheck` |
| Tests | `npm test` |
| Build | `npm run build` |
| Formato | `npm run format:check` |
| Analizar un mail | `npm run analizar -- mail.eml` |
| Analizar sin red | `npm run analizar -- test-data/mensajes/brou-puntos.eml --sin-red --ahora 2026-12-02T15:00:00Z` |
| Analizar un SMS | `npm run analizar -- --texto "BROU: tu cuenta fue bloqueada…"` |

## Idioma y estilo
- Interfaz, textos del informe, README, comentarios y commits en **español** (rioplatense, «vos»).
- Nombres del dominio en español: `mensaje`, `senal`, `informe`, `veredicto`, `enlace`, `adjunto`, `remitente`, `marca`.
- Commits con Conventional Commits en español: `feat: señales de adjuntos`, `fix: desenvolver SafeLinks anidados`.
- TypeScript en modo `strict`. Sin `any` salvo que esté justificado en un comentario.

## Reglas que no se negocian
1. **Repo público:** nunca commitear secretos, `.env`, mails reales (aunque estén «anonimizados») ni resultados de análisis reales. En `test-data/`, en los tests y en las capturas solo van mensajes inventados con dominios `.example`, IPs de documentación (`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`) y, cuando haga falta, los dominios oficiales de la lista de marcas.
2. **El contenido del mensaje no sale del navegador.** Lo único que se manda al servidor son nombres de dominio, a `/api/dominios`. Nada de analítica, telemetría ni logs con contenido, direcciones, dominios o IPs.
3. **Nunca abrir los enlaces del mensaje:** ni `fetch`, ni prefetch, ni vistas previas. Se muestran neutralizados (`hxxps://dominio[.]example`) como texto, nunca como `<a>` clicable.
4. **Nunca mostrar el HTML del mensaje.** Prohibido `dangerouslySetInnerHTML`, `innerHTML`, `srcdoc` e `iframe` con contenido del mensaje. Todo lo que viene del mensaje se muestra como texto de React.
5. **Nunca abrir ni ejecutar adjuntos.** Solo se lee: nombre, tipo, tamaño, SHA-256, los primeros bytes, la lista de nombres de un ZIP (sin descomprimir) y el texto de los HTML y SVG (sin renderizarlos). En la Fase 3, las imágenes solo se decodifican para buscar códigos QR.
6. **Nunca malware real** en el repo ni en los tests: los «programas» de prueba son bytes inventados (`MZ` + texto).
7. **Nada se guarda en el navegador:** ni `localStorage`, ni `sessionStorage`, ni IndexedDB, ni cookies, ni la URL.
8. `lib/consultas/` es **la única carpeta que toca la red** y corre solo en el servidor o en la consola. `lib/leer/`, `lib/marcas/`, `lib/evaluar/` e `lib/informe/` no tocan la red, no leen el reloj del sistema (`ahora` es un parámetro) y **no dependen del DOM**: tienen que funcionar igual en el navegador, en un Web Worker y en Node.
9. **Guardia SSRF** en toda conexión de `/api/dominios` (sección 13 de la SPEC). Todo cambio en `lib/consultas/` lleva test.
10. **Los tests nunca usan internet:** la red se inyecta y en los tests es falsa. Las pruebas con dominios reales, si existen, van en `npm run test:red`, fuera del CI.
11. **«No existe» no es «no se pudo consultar».** Un timeout o un error deja el dato sin datos y nunca dispara una señal.
12. Textos sin alarmismo. **Nunca** decir que un mensaje es «seguro» ni prometer «100 %». El veredicto se muestra siempre con ícono **y** texto, nunca solo con color.
13. El esperado de cada caso de `test-data/esperado/` se escribe **a mano** según la tabla de la sección 18, nunca generándolo con el motor. Si el motor da otra cosa, se corrige el motor (o se avisa en el registro si la tabla parece estar mal), no el esperado.
14. Las listas (`lib/listas/`, marcas, palabras) son **datos**: cada cambio por un falso positivo o negativo lleva su test.
15. No usar `next/font/google` (necesita internet durante el build). Nada cargado desde un CDN: todo se sirve desde el propio dominio (también el `.wasm` de la Fase 3).
16. Validar con Zod toda entrada que llegue al servidor. Dependencias mínimas, mantenidas y conocidas: las que nombra la SPEC (`postal-mime`, `htmlparser2`, `tldts`, `punycode`, `fflate`, `ipaddr.js`, `zod`; en Fase 3 `@kenjiuno/msgreader` y `zxing-wasm`). Nada de paquetes de «detección de phishing» de terceros.
