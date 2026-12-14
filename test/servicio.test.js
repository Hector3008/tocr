import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ErrorDocumento } from "core";
import { crearServicioCasos } from "../src/servicio.js";
import { responderError } from "../src/errores.js";
import { TIPO_CASO } from "../src/tipos.js";

const C1 = "a".repeat(24), C2 = "b".repeat(24);
const URL = (n) => `https://drive.google.com/uc?export=view&id=FOTO${String(n).padStart(8, "0")}`;
const permite = (permisos, req) => permisos.some((p) => p === "*" || p === req || p === `${req.split(":")[0]}:*`);

// Núcleo y colecciones falsos en memoria. El motor de documentos falso aplica las reglas reales de TIPO_CASO
// (transiciones, permiso por estado, motivos, editables), para probar que el servicio y el tipo encajan.
function entorno() {
  const docs = new Map(), eventos = [], filasSujetos = [], fotos = [];
  const t = TIPO_CASO;
  const err = (c, m) => new ErrorDocumento(c, m);
  const documentos = {
    async crear({ tipo, snapshot, doc, usuarioId }) {
      const d = { tipo, code: `CS-${String(docs.size + 1).padStart(7, "0")}`, estado: t.estadoInicial, version: 1, snapshot, payload: { doc }, historial: [{ de: null, a: t.estadoInicial, usuarioId }], createdAt: new Date(), updatedAt: new Date() };
      docs.set(d.code, d); return structuredClone(d);
    },
    async obtener({ code }) { return docs.has(code) ? structuredClone(docs.get(code)) : null; },
    async nuevaVersion({ code, doc, esperaVersion }) {
      const d = docs.get(code);
      if (esperaVersion !== d.version) throw err("CONFLICTO_VERSION", "cambió");
      if (!t.editables.includes(d.estado)) throw err("ESTADO_NO_EDITABLE", "no editable");
      d.payload = { doc }; d.version += 1; return structuredClone(d);
    },
    async transicionar({ code, a, motivo, esperaVersion, permisos, usuarioId }) {
      const d = docs.get(code);
      if (esperaVersion !== undefined && esperaVersion !== d.version) throw err("CONFLICTO_VERSION", "cambió");
      if (!t.transiciones[d.estado]?.includes(a)) throw err("TRANSICION_INVALIDA", `${d.estado}→${a}`);
      if (!permite(permisos ?? [], t.permisos[a])) throw err("PERMISO_INSUFICIENTE", t.permisos[a]);
      if (t.motivos[a] && !t.motivos[a].includes(motivo?.codigo)) throw err("MOTIVO_REQUERIDO", "motivo");
      d.historial.push({ de: d.estado, a, usuarioId, ...(motivo && { motivo }) }); d.estado = a; return structuredClone(d);
    },
  };
  const cursor = (filas) => ({ sort() { return this; }, limit(n) { filas = filas.slice(0, n); return this; }, async lean() { return structuredClone(filas); } });
  const modelos = {
    Evento: { async create(e) { eventos.push(e); } },
    Documento: {
      find(f) {
        const ok = (d) => d.tipo === f.tipo && (!f.estado || f.estado.$in.includes(d.estado))
          && (!f["snapshot.cliente.clienteId"] || d.snapshot.cliente.clienteId === f["snapshot.cliente.clienteId"])
          && (!f["snapshot.sujeto.sujetoId"] || d.snapshot.sujeto?.sujetoId === f["snapshot.sujeto.sujetoId"]);
        return cursor([...docs.values()].filter(ok).reverse());
      },
    },
  };
  const clientes = {
    async instantanea({ clienteId, campos }) {
      if (![C1, C2].includes(clienteId)) { const e = new Error("no existe"); e.name = "ErrorCliente"; throw e; }
      return { clienteId, ...Object.fromEntries(campos.map((k) => [k, `${k}-${clienteId.slice(0, 2)}`])) };
    },
  };
  const catalogo = {
    llamadas: [],
    async instantanea({ items }) {
      catalogo.llamadas.push(items);
      return items.map((c) => {
        if (c === "NOEXISTE") throw new Error("ITEM_NO_DISPONIBLE");
        return c === "CONSULTA" ? { codigo: "CONSULTA", nombre: "Consulta general", precio: 40, atributos: { TIPO_ITEM: "servicio", UNIDAD: "sesión" } }
          : { codigo: c, nombre: `Producto ${c}`, precio: 12.5, atributos: { TIPO_ITEM: "producto" } };
      });
    },
  };
  const Sujeto = {
    async create(d) { const s = { _id: String(filasSujetos.length + 1).padStart(24, "0"), activo: true, createdAt: new Date(), ...d }; filasSujetos.push(s); return { toObject: () => structuredClone(s) }; },
    findById: (id) => ({ lean: async () => structuredClone(filasSujetos.find((s) => s._id === id) ?? null) }),
    find: (f) => ({ sort() { return this; }, limit() { return this; }, lean: async () => filasSujetos.filter((s) => (!f.clienteId || s.clienteId === f.clienteId) && (f.activo === undefined || s.activo === f.activo) && (!f.nombre || new RegExp(f.nombre.$regex, f.nombre.$options).test(s.nombre))) }),
    async findOneAndUpdate({ _id }, { $set }) { const s = filasSujetos.find((x) => x._id === _id); if (!s) return null; Object.assign(s, $set); return structuredClone(s); },
  };
  const Foto = {
    async create(d) { if (fotos.some((f) => f.code === d.code && f.url === d.url)) { const e = new Error("dup"); e.code = 11000; throw e; } fotos.push({ ts: new Date(), ...d }); },
    async countDocuments({ code }) { return fotos.filter((f) => f.code === code).length; },
    find: (f) => ({ sort() { return this; }, lean: async () => fotos.filter((x) => (f.code.$in ? f.code.$in.includes(x.code) : x.code === f.code)) }),
    async deleteOne({ code, url }) { const i = fotos.findIndex((f) => f.code === code && f.url === url); if (i >= 0) fotos.splice(i, 1); return { deletedCount: i >= 0 ? 1 : 0 }; },
  };
  let guardada = null;
  const Config = {
    findOne: () => ({ lean: async () => structuredClone(guardada) }),
    async updateOne(_f, { $set }) { guardada = { clave: "config", ...structuredClone($set) }; },
  };
  const core = { documentos, modelos, clientes, catalogo };
  return { ...crearServicioCasos({ core, Sujeto, Foto, Config }), docs, eventos, fotos, catalogo };
}
const R = ["estacion:recepcion"], A = ["estacion:atencion"];
const falla = (p, codigo) => assert.rejects(p, (e) => e.codigo === codigo, `se esperaba ${codigo}`);

