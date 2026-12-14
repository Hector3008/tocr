// Lógica pura del front de tocr (sin React ni red): permisos, estados, formularios de campos y montos.

/** Misma regla que el núcleo: `*`, el permiso exacto o `recurso:*`. */
export function permite(permisos, requerido) {
  return (permisos ?? []).some((p) => p === "*" || p === requerido || (p.endsWith(":*") && requerido.startsWith(p.slice(0, -1))));
}
export const puedeRecepcion = (p) => permite(p, "estacion:recepcion");
export const puedeAtencion = (p) => permite(p, "estacion:atencion");
export const puedeVer = (p) => puedeRecepcion(p) || puedeAtencion(p) || permite(p, "estacion:consulta");
export const puedeTrabajar = (p) => puedeRecepcion(p) || puedeAtencion(p);
export const puedeConfigurar = (p) => permite(p, "tocr:configurar");

export const ESTADOS = {
  abierto: "Abierto",
  en_atencion: "En atención",
  atendido: "Atendido",
  cerrado: "Cerrado",
  cancelado: "Cancelado",
};
export const etiquetaEstado = (e) => ESTADOS[e] ?? e;
export const ESTADOS_ACTIVOS = ["abierto", "en_atencion", "atendido"];
export const FINALES = ["cerrado", "cancelado"];
export const MOTIVOS_CANCELACION = { cliente_desistio: "El cliente desistió", duplicado: "Caso duplicado", error_de_carga: "Error de carga", otro: "Otro motivo" };

const TRANSICIONES = { abierto: ["en_atencion", "atendido", "cancelado"], en_atencion: ["atendido", "cancelado"], atendido: ["cerrado", "en_atencion"] };

/** Botones de estado que se ofrecen: cada destino exige la estación del servidor (atención: en_atencion/atendido; recepción: cerrado/cancelado). */
export function accionesDe(estado, permisos) {
  const exige = { en_atencion: puedeAtencion, atendido: puedeAtencion, cerrado: puedeRecepcion, cancelado: puedeRecepcion };
  return (TRANSICIONES[estado] ?? [])
    .filter((a) => exige[a](permisos))
    .map((a) => ({
      a,
      pideMotivo: a === "cancelado",
      etiqueta: a === "en_atencion" ? (estado === "atendido" ? "Reabrir atención" : "Iniciar atención") : a === "atendido" ? "Marcar atendido" : a === "cerrado" ? "Cerrar caso" : "Cancelar caso",
    }));
}

