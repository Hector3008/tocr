// Campos configurables del sujeto (la mascota, el vehículo…): cada empresa decide qué datos pide.
// Sin configuración, los atributos son libres (ver limpiarAtributos). Con configuración, solo valen los campos definidos.
import { ErrorTocr } from "./errores.js";
import { texto, limpiarAtributos } from "./validacion.js";

export const TIPOS_CAMPO = ["texto", "numero", "booleano", "lista", "fecha"];
export const MAX_CAMPOS = 30;
const CLAVE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const mal = (m) => new ErrorTocr("DATOS_INVALIDOS", m);

export const CONFIG_POR_DEFECTO = Object.freeze({ sujeto: { singular: "Sujeto", plural: "Sujetos" }, campos: [] });

/** Valida y normaliza la configuración completa que llega de la pantalla (reemplaza la anterior). */
export function limpiarConfig(e = {}) {
  if (!e || typeof e !== "object" || Array.isArray(e)) throw mal("La configuración debe ser un objeto");
  const s = e.sujeto ?? {};
  const sujeto = {
    singular: texto(s.singular, 30, "sujeto.singular") || CONFIG_POR_DEFECTO.sujeto.singular,
    plural: texto(s.plural, 30, "sujeto.plural") || CONFIG_POR_DEFECTO.sujeto.plural,
  };
  const lista = e.campos ?? [];
  if (!Array.isArray(lista)) throw mal("campos: debe ser una lista");
  if (lista.length > MAX_CAMPOS) throw mal(`campos: hasta ${MAX_CAMPOS}`);
  const vistas = new Set();
  const campos = lista.map((c, i) => {
    const n = `campo ${i + 1}`;
    if (!c || typeof c !== "object" || Array.isArray(c)) throw mal(`${n}: debe ser un objeto`);
    const clave = texto(c.clave, 40, `${n}: clave`, { obligatorio: true });
    if (!CLAVE.test(clave) || clave === "__proto__") throw mal(`${n}: la clave usa letras, números y guion bajo, y empieza con letra`);
    if (vistas.has(clave.toLowerCase())) throw mal(`${n}: la clave «${clave}» está repetida`);
    vistas.add(clave.toLowerCase());
    if (!TIPOS_CAMPO.includes(c.tipo)) throw mal(`${n}: tipo debe ser ${TIPOS_CAMPO.join(", ")}`);
    if (c.obligatorio !== undefined && typeof c.obligatorio !== "boolean") throw mal(`${n}: obligatorio debe ser verdadero o falso`);
    const out = { clave, etiqueta: texto(c.etiqueta, 40, `${n}: etiqueta`) || clave, tipo: c.tipo, obligatorio: c.obligatorio === true, ayuda: texto(c.ayuda, 120, `${n}: ayuda`) };
    if (c.tipo === "lista") {
      if (!Array.isArray(c.opciones)) throw mal(`${n}: la lista necesita opciones`);
      const ops = c.opciones.map((o, j) => texto(o, 40, `${n}: opción ${j + 1}`, { obligatorio: true }));
      if (ops.length < 2 || ops.length > 30) throw mal(`${n}: la lista necesita entre 2 y 30 opciones`);
      if (new Set(ops.map((o) => o.toLowerCase())).size !== ops.length) throw mal(`${n}: hay opciones repetidas`);
      out.opciones = ops;
    }
    if (c.tipo === "numero") {
      for (const k of ["min", "max"]) {
        if (c[k] === undefined || c[k] === null || c[k] === "") continue;
        if (typeof c[k] !== "number" || !Number.isFinite(c[k])) throw mal(`${n}: ${k} debe ser un número`);
        out[k] = c[k];
      }
      if (out.min !== undefined && out.max !== undefined && out.min > out.max) throw mal(`${n}: min no puede ser mayor que max`);
      out.unidad = texto(c.unidad, 12, `${n}: unidad`);
    }
    return out;
  });
  return { sujeto, campos };
}

/**
 * Atributos de un sujeto contra los campos de la empresa.
 * - Sin campos definidos: atributos libres (reglas básicas).
 * - Con campos: solo valen esas claves (las que el sujeto ya tenía de antes se conservan aunque se hayan quitado de la lista),
 *   cada valor debe respetar su tipo, y los obligatorios deben venir cuando se crea o se reenvían los atributos.
 */