describe("sujetos", () => {
  it("se crean para un cliente existente, se buscan y se dan de baja", async () => {
    const { sujetos } = entorno();
    const luna = await sujetos.crear({ empresaId: "E", clienteId: C1, entrada: { nombre: "Luna", tipo: "mascota", atributos: { especie: "perro", pesoKg: 8 } }, usuarioId: "u1" });
    await sujetos.crear({ empresaId: "E", clienteId: C1, entrada: { nombre: "Michi", tipo: "mascota" } });
    await sujetos.crear({ empresaId: "E", clienteId: C2, entrada: { nombre: "Lunita" } });
    assert.equal((await sujetos.listar({ clienteId: C1 })).length, 2);
    assert.deepEqual((await sujetos.listar({ texto: "LUN" })).map((s) => s.nombre).sort(), ["Luna", "Lunita"]);
    assert.equal((await sujetos.listar({ texto: "(" })).length, 0); // el texto no es una expresión regular
    const baja = await sujetos.editar({ sujetoId: luna.id, entrada: { activo: false } });
    assert.equal(baja.activo, false);
    assert.equal((await sujetos.listar({ clienteId: C1 })).length, 1);
    assert.equal((await sujetos.listar({ clienteId: C1, incluirInactivos: true })).length, 2);
  });
  it("rechaza cliente inexistente, datos malos y ediciones vacías", async () => {
    const { sujetos } = entorno();
    await assert.rejects(sujetos.crear({ empresaId: "E", clienteId: "c".repeat(24), entrada: { nombre: "X" } }), /no existe/);
    await falla(sujetos.crear({ empresaId: "E", clienteId: C1, entrada: { nombre: "" } }), "DATOS_INVALIDOS");
    await falla(sujetos.editar({ sujetoId: "1".padStart(24, "0"), entrada: {} }), "DATOS_INVALIDOS");
    await falla(sujetos.editar({ sujetoId: "9".padStart(24, "0"), entrada: { nombre: "Z" } }), "SUJETO_NO_ENCONTRADO");
    await falla(sujetos.obtener({ sujetoId: "no-es-id" }), "DATOS_INVALIDOS");
  });
});