export const redondear = (n) => Math.round(n * 100) / 100;
export const totalDe = (lineas) => redondear(lineas.reduce((s, l) => s + (Number(l.precioUnitario) || 0) * (Number(l.cantidad) || 0), 0));
export const monto = (n) => Number(n ?? 0).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Número escrito por una persona: acepta coma decimal. Vacío → null; inválido → NaN. */
export function aNumero(t) {
  const s = String(t ?? "").trim().replace(",", ".");
  if (!s) return null;
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

export function miniaturaDe(url, ancho = 400) {
  const id = /[?&]id=([\w-]+)/.exec(String(url ?? ""))?.[1];
  return id ? `https://drive.google.com/thumbnail?id=${id}&sz=w${ancho}` : "";
}
export function reducirDimensiones(ancho, alto, max = 1600) {
  const escala = Math.min(1, max / Math.max(ancho, alto));
  return { ancho: Math.round(ancho * escala), alto: Math.round(alto * escala) };
}

// ---- Datos configurables del sujeto ----
/** Valores iniciales del formulario (todo texto, para poder editarlo) a partir de los atributos guardados. */
export function valoresIniciales(campos, atributos = {}) {
  return Object.fromEntries(campos.map((c) => {
    const v = atributos[c.clave];
    return [c.clave, v === undefined || v === null ? (c.tipo === "booleano" ? "" : "") : c.tipo === "booleano" ? (v ? "si" : "no") : String(v)];
  }));
}

/**
 * Del formulario a los atributos que espera el servidor, y los errores que se pueden ver antes de enviar.
 * Devuelve { atributos, errores: { clave: mensaje } }.
 */
export function atributosDeFormulario(campos, valores, previos = {}) {
  const atributos = {};
  const errores = {};
  for (const c of campos) {
    const crudo = String(valores[c.clave] ?? "").trim();
    if (!crudo) { if (c.obligatorio) errores[c.clave] = `«${c.etiqueta}» es obligatorio`; continue; }
    if (c.tipo === "numero") {
      const n = aNumero(crudo);
      if (Number.isNaN(n)) errores[c.clave] = `«${c.etiqueta}» debe ser un número`;
      else if (c.min !== undefined && n < c.min) errores[c.clave] = `«${c.etiqueta}»: mínimo ${c.min}`;
      else if (c.max !== undefined && n > c.max) errores[c.clave] = `«${c.etiqueta}»: máximo ${c.max}`;
      else atributos[c.clave] = n;
    } else if (c.tipo === "booleano") atributos[c.clave] = crudo === "si";
    else atributos[c.clave] = crudo;
  }
  // Lo que el sujeto ya tenía de un campo que se quitó de la lista se conserva (el servidor lo admite)
  const claves = new Set(campos.map((c) => c.clave));
  for (const [k, v] of Object.entries(previos)) if (!claves.has(k)) atributos[k] = v;
  return { atributos, errores };
}

/** «Perro · Mestiza · 8 kg» para las tarjetas: solo lo que tiene valor, en el orden configurado. */
export function resumenDeAtributos(campos, atributos = {}) {
  const partes = [];
  for (const c of campos) {
    const v = atributos[c.clave];
    if (v === undefined || v === null || v === "") continue;
    partes.push(c.tipo === "booleano" ? (v ? c.etiqueta : `No ${c.etiqueta.toLowerCase()}`) : c.tipo === "numero" && c.unidad ? `${v} ${c.unidad}` : String(v));
  }
  return partes.join(" · ");
}

/** Campo vacío para el editor de configuración. */
export const campoNuevo = () => ({ clave: "", etiqueta: "", tipo: "texto", obligatorio: false, opciones: [], min: "", max: "", unidad: "", ayuda: "" });

/** De la configuración del servidor al estado del editor (todo texto) y de vuelta. */
export function configAFormulario(c) {
  return {
    singular: c.sujeto?.singular ?? "", plural: c.sujeto?.plural ?? "",
    campos: (c.campos ?? []).map((x) => ({ ...campoNuevo(), ...x, opciones: x.opciones ?? [], min: x.min ?? "", max: x.max ?? "", unidad: x.unidad ?? "", ayuda: x.ayuda ?? "" })),
  };
}
const claveDe = (etiqueta) => {
  const base = String(etiqueta).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+(.)?/g, (_m, c) => (c ? c.toUpperCase() : "")).replace(/^[^A-Za-z]+/, "");
  return base ? base[0].toLowerCase() + base.slice(1, 40) : "";
};
export function formularioAConfig(f) {
  const errores = [];
  const campos = f.campos.map((x, i) => {
    const etiqueta = String(x.etiqueta).trim();
    const clave = String(x.clave).trim() || claveDe(etiqueta);
    if (!etiqueta) errores.push(`Campo ${i + 1}: escribe el nombre`);
    const out = { clave, etiqueta, tipo: x.tipo, obligatorio: Boolean(x.obligatorio) };
    if (String(x.ayuda).trim()) out.ayuda = String(x.ayuda).trim();
    if (x.tipo === "lista") {
      out.opciones = (Array.isArray(x.opciones) ? x.opciones : String(x.opciones).split(",")).map((o) => String(o).trim()).filter(Boolean);
      if (out.opciones.length < 2) errores.push(`«${etiqueta || `Campo ${i + 1}`}»: la lista necesita al menos 2 opciones`);
    }
    if (x.tipo === "numero") {
      for (const k of ["min", "max"]) {
        const n = aNumero(x[k]);
        if (Number.isNaN(n)) errores.push(`«${etiqueta}»: ${k} debe ser un número`);
        else if (n !== null) out[k] = n;
      }
      if (String(x.unidad).trim()) out.unidad = String(x.unidad).trim();
    }
    return out;
  });
  return { errores, config: { sujeto: { singular: f.singular.trim(), plural: f.plural.trim() }, campos } };
}

// ---- Líneas del caso (servicios y productos) ----
export const lineaVacia = () => ({ codigo: "", descripcion: "", cantidad: "1", precioUnitario: "", tipo: "", unidad: "", nota: "" });

/** Línea del formulario a partir de un ítem del catálogo. */
export function lineaDeCatalogo(item) {
  const t = item.atributos?.TIPO_ITEM;
  return {
    ...lineaVacia(), codigo: item.codigo, descripcion: item.nombre,
    precioUnitario: item.precio === null || item.precio === undefined ? "" : String(item.precio),
    tipo: t === "servicio" || t === "producto" ? t : "", unidad: typeof item.atributos?.UNIDAD === "string" ? item.atributos.UNIDAD : "",
  };
}
/** Línea guardada en el servidor a la del formulario (todo texto). */
export const lineaAFormulario = (l) => ({ ...lineaVacia(), ...l, codigo: l.codigo ?? "", cantidad: String(l.cantidad ?? 1), precioUnitario: l.precioUnitario === null || l.precioUnitario === undefined ? "" : String(l.precioUnitario), unidad: l.unidad ?? "", nota: l.nota ?? "" });

/** Líneas del formulario al cuerpo que espera el servidor, con los errores que se ven antes de enviar. */
export function lineasAEnvio(lineas) {
  const errores = [];
  const out = lineas.map((l, i) => {
    const n = `Línea ${i + 1}`;
    const cantidad = aNumero(l.cantidad);
    const precio = aNumero(l.precioUnitario);
    if (!String(l.descripcion).trim()) errores.push(`${n}: escribe qué es`);
    if (cantidad === null || Number.isNaN(cantidad) || cantidad <= 0) errores.push(`${n}: la cantidad debe ser mayor que 0`);
    if (Number.isNaN(precio) || (precio !== null && precio < 0)) errores.push(`${n}: el precio no es válido`);
    const o = { descripcion: String(l.descripcion).trim(), cantidad, precioUnitario: precio };
    if (l.id) o.id = l.id;
    if (String(l.codigo).trim()) o.codigo = String(l.codigo).trim();
    if (l.tipo) o.tipo = l.tipo;
    if (String(l.unidad).trim()) o.unidad = String(l.unidad).trim();
    if (String(l.nota).trim()) o.nota = String(l.nota).trim();
    return o;
  });
  return { lineas: out, errores };
}
