import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { limpiarAtributos, limpiarSujeto, limpiarLineas, totalDe, idValido } from "../src/validacion.js";

const falla = (fn, codigo = "DATOS_INVALIDOS") => assert.throws(fn, (e) => e.codigo === codigo);

describe("validación", () => {
  it("ids: solo texto de 24 hex (no objetos de consulta)", () => {
    assert.equal(idValido("a".repeat(24)), "a".repeat(24));
    for (const m of [{ $ne: "x" }, "123", null, ["a".repeat(24)]]) falla(() => idValido(m));
  });
  it("atributos: valores simples, sin anidar, sin claves raras", () => {
    assert.deepEqual(limpiarAtributos({ especie: " perro ", pesoKg: 12.5, castrado: true, vacio: "" }), { especie: "perro", pesoKg: 12.5, castrado: true });
    falla(() => limpiarAtributos({ a: { b: 1 } }));
    falla(() => limpiarAtributos({ "$x": 1 }));
    falla(() => limpiarAtributos({ "a.b": 1 }));
    falla(() => limpiarAtributos([1]));
    falla(() => limpiarAtributos({ a: "x".repeat(201) }));
    falla(() => limpiarAtributos(Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, 1]))));
  });
  it("sujeto: nombre obligatorio al crear; parcial solo valida lo que viene", () => {
    falla(() => limpiarSujeto({ tipo: "mascota" }));
    assert.deepEqual(limpiarSujeto({ nombre: " Luna ", tipo: "mascota", atributos: { raza: "mestiza" } }), { nombre: "Luna", tipo: "mascota", atributos: { raza: "mestiza" } });
    assert.deepEqual(limpiarSujeto({ nota: "alérgica" }, { parcial: true }), { nota: "alérgica" });
    falla(() => limpiarSujeto({ nombre: "Luna", nacimiento: "2999-01-01" }));
    falla(() => limpiarSujeto({ nombre: "x".repeat(81) }));
  });
  it("líneas: ids estables, cantidad y precio válidos, total redondeado", () => {
    const a = limpiarLineas([{ descripcion: "Consulta", precioUnitario: 50 }, { descripcion: "Vacuna", cantidad: 2, precioUnitario: 33.333, tipo: "producto" }]);
    assert.deepEqual(a.map((l) => l.id), ["L1", "L2"]);
    assert.equal(a[0].cantidad, 1);
    assert.equal(totalDe(a), 116.66);
    const b = limpiarLineas([{ id: "L2", descripcion: "Vacuna" }, { descripcion: "Nueva" }], a);
    assert.deepEqual(b.map((l) => l.id), ["L2", "L3"]);
    const c = limpiarLineas([{ id: "L9", descripcion: "x" }], a); // id desconocido: se reasigna
    assert.equal(c[0].id, "L3");
  });
  it("líneas: rechaza lo inválido", () => {
    falla(() => limpiarLineas([{ descripcion: "" }]));
    falla(() => limpiarLineas([{ descripcion: "a", cantidad: 0 }]));
    falla(() => limpiarLineas([{ descripcion: "a", cantidad: "2" }]));
    falla(() => limpiarLineas([{ descripcion: "a", precioUnitario: -1 }]));
    falla(() => limpiarLineas([{ descripcion: "a", tipo: "otro" }]));
    falla(() => limpiarLineas("no"));
    falla(() => limpiarLineas(Array.from({ length: 101 }, () => ({ descripcion: "a" }))), "LINEAS_DEMASIADAS");
    assert.deepEqual(limpiarLineas(undefined), []);
  });
});