describe("casos", () => {
  async function conSujeto(e) {
    return e.sujetos.crear({ empresaId: "E", clienteId: C1, entrada: { nombre: "Luna", tipo: "mascota", atributos: { especie: "perro" } } });
  }

  it("crea un caso con la foto del cliente y del sujeto, y completa las líneas desde el catálogo", async () => {
    const e = entorno(); const s = await conSujeto(e);
    const r = await e.casos.crear({
      empresaId: "E", clienteId: C1, sujetoId: s.id, usuarioId: "u1", permisos: R,
      cabecera: { titulo: "Control", motivo: "vómitos" },
      lineas: [{ codigo: "CONSULTA" }, { codigo: "VAC1", cantidad: 2, precioUnitario: 10 }, { descripcion: "Curación", precioUnitario: 5 }],
    });
    assert.deepEqual([r.code, r.estado], ["CS-0000001", "abierto"]);
    const c = await e.casos.obtener({ code: r.code });
    assert.equal(c.cliente.nombre, `nombre-${C1.slice(0, 2)}`);
    assert.deepEqual(c.sujeto, { sujetoId: s.id, nombre: "Luna", tipo: "mascota", atributos: { especie: "perro" } });
    assert.deepEqual(c.lineas.map((l) => [l.descripcion, l.precioUnitario, l.tipo, l.unidad]), [["Consulta general", 40, "servicio", "sesión"], ["Producto VAC1", 10, "producto", ""], ["Curación", 5, "", ""]]);
    assert.equal(c.total, 40 + 20 + 5);
    assert.deepEqual(e.catalogo.llamadas, [["CONSULTA", "VAC1"]]); // una sola consulta al catálogo
    assert.ok(e.eventos.some((x) => x.tipo === "caso.creado" && x.documentoCode === r.code));
  });

  it("el sujeto debe existir, ser del cliente y estar activo; el cliente debe existir", async () => {
    const e = entorno(); const s = await conSujeto(e);
    await falla(e.casos.crear({ empresaId: "E", clienteId: C2, sujetoId: s.id, lineas: [] }), "SUJETO_AJENO");
    await falla(e.casos.crear({ empresaId: "E", clienteId: C1, sujetoId: "9".padStart(24, "0"), lineas: [] }), "SUJETO_NO_ENCONTRADO");
    await e.sujetos.editar({ sujetoId: s.id, entrada: { activo: false } });
    await falla(e.casos.crear({ empresaId: "E", clienteId: C1, sujetoId: s.id, lineas: [] }), "SUJETO_INACTIVO");
    await assert.rejects(e.casos.crear({ empresaId: "E", clienteId: "c".repeat(24), lineas: [] }), /no existe/);
    await falla(e.casos.crear({ empresaId: "E", clienteId: undefined }), "DATOS_INVALIDOS");
    assert.equal(e.docs.size, 0);
  });

  it("un caso puede ir sin sujeto y sin líneas (se completa después)", async () => {
    const e = entorno();
    const r = await e.casos.crear({ empresaId: "E", clienteId: C1, cabecera: { titulo: "Visita" } });
    const c = await e.casos.obtener({ code: r.code });
    assert.equal(c.sujeto, null); assert.deepEqual(c.lineas, []); assert.equal(c.total, 0);
  });

  it("editar: conserva ids, no vuelve a consultar el catálogo por líneas que no cambiaron y respeta la versión", async () => {
    const e = entorno();
    const { code, version } = await e.casos.crear({ empresaId: "E", clienteId: C1, lineas: [{ codigo: "CONSULTA" }] });
    e.catalogo.llamadas.length = 0;
    const antes = (await e.casos.obtener({ code })).lineas;
    const r = await e.casos.editar({ empresaId: "E", code, usuarioId: "u", esperaVersion: version, cabecera: { notas: "Ayuno 12 h" }, lineas: [antes[0], { descripcion: "Extra", precioUnitario: 3 }] });
    assert.equal(r.version, version + 1);
    assert.deepEqual(e.catalogo.llamadas, []);
    const c = await e.casos.obtener({ code });
    assert.deepEqual(c.lineas.map((l) => l.id), ["L1", "L2"]);
    assert.equal(c.notas, "Ayuno 12 h"); assert.equal(c.total, 43);
    await assert.rejects(e.casos.editar({ empresaId: "E", code, esperaVersion: version, cabecera: { titulo: "x" } }), (x) => x.codigo === "CONFLICTO_VERSION");
    const solo = await e.casos.editar({ empresaId: "E", code, cabecera: { titulo: "Solo título" } }); // sin `lineas`: no las toca
    assert.equal((await e.casos.obtener({ code })).lineas.length, 2); assert.ok(solo.version);
  });

  it("flujo completo: abierto → en_atencion → atendido → cerrado, cada paso con su estación", async () => {
    const e = entorno();
    const { code } = await e.casos.crear({ empresaId: "E", clienteId: C1, lineas: [{ descripcion: "Consulta", precioUnitario: 40 }] });
    await assert.rejects(e.casos.cambiarEstado({ code, a: "en_atencion", permisos: R }), (x) => x.codigo === "PERMISO_INSUFICIENTE");
    assert.equal((await e.casos.cambiarEstado({ code, a: "en_atencion", permisos: A })).estado, "en_atencion");
    await assert.rejects(e.casos.cambiarEstado({ code, a: "cerrado", permisos: R }), (x) => x.codigo === "TRANSICION_INVALIDA");
    await e.casos.cambiarEstado({ code, a: "atendido", permisos: A });
    await assert.rejects(e.casos.cambiarEstado({ code, a: "cerrado", permisos: A }), (x) => x.codigo === "PERMISO_INSUFICIENTE");
    assert.equal((await e.casos.cambiarEstado({ code, a: "cerrado", permisos: R })).estado, "cerrado");
    await falla(e.casos.editar({ empresaId: "E", code, cabecera: { titulo: "tarde" } }), "ESTADO_NO_EDITABLE");
    assert.equal((await e.casos.obtener({ code })).historial.length, 4);
  });

  it("no se marca atendido sin servicios; cancelar exige motivo válido; el destino debe ser conocido", async () => {
    const e = entorno();
    const { code } = await e.casos.crear({ empresaId: "E", clienteId: C1 });
    await falla(e.casos.cambiarEstado({ code, a: "atendido", permisos: A }), "LINEAS_REQUERIDAS");
    await falla(e.casos.cambiarEstado({ code, a: "borrado", permisos: ["*"] }), "DESTINO_INVALIDO");
    await assert.rejects(e.casos.cambiarEstado({ code, a: "cancelado", permisos: R }), (x) => x.codigo === "MOTIVO_REQUERIDO");
    await assert.rejects(e.casos.cambiarEstado({ code, a: "cancelado", motivo: { codigo: "porque_si" }, permisos: R }), (x) => x.codigo === "MOTIVO_REQUERIDO");
    assert.equal((await e.casos.cambiarEstado({ code, a: "cancelado", motivo: { codigo: "cliente_desistio" }, permisos: R })).estado, "cancelado");
    await falla(e.casos.obtener({ code: "CS-9999999" }), "CASO_NO_ENCONTRADO");
  });

  it("listar filtra por estado, cliente y sujeto, con el conteo de fotos", async () => {
    const e = entorno(); const s = await conSujeto(e);
    const a = await e.casos.crear({ empresaId: "E", clienteId: C1, sujetoId: s.id, lineas: [{ descripcion: "x" }] });
    await e.casos.crear({ empresaId: "E", clienteId: C2 });
    await e.casos.agregarFoto({ code: a.code, url: URL(1) });
    assert.equal((await e.casos.listar({})).length, 2);
    assert.deepEqual((await e.casos.listar({ clienteId: C1 })).map((c) => [c.code, c.fotos, c.lineas]), [[a.code, 1, 1]]);
    assert.equal((await e.casos.listar({ sujetoId: s.id })).length, 1);
    assert.equal((await e.casos.listar({ estados: ["cerrado"] })).length, 0);
    await falla(e.casos.listar({ clienteId: { $ne: "x" } }), "DATOS_INVALIDOS");
  });
});

