import { copyFile, mkdir } from "node:fs/promises";

const publicos = new URL("../public/", import.meta.url);
const lector = new URL(
  import.meta.resolve("zxing-wasm/reader/zxing_reader.wasm"),
);
await mkdir(publicos, { recursive: true });
await copyFile(lector, new URL("zxing_reader.wasm", publicos));
