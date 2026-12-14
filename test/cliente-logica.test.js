import test from "node:test";
import assert from "node:assert/strict";
import { accionesDe, totalDe, aNumero, atributosDeFormulario, valoresIniciales, formularioAConfig, configAFormulario, lineasAEnvio, lineaDeCatalogo, resumenDeAtributos, puedeVer, puedeTrabajar, reducirDimensiones } from "../client/src/logica.js";

const campos = [
  { clave: "especie", etiqueta: "Especie", tipo: "lista", obligatorio: true, opciones: ["Perro", "Gato"] },
  { clave: "pesoKg", etiqueta: "Peso", tipo: "numero", min: 0, max: 100, unidad: "kg" },
  { clave: "vacunado", etiqueta: "Vacunado", tipo: "booleano" },
];

test("permisos: consulta ve pero no trabaja; admin con * puede todo", () => {
  assert.equal(puedeVer(["estacion:consulta"]), true);
  assert.equal(puedeTrabajar(["estacion:consulta"]), false);
  assert.equal(puedeTrabajar(["*"]), true);
});

test("acciones por estado respetan la estación de cada destino", () => {
  const recep = ["estacion:recepcion"], aten = ["estacion:atencion"];
  assert.deepEqual(accionesDe("abierto", aten).map((a) => a.a), ["en_atencion", "atendido"]);
  assert.deepEqual(accionesDe("abierto", recep).map((a) => a.a), ["cancelado"]);
  assert.deepEqual(accionesDe("atendido", recep).map((a) => a.a), ["cerrado"]);
  assert.deepEqual(accionesDe("cerrado", ["*"]), []);
  assert.equal(accionesDe("abierto", recep)[0].pideMotivo, true);
});

test("total y números en texto", () => {
  assert.equal(totalDe([{ cantidad: 2, precioUnitario: 25 }, { cantidad: 1, precioUnitario: 40 }]), 90);
  assert.equal(aNumero("1,5"), 1.5);
  assert.equal(aNumero(""), null);
  assert.ok(Number.isNaN(aNumero("abc")));
});

test("atributos del formulario según la configuración de la empresa", () => {
  const v = valoresIniciales(campos, {});
  assert.equal(atributosDeFormulario(campos, v).errores.especie !== undefined, true); // obligatorio
  const ok = atributosDeFormulario(campos, { ...v, especie: "Perro", pesoKg: "12,5", vacunado: "si" });
  assert.deepEqual(ok.errores, {});
  assert.deepEqual(ok.atributos, { especie: "Perro", pesoKg: 12.5, vacunado: true });
  assert.equal(atributosDeFormulario(campos, { ...v, especie: "Perro", pesoKg: "500" }).errores.pesoKg !== undefined, true);
  assert.match(resumenDeAtributos(campos, ok.atributos), /Perro/);
});

test("el editor de configuración ida y vuelta y sus errores", () => {
  const { config, errores } = formularioAConfig({ singular: " Vehículo ", plural: "Vehículos", campos: [{ clave: "", etiqueta: "Año de fabricación", tipo: "numero", obligatorio: false, opciones: [], min: "1900", max: "", unidad: "", ayuda: "" }] });
  assert.deepEqual(errores, []);
  assert.equal(config.sujeto.singular, "Vehículo");
  assert.equal(config.campos[0].clave, "anoDeFabricacion");
  assert.equal(config.campos[0].min, 1900);
  assert.ok(formularioAConfig({ singular: "x", plural: "y", campos: [{ clave: "", etiqueta: "Tipo", tipo: "lista", opciones: "uno", obligatorio: false, min: "", max: "", unidad: "", ayuda: "" }] }).errores.length);
  assert.equal(configAFormulario({ sujeto: { singular: "A", plural: "B" }, campos: config.campos }).campos[0].min, 1900);
});

test("líneas: del catálogo al envío, con errores antes de enviar", () => {
  const l = lineaDeCatalogo({ codigo: "BAN-01", nombre: "Baño", precio: 40, atributos: { TIPO_ITEM: "servicio" } });
  assert.equal(l.tipo, "servicio");
  const { lineas, errores } = lineasAEnvio([l]);
  assert.deepEqual(errores, []);
  assert.equal(lineas[0].precioUnitario, 40);
  assert.ok(lineasAEnvio([{ ...l, descripcion: "", cantidad: "0" }]).errores.length >= 2);
});

test("reducirDimensiones mantiene proporción", () => {
  assert.deepEqual(reducirDimensiones(3200, 1600, 1600), { ancho: 1600, alto: 800 });
  assert.deepEqual(reducirDimensiones(800, 600, 1600), { ancho: 800, alto: 600 });
});
