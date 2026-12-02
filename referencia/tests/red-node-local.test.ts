import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { describe, expect, it, vi } from "vitest";

import { RedNode } from "@/lib/consultas";

describe("RedNode sin internet", () => {
  it("conecta un host inventado a la IP fijada y respeta lookup all", async () => {
    const servidor = createServer((_pedido, respuesta) => {
      respuesta.setHeader("x-prueba", "local");
      respuesta.writeHead(204);
      respuesta.end();
    });
    servidor.listen(0, "127.0.0.1");
    await once(servidor, "listening");
    const direccion = servidor.address() as AddressInfo;

    try {
      const resultado = await new RedNode().solicitar(
        new URL(`http://servidor-local.example:${direccion.port}/`),
        "127.0.0.1",
      );
      expect(resultado).toMatchObject({
        ok: true,
        valor: {
          estado: 204,
          encabezados: {
            "x-prueba": "local",
          },
        },
      });
    } finally {
      servidor.close();
      await once(servidor, "close");
    }
  });

  it("cancela su resolvedor cuando la señal DNS ya está abortada", async () => {
    const red = new RedNode();
    const interno = red as unknown as { resolver: { cancel: () => void } };
    const cancelar = vi.spyOn(interno.resolver, "cancel");
    const controlador = new AbortController();
    controlador.abort();

    await expect(
      red.resolverTxt("dns-abortado.example", controlador.signal),
    ).resolves.toEqual({ ok: false, motivo: "timeout" });
    expect(cancelar).toHaveBeenCalledOnce();
  });
});