export function validarAtributos(entrada, campos, { previos = {} } = {}) {
  const atributos = limpiarAtributos(entrada);
  if (!campos?.length) return atributos;
  const porClave = new Map(campos.map((c) => [c.clave, c]));
  for (const k of Object.keys(atributos)) {
    const c = porClave.get(k);
    if (!c) {
      if (k in previos) continue;
      throw new ErrorTocr("ATRIBUTO_DESCONOCIDO", `El dato «${k}» no está configurado para esta empresa`);
    }
    const v = atributos[k];
    const n = `«${c.etiqueta}»`;
    if (c.tipo === "texto" && typeof v !== "string") throw mal(`${n}: debe ser texto`);
    if (c.tipo === "numero") {
      if (typeof v !== "number") throw mal(`${n}: debe ser un número`);
      if (c.min !== undefined && v < c.min) throw mal(`${n}: mínimo ${c.min}`);
      if (c.max !== undefined && v > c.max) throw mal(`${n}: máximo ${c.max}`);
    }
    if (c.tipo === "booleano" && typeof v !== "boolean") throw mal(`${n}: debe ser sí o no`);
    if (c.tipo === "lista" && !c.opciones.includes(v)) throw mal(`${n}: elige una de ${c.opciones.join(", ")}`);
    if (c.tipo === "fecha" && (typeof v !== "string" || !FECHA.test(v) || Number.isNaN(Date.parse(v)))) throw mal(`${n}: fecha AAAA-MM-DD`);
  }
  for (const c of campos)
    if (c.obligatorio && atributos[c.clave] === undefined) throw mal(`«${c.etiqueta}» es obligatorio`);
  return atributos;
}

// Punto de partida que la pantalla puede ofrecer y la empresa luego ajusta (no se aplica sola).
export const PLANTILLAS_CAMPOS = Object.freeze({
  veterinaria: {
    sujeto: { singular: "Mascota", plural: "Mascotas" },
    campos: [
      { clave: "especie", etiqueta: "Especie", tipo: "lista", obligatorio: true, opciones: ["Perro", "Gato", "Ave", "Roedor", "Reptil", "Otro"] },
      { clave: "raza", etiqueta: "Raza", tipo: "texto" },
      { clave: "sexo", etiqueta: "Sexo", tipo: "lista", opciones: ["Macho", "Hembra"] },
      { clave: "color", etiqueta: "Color", tipo: "texto" },
      { clave: "pesoKg", etiqueta: "Peso", tipo: "numero", min: 0, max: 200, unidad: "kg" },
      { clave: "esterilizado", etiqueta: "Esterilizado", tipo: "booleano" },
      { clave: "microchip", etiqueta: "Microchip", tipo: "texto" },
      { clave: "alergias", etiqueta: "Alergias", tipo: "texto" },
    ],
  },
  peluqueria_canina: {
    sujeto: { singular: "Mascota", plural: "Mascotas" },
    campos: [
      { clave: "raza", etiqueta: "Raza", tipo: "texto", obligatorio: true },
      { clave: "tamano", etiqueta: "Tamaño", tipo: "lista", obligatorio: true, opciones: ["Pequeño", "Mediano", "Grande", "Gigante"] },
      { clave: "pelaje", etiqueta: "Pelaje", tipo: "lista", opciones: ["Corto", "Medio", "Largo", "Rizado"] },
      { clave: "temperamento", etiqueta: "Temperamento", tipo: "texto" },
      { clave: "pesoKg", etiqueta: "Peso", tipo: "numero", min: 0, max: 100, unidad: "kg" },
    ],
  },
  taller: {
    sujeto: { singular: "Vehículo", plural: "Vehículos" },
    campos: [
      { clave: "placa", etiqueta: "Placa", tipo: "texto", obligatorio: true },
      { clave: "marca", etiqueta: "Marca", tipo: "texto" },
      { clave: "modelo", etiqueta: "Modelo", tipo: "texto" },
      { clave: "anio", etiqueta: "Año", tipo: "numero", min: 1950, max: 2100 },
      { clave: "kilometraje", etiqueta: "Kilometraje", tipo: "numero", min: 0, unidad: "km" },
    ],
  },
});
