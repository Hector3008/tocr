import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { limpiarConfig, validarAtributos, PLANTILLAS_CAMPOS, CONFIG_POR_DEFECTO } from "../src/campos.js";
import { crearServicioCasos } from "../src/servicio.js";

const falla = (fn, codigo = "DATOS_INVALIDOS") => assert.throws(fn, (e) => e.codigo === codigo, `se esperaba ${codigo}`);
const campos = limpiarConfig(PLANTILLAS_CAMPOS.veterinaria).campos;

describe("configuración de campos", () => {
  it("las plantillas incluidas son válidas y se normalizan", () => {
    for (const [nombre, p] of Object.entries(PLANTILLAS_CAMPOS)) {
      const c = limpiarConfig(p);
      assert.ok(c.campos.length > 0, nombre);
    }
    assert.deepEqual(limpiarConfig({}), CONFIG_POR_DEFECTO);
  });
  it("rechaza claves, tipos y listas inválidos", () => {
    const base = { clave: "x", tipo: "texto" };
    falla(() => limpiarConfig({ campos: [{ ...base, clave: "1x" }] }));
    falla(() => limpiarConfig({ campos: [{ ...base, clave: "a.b" }] }));
    falla(() => limpiarConfig({ campos: [{ ...base, clave: "__proto__" }] }));
    falla(() => limpiarConfig({ campos: [base, { ...base, clave: "X" }] })); // repetida sin distinguir mayúsculas
    falla(() => limpiarConfig({ campos: [{ ...base, tipo: "color" }] }));
    falla(() => limpiarConfig({ campos: [{ ...base, tipo: "lista" }] }));
    falla(() => limpiarConfig({ campos: [{ ...base, tipo: "lista", opciones: ["a"] }] }));
    falla(() => limpiarConfig({ campos: [{ ...base, tipo: "lista", opciones: ["a", "A"] }] }));
    falla(() => limpiarConfig({ campos: [{ ...base, tipo: "numero", min: 5, max: 1 }] }));
    falla(() => limpiarConfig({ campos: [{ ...base, obligatorio: "si" }] }));
    falla(() => limpiarConfig({ campos: Array.from({ length: 31 }, (_, i) => ({ clave: `c${i}`, tipo: "texto" })) }));
    falla(() => limpiarConfig([]));
  });
  it("valida los atributos contra los campos: tipos, rangos, listas, fechas y obligatorios", () => {
    const ok = validarAtributos({ especie: "Perro", pesoKg: 8, esterilizado: true, raza: " mestiza " }, campos);
    assert.deepEqual(ok, { especie: "Perro", pesoKg: 8, esterilizado: true, raza: "mestiza" });
    falla(() => validarAtributos({ raza: "x" }, campos)); // falta la especie (obligatoria)
    falla(() => validarAtributos({ especie: "Dragón" }, campos));
    falla(() => validarAtributos({ especie: "Perro", pesoKg: "8" }, campos));
    falla(() => validarAtributos({ especie: "Perro", pesoKg: 500 }, campos));
    falla(() => validarAtributos({ especie: "Perro", esterilizado: "si" }, campos));
    falla(() => validarAtributos({ especie: "Perro", color: 3 }, campos));
    falla(() => validarAtributos({ especie: "Perro", placa: "ABC" }, campos), "ATRIBUTO_DESCONOCIDO");
    const conFecha = limpiarConfig({ campos: [{ clave: "vacuna", tipo: "fecha" }] }).campos;
    assert.deepEqual(validarAtributos({ vacuna: "2026-03-01" }, conFecha), { vacuna: "2026-03-01" });
    falla(() => validarAtributos({ vacuna: "1/3/2026" }, conFecha));
    falla(() => validarAtributos({ vacuna: "2026-13-45" }, conFecha));
  });
  it("sin campos configurados los atributos son libres; las claves viejas de un sujeto se conservan", () => {
    assert.deepEqual(validarAtributos({ lo_que_sea: "x" }, []), { lo_que_sea: "x" });
    assert.deepEqual(validarAtributos({ especie: "Perro", vieja: "x" }, campos, { previos: { vieja: "x" } }), { especie: "Perro", vieja: "x" });
  });
});

