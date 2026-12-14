// Atributos de tocr en el catálogo común (core.catalogo). Código, nombre, categoría y precio son del núcleo;
// esto va en `atributos` (máximo 4 KB por ítem). Sirven tanto para productos como para servicios.
//   TIPO_ITEM: «servicio» o «producto» (si falta, la línea del caso queda sin tipo)
//   UNIDAD: cómo se cuenta («sesión», «dosis», «unidad», «kg»…)
//   DURACION_MIN: minutos que dura un servicio (informativo)
export const CAMPOS_TOCR = Object.freeze({
  TIPO_ITEM: "texto",
  UNIDAD: "texto",
  DURACION_MIN: "numero",
});

export const TIPOS_ITEM = ["servicio", "producto"];
