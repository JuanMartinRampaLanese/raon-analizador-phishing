# referencia/

Código de otros proyectos de RAON para reutilizar. No es parte de la app: excluí esta carpeta de `tsconfig`, ESLint, Prettier, Vitest y el build.

- `consultas/`: `lib/consultas/` de `raon-chequeo-dominio` (commit `ce092b3`). Guardia SSRF (`ssrf.ts`, `http-seguro.ts`), resolvedor DNS y red inyectable (`red.ts`, `red-node.ts`). Los imports `@/lib/modelo` y `@/lib/evaluar` apuntan al chequeo: los tipos están en `modelo.ts` de esta carpeta.
- `modelo.ts`: `lib/modelo.ts` del chequeo (tipos `Resultado`, `MotivoFallo`, etc.).
- `tests/`: los tests de la guardia SSRF y de la red del chequeo, para adaptarlos.
- `analizar_mail.py` y `comun.py`: el analizador de mails original en Python (kit del portfolio). Las reglas que valen son las de la SPEC.