// Reutiliza el entorno del servicio con una Config falsa mínima
function servicio() {
  let guardada = null;
  const filas = [];
  const Config = { findOne: () => ({ lean: async () => structuredClone(guardada) }), async updateOne(_f, { $set }) { guardada = { clave: "config", ...structuredClone($set) }; } };
  const Sujeto = {
    async create(d) { const s = { _id: String(filas.length + 1).padStart(24, "0"), activo: true, createdAt: new Date(), ...d }; filas.push(s); return { toObject: () => structuredClone(s) }; },
    findById: (id) => ({ lean: async () => structuredClone(filas.find((s) => s._id === id) ?? null) }),
    async findOneAndUpdate({ _id }, { $set }) { const s = filas.find((x) => x._id === _id); Object.assign(s, $set); return structuredClone(s); },
  };
  const core = { documentos: {}, modelos: { Evento: { async create() {} } }, clientes: { async instantanea({ clienteId }) { return { clienteId, nombre: "Ana" }; } }, catalogo: {} };
  return crearServicioCasos({ core, Sujeto, Foto: {}, Config });
}
const C1 = "a".repeat(24);

describe("configuración en el servicio", () => {
  it("sin configurar devuelve el valor por defecto; guardar la reemplaza", async () => {
    const { config } = servicio();
    assert.deepEqual(await config.leer(), CONFIG_POR_DEFECTO);
    await config.guardar({ entrada: PLANTILLAS_CAMPOS.veterinaria, usuarioId: "u1" });
    const c = await config.leer();
    assert.equal(c.sujeto.singular, "Mascota");
    assert.equal(c.campos.length, 8);
    await config.guardar({ entrada: { sujeto: { singular: "Vehículo", plural: "Vehículos" }, campos: [{ clave: "placa", tipo: "texto", obligatorio: true }] } });
    assert.deepEqual((await config.leer()).campos.map((x) => x.clave), ["placa"]);
    await assert.rejects(config.guardar({ entrada: { campos: [{ clave: "1", tipo: "x" }] } }), (e) => e.codigo === "DATOS_INVALIDOS");
  });
  it("los sujetos nuevos se validan con los campos de su empresa", async () => {
    const { config, sujetos } = servicio();
    // sin configuración: libre
    await sujetos.crear({ empresaId: "E", clienteId: C1, entrada: { nombre: "Libre", atributos: { cualquier: "cosa" } } });
    await config.guardar({ entrada: PLANTILLAS_CAMPOS.peluqueria_canina });
    await assert.rejects(sujetos.crear({ empresaId: "E", clienteId: C1, entrada: { nombre: "X", atributos: { raza: "poodle" } } }), /Tamaño/); // falta el tamaño
    const luna = await sujetos.crear({ empresaId: "E", clienteId: C1, entrada: { nombre: "Luna", atributos: { raza: "poodle", tamano: "Pequeño", pesoKg: 6 } } });
    assert.deepEqual(luna.atributos, { raza: "poodle", tamano: "Pequeño", pesoKg: 6 });
    await assert.rejects(sujetos.crear({ empresaId: "E", clienteId: C1, entrada: { nombre: "Y", atributos: { raza: "r", tamano: "Pequeño", microchip: "1" } } }), (e) => e.codigo === "ATRIBUTO_DESCONOCIDO");
  });
  it("al editar se validan los atributos y se conservan los de campos que ya no existen", async () => {
    const { config, sujetos } = servicio();
    const s = await sujetos.crear({ empresaId: "E", clienteId: C1, entrada: { nombre: "Rex", atributos: { vieja: "dato" } } });
    await config.guardar({ entrada: PLANTILLAS_CAMPOS.peluqueria_canina });
    const ed = await sujetos.editar({ sujetoId: s.id, entrada: { atributos: { raza: "labrador", tamano: "Grande", vieja: "dato" } } });
    assert.equal(ed.atributos.vieja, "dato");
    await assert.rejects(sujetos.editar({ sujetoId: s.id, entrada: { atributos: { raza: "labrador", tamano: "Enorme" } } }), (e) => e.codigo === "DATOS_INVALIDOS");
    assert.equal((await sujetos.editar({ sujetoId: s.id, entrada: { nota: "muerde" } })).atributos.tamano, "Grande"); // sin atributos: no se tocan
  });
});