describe("fotos del caso", () => {
  it("agregar, repetir, quitar y topes", async () => {
    const e = entorno();
    const { code } = await e.casos.crear({ empresaId: "E", clienteId: C1 });
    await e.casos.agregarFoto({ code, url: URL(1), nota: "herida pata", usuarioId: "u1" });
    await falla(e.casos.agregarFoto({ code, url: URL(1) }), "FOTO_REPETIDA");
    await falla(e.casos.agregarFoto({ code, url: "https://evil.com/x.jpg" }), "FOTO_INVALIDA");
    await falla(e.casos.agregarFoto({ code: "CS-9999999", url: URL(2) }), "CASO_NO_ENCONTRADO");
    for (let i = 2; i <= 30; i++) await e.casos.agregarFoto({ code, url: URL(i) });
    await falla(e.casos.agregarFoto({ code, url: URL(31) }), "TOPE_FOTOS");
    const c = await e.casos.obtener({ code });
    assert.equal(c.fotos.length, 30); assert.equal(c.fotos[0].nota, "herida pata");
    await e.casos.quitarFoto({ code, url: URL(1) });
    await falla(e.casos.quitarFoto({ code, url: URL(1) }), "FOTO_NO_ENCONTRADA");
    assert.equal(e.docs.get(code).version, 1); // las fotos no crean versiones del caso
    assert.ok(e.eventos.some((x) => x.tipo === "caso.foto") && e.eventos.some((x) => x.tipo === "caso.foto_quitada"));
  });
  it("un caso cerrado o cancelado ya no admite cambios en las fotos", async () => {
    const e = entorno();
    const { code } = await e.casos.crear({ empresaId: "E", clienteId: C1 });
    await e.casos.cambiarEstado({ code, a: "cancelado", motivo: { codigo: "duplicado" }, permisos: R });
    await falla(e.casos.agregarFoto({ code, url: URL(1) }), "ESTADO_NO_FOTOS");
    await falla(e.casos.quitarFoto({ code, url: URL(1) }), "ESTADO_NO_FOTOS");
  });
});

describe("responderError", () => {
  const llamar = (e) => { let r; const res = { status(c) { r = { c }; return this; }, json(b) { r.b = b; return this; } }; let sig = null; responderError(e, res, (x) => { sig = x; }); return { r, sig }; };
  it("traduce los errores conocidos y deja pasar los demás", async () => {
    const e = entorno();
    const cod = async (p) => { try { await p; } catch (x) { return llamar(x).r?.c; } };
    assert.equal(await cod(e.casos.obtener({ code: "CS-1" })), 404);
    assert.equal(await cod(e.casos.agregarFoto({ code: "CS-1", url: "x" })), 400);
    const otro = new Error("boom");
    assert.equal(llamar(otro).sig, otro);
  });
});
