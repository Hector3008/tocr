import { describe, it } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import mongoose from "mongoose";
import { createCore } from "core";
import { createRouter, TIPO_CASO } from "../src/index.js";

// Núcleo REAL con una conexión sin abrir: prueba el montaje (tipo de documento, atributos, modelos, rutas) sin MongoDB.
function montar() {
  const core = createCore({ connection: mongoose.createConnection() });
  const app = express();
  app.use("/tocr", createRouter({ core }));
  return { core, app };
}
async function servir(app, fn) {
  const srv = app.listen(0);
  try { await fn(`http://127.0.0.1:${srv.address().port}`); } finally { srv.close(); }
}

describe("montaje con el núcleo real", () => {
  it("registra el tipo caso (CS) y los atributos del catálogo", () => {
    const { core } = montar();
    const t = core.documentos.tipos().find((x) => x.tipo === "caso");
    assert.ok(t, "el tipo caso debe estar registrado");
    assert.equal(t.prefijo, "CS");
    assert.deepEqual(core.catalogo.esquemas(), { TIPO_ITEM: "texto", UNIDAD: "texto", DURACION_MIN: "numero" });
  });
  it("montar dos veces es idempotente en el mismo núcleo", () => {
    const core = createCore({ connection: mongoose.createConnection() });
    createRouter({ core });
    assert.doesNotThrow(() => createRouter({ core }));
  });
  it("GET /estado responde sin sesión; el resto exige sesión", async () => {
    const { app } = montar();
    await servir(app, async (base) => {
      const e = await (await fetch(`${base}/tocr/estado`)).json();
      assert.equal(e.servicio, "tocr");
      assert.equal(e.tipo, TIPO_CASO.tipo);
      for (const [metodo, ruta] of [["GET", "/casos"], ["POST", "/casos"], ["GET", "/sujetos"], ["POST", "/fotos"], ["POST", "/casos/CS-0000001/estado"]]) {
        const r = await fetch(`${base}/tocr${ruta}`, { method: metodo, headers: { "content-type": "application/json", "x-requested-with": "x" }, body: metodo === "POST" ? "{}" : undefined });
        assert.equal(r.status, 401, `${metodo} ${ruta}`);
      }
    });
  });
  it("sin el núcleo completo, createRouter falla con un mensaje claro", () => {
    assert.throws(() => createRouter({ core: {} }), /necesita el núcleo/);
  });
});
