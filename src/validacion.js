import { ErrorTocr } from "./errores.js";
import { TIPOS_ITEM } from "./catalogo.js";

const ID = /^[a-f0-9]{24}$/i;
export const MAX_LINEAS = 100;

/** Id de Mongo como texto, o error. Rechaza objetos (?clienteId[$ne]=…). */
export function idValido(v, nombre = "id") {
  if (typeof v !== "string" || !ID.test(v)) throw new ErrorTocr("DATOS_INVALIDOS", `${nombre} inválido`);
  return v;
}

/** Texto recortado; `obligatorio` exige contenido. Devuelve "" si falta y no es obligatorio. */
export function texto(v, max, nombre, { obligatorio = false } = {}) {
  if (v === undefined || v === null || v === "") {
    if (obligatorio) throw new ErrorTocr("DATOS_INVALIDOS", `${nombre}: es obligatorio`);
    return "";
  }
  if (typeof v !== "string") throw new ErrorTocr("DATOS_INVALIDOS", `${nombre}: debe ser texto`);
  const t = v.trim();
  if (obligatorio && !t) throw new ErrorTocr("DATOS_INVALIDOS", `${nombre}: es obligatorio`);
  if (t.length > max) throw new ErrorTocr("DATOS_INVALIDOS", `${nombre}: máximo ${max} caracteres`);
  return t;
}

const CLAVE_ATRIBUTO = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
/** Atributos del sujeto: hasta 20 claves; valores simples (texto ≤200, número o booleano). Sin anidar. */
export function limpiarAtributos(entrada) {
  if (entrada === undefined || entrada === null) return {};
  if (typeof entrada !== "object" || Array.isArray(entrada))
    throw new ErrorTocr("DATOS_INVALIDOS", "atributos: debe ser un objeto { clave: valor }");
  const claves = Object.keys(entrada);
  if (claves.length > 20) throw new ErrorTocr("DATOS_INVALIDOS", "atributos: hasta 20");
  const out = {};
  for (const k of claves) {
    if (!CLAVE_ATRIBUTO.test(k) || k === "__proto__")
      throw new ErrorTocr("DATOS_INVALIDOS", `atributos: clave no válida (${k.slice(0, 20)}): letras, números y guion bajo, empieza con letra`);
    const v = entrada[k];
    if (v === null || v === undefined || v === "") continue;
    if (typeof v === "string") {
      if (v.length > 200) throw new ErrorTocr("DATOS_INVALIDOS", `atributos.${k}: máximo 200 caracteres`);
      out[k] = v.trim();
    } else if ((typeof v === "number" && Number.isFinite(v)) || typeof v === "boolean") out[k] = v;
    else throw new ErrorTocr("DATOS_INVALIDOS", `atributos.${k}: solo texto, número o sí/no`);
  }
  return out;
}

function fecha(v, nombre) {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime()) || d > new Date()) throw new ErrorTocr("DATOS_INVALIDOS", `${nombre}: fecha no válida`);
  return d;
}

/** Sujeto: con `parcial` solo valida y devuelve lo que vino (edición). */
export function limpiarSujeto(e = {}, { parcial = false } = {}) {
  const out = {};
  if (!parcial || e.nombre !== undefined) out.nombre = texto(e.nombre, 80, "nombre", { obligatorio: true });
  if (e.tipo !== undefined) out.tipo = texto(e.tipo, 40, "tipo");
  if (e.atributos !== undefined) out.atributos = limpiarAtributos(e.atributos);
  if (e.nacimiento !== undefined) out.nacimiento = fecha(e.nacimiento, "nacimiento");
  if (e.nota !== undefined) out.nota = texto(e.nota, 500, "nota");
  return out;
}

export function limpiarCaso(e = {}, { parcial = false } = {}) {
  const out = {};
  if (!parcial || e.titulo !== undefined) out.titulo = texto(e.titulo, 120, "titulo");
  if (!parcial || e.motivo !== undefined) out.motivo = texto(e.motivo, 500, "motivo");
  if (!parcial || e.notas !== undefined) out.notas = texto(e.notas, 4000, "notas");
  return out;
}

const redondear = (n) => Math.round(n * 100) / 100;
export const totalDe = (lineas) => redondear(lineas.reduce((s, l) => s + (l.precioUnitario ?? 0) * l.cantidad, 0));

/**
 * Líneas del caso (servicios y productos). Cada una: { codigo?, descripcion, cantidad, precioUnitario?, tipo?, nota? }.
 * `existentes` (edición) conserva el id de las que ya estaban; las nuevas reciben uno que no se repite.
 * Una línea con `codigo` se completa desde el catálogo antes de llegar aquí (ver casos.js); sin código es una línea libre.
 */
export function limpiarLineas(lineas, existentes = []) {
  if (lineas === undefined || lineas === null) return [];
  if (!Array.isArray(lineas)) throw new ErrorTocr("DATOS_INVALIDOS", "lineas: debe ser una lista");
  if (lineas.length > MAX_LINEAS) throw new ErrorTocr("LINEAS_DEMASIADAS", `Hasta ${MAX_LINEAS} líneas por caso`);
  const previas = new Set(existentes.map((l) => l.id));
  const usados = new Set();
  let siguiente = Math.max(0, ...existentes.map((l) => Number(String(l.id).replace(/\D/g, "")) || 0));
  return lineas.map((l, i) => {
    if (!l || typeof l !== "object" || Array.isArray(l)) throw new ErrorTocr("DATOS_INVALIDOS", `línea ${i + 1}: debe ser un objeto`);
    const n = `línea ${i + 1}`;
    const cantidad = l.cantidad === undefined ? 1 : l.cantidad;
    if (typeof cantidad !== "number" || !Number.isFinite(cantidad) || cantidad <= 0 || cantidad > 100000)
      throw new ErrorTocr("DATOS_INVALIDOS", `${n}: la cantidad debe ser un número mayor que 0`);
    let precio = l.precioUnitario ?? null;
    if (precio !== null && (typeof precio !== "number" || !Number.isFinite(precio) || precio < 0 || precio > 1e9))
      throw new ErrorTocr("DATOS_INVALIDOS", `${n}: el precio debe ser un número mayor o igual a 0`);
    const tipo = l.tipo ?? "";
    if (tipo !== "" && !TIPOS_ITEM.includes(tipo)) throw new ErrorTocr("DATOS_INVALIDOS", `${n}: tipo debe ser ${TIPOS_ITEM.join(" o ")}`);
    let id = typeof l.id === "string" && previas.has(l.id) && !usados.has(l.id) ? l.id : null;
    if (!id) { do { siguiente += 1; id = `L${siguiente}`; } while (previas.has(id) || usados.has(id)); }
    usados.add(id);
    return {
      id,
      codigo: texto(l.codigo, 40, `${n}: codigo`) || null,
      descripcion: texto(l.descripcion, 200, `${n}: descripcion`, { obligatorio: true }),
      cantidad,
      precioUnitario: precio === null ? null : redondear(precio),
      tipo,
      unidad: texto(l.unidad, 20, `${n}: unidad`),
      nota: texto(l.nota, 200, `${n}: nota`),
    };
  });
}
