// Reglas del documento de tocr (to Case Record). Se registran en el motor al montar el servicio
// (core.documentos.registrarTipo); viajan con este código, los documentos viven en MongoDB.
//
// Un solo tipo, `caso`, con prefijo CS: el código (CS-0000001) acompaña al caso toda su vida.
//
//   abierto ─► en_atencion ─► atendido ─► cerrado
//      │            │            │
//      │            │            └─► en_atencion   (se reabre la atención, p. ej. falta algo)
//      │            └─► cancelado (motivo)
//      ├─► atendido                  (atención rápida: se salta «en_atencion»)
//      └─► cancelado (motivo)        salida final: no se llegó a atender
//
// Estaciones (una por estado de entrada: el motor admite un solo permiso por estado):
//   recepción  (mostrador)  crea el caso, lo cierra («cobrado/entregado») y lo cancela
//   atención   (quien presta el servicio)  entra a en_atencion y atendido
//   consulta   solo lee
// El motor NO comprueba quién edita en cada estado: las rutas del servicio lo exigen.
export const ESTACIONES = Object.freeze({
  recepcion: "estacion:recepcion",
  atencion: "estacion:atencion",
  consulta: "estacion:consulta",
});

export const MOTIVOS_CANCELACION = ["cliente_desistio", "duplicado", "error_de_carga", "otro"];

export const TIPO_CASO = Object.freeze({
  tipo: "caso",
  prefijo: "CS",
  estadoInicial: "abierto",
  transiciones: {
    abierto: ["en_atencion", "atendido", "cancelado"],
    en_atencion: ["atendido", "cancelado"],
    atendido: ["cerrado", "en_atencion"],
  },
  permisos: {
    en_atencion: ESTACIONES.atencion,
    atendido: ESTACIONES.atencion,
    cerrado: ESTACIONES.recepcion,
    cancelado: ESTACIONES.recepcion,
  },
  motivos: {
    cancelado: MOTIVOS_CANCELACION,
  },
  // Editable mientras no es final. Quién edita en cada estado lo decide el servicio, no el motor.
  editables: ["abierto", "en_atencion", "atendido"],
});

export const ESTADOS_FINALES = ["cerrado", "cancelado"];
