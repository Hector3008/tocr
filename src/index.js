import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { TIPO_CASO, ESTACIONES, MOTIVOS_CANCELACION } from "./tipos.js";
import { CAMPOS_TOCR, TIPOS_ITEM } from "./catalogo.js";
import { sujetoSchema, fotoSchema, configSchema } from "./modelos.js";
import { PLANTILLAS_CAMPOS, TIPOS_CAMPO } from "./campos.js";
import { crearServicioFotos, fotosDeEntorno } from "./fotos.js";
import { crearServicioCasos } from "./servicio.js";
import { responderError } from "./errores.js";

export { TIPO_CASO, ESTACIONES, MOTIVOS_CANCELACION, ESTADOS_FINALES } from "./tipos.js";
export { CAMPOS_TOCR, TIPOS_ITEM } from "./catalogo.js";
export { ErrorTocr } from "./errores.js";
export { PLANTILLAS_CAMPOS, TIPOS_CAMPO, limpiarConfig, validarAtributos } from "./campos.js";

/**
 * Punto de entrada del servicio. El gateway lo monta así (misma forma que tobt y topd):
 *
 *   import { createRouter as crearTocr } from "tocr";
 *   gateway.use("/tocr", crearTocr({ core }));
 *
 * Registra el tipo de documento `caso` y los atributos del catálogo al montarse (idempotente).
 * No abre conexiones: usa el núcleo del gateway.
 */
const DIST_POR_DEFECTO = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "client", "dist");

export function createRouter({ core, fotos = fotosDeEntorno(), dist = DIST_POR_DEFECTO } = {}) {
  if (!core?.documentos || !core?.catalogo || !core?.clientes)
    throw new Error("tocr: createRouter necesita el núcleo (core) con documentos, catalogo y clientes");

  core.documentos.registrarTipo(TIPO_CASO);
  core.catalogo.registrarEsquema?.({ campos: { ...CAMPOS_TOCR } });

  const router = express.Router();
  const { autenticar, requierePermiso, eventos } = core;
  const Sujeto = core.model("TocrSujeto", sujetoSchema, "tocr_sujetos");
  const Foto = core.model("TocrFoto", fotoSchema, "tocr_fotos");
  const Config = core.model("TocrConfig", configSchema, "tocr_config");
  const { sujetos, casos, config } = crearServicioCasos({ core, Sujeto, Foto, Config });
  const fotosServicio = fotos?.subir ? fotos : crearServicioFotos({ config: fotos });

  // Quien tenga alguno de los permisos pasa (el núcleo comprueba uno solo por middleware).
  const alguno = (...req) => [
    autenticar(),
    async (r, res, next) => {
      for (const p of req) {
        const resultado = await new Promise((resolve) => {
          const falso = { status() { return falso; }, json() { resolve("no"); return falso; } };
          requierePermiso(p)(r, falso, (err) => { resolve("si"); next(err); });
        });
        if (resultado === "si") return;
      }
      res.status(403).json({ error: "permiso insuficiente" });
    },
  ];
  const deRecepcion = [autenticar(), requierePermiso(ESTACIONES.recepcion), eventos.middleware({ estacion: "recepcion" })];
  const deAtencion = [autenticar(), requierePermiso(ESTACIONES.atencion), eventos.middleware({ estacion: "atencion" })];
  const deTrabajo = [...alguno(ESTACIONES.recepcion, ESTACIONES.atencion), eventos.middleware({ estacion: "caso" })];
  const deLectura = [...alguno(ESTACIONES.recepcion, ESTACIONES.atencion, ESTACIONES.consulta), eventos.middleware({ estacion: "consulta" })];
  const quien = (r) => ({ usuarioId: r.auth.usuarioId, permisos: r.rol.permisos });
  const ir = (fn) => async (r, res, next) => { try { await fn(r, res); } catch (e) { responderError(e, res, next); } };

  // Subida de la imagen (la foto, reducida por el front, pesa más que el límite general): devuelve la URL de Drive.
  router.get("/fotos", ...deTrabajo, (_r, res) => res.json({ activo: fotosServicio.activo }));
  router.post("/fotos", ...deTrabajo, express.json({ limit: "7mb" }), ir(async (r, res) => {
    res.status(201).json(await fotosServicio.subir({ usuarioId: r.auth.usuarioId, imagen: r.body?.imagen }));
  }));

  router.use(express.json());

  // Configuración por empresa: nombre del sujeto y datos que se piden de él. Leer: quien trabaja; cambiar: tocr:configurar.
  router.get("/config", ...deLectura, ir(async (_r, res) => res.json({ ...(await config.leer()), tiposCampo: TIPOS_CAMPO })));
  router.get("/config/plantillas", ...deLectura, (_r, res) => res.json({ plantillas: PLANTILLAS_CAMPOS }));
  router.put("/config", autenticar(), requierePermiso("tocr:configurar"), eventos.middleware({ estacion: "configuracion" }), ir(async (r, res) => {
    res.json(await config.guardar({ entrada: r.body, usuarioId: r.auth.usuarioId }));
  }));

  // Sujetos (mascotas, vehículos…): los crea y corrige la recepción; los lee quien trabaja o consulta.
  router.get("/sujetos", ...deLectura, ir(async (r, res) => {
    res.json({ sujetos: await sujetos.listar({ clienteId: r.query.clienteId, texto: r.query.q, incluirInactivos: r.query.inactivos === "1" }) });
  }));
  router.post("/clientes/:clienteId/sujetos", ...deRecepcion, ir(async (r, res) => {
    res.status(201).json(await sujetos.crear({ empresaId: r.auth.empresaId, clienteId: r.params.clienteId, entrada: r.body, usuarioId: r.auth.usuarioId }));
  }));
  router.get("/sujetos/:id", ...deLectura, ir(async (r, res) => res.json(await sujetos.obtener({ sujetoId: r.params.id }))));
  router.put("/sujetos/:id", ...deRecepcion, ir(async (r, res) => {
    res.json(await sujetos.editar({ sujetoId: r.params.id, entrada: r.body, usuarioId: r.auth.usuarioId }));
  }));

  // Casos
  router.get("/opciones", ...deLectura, (_r, res) => res.json({ motivosCancelacion: MOTIVOS_CANCELACION, tiposItem: TIPOS_ITEM, estados: Object.keys(TIPO_CASO.permisos).concat(TIPO_CASO.estadoInicial) }));
  router.get("/casos", ...deLectura, ir(async (r, res) => {
    const estados = typeof r.query.estado === "string" && r.query.estado ? r.query.estado.split(",").slice(0, 8) : undefined;
    res.json({ casos: await casos.listar({ estados, clienteId: r.query.clienteId, sujetoId: r.query.sujetoId, limite: r.query.limite }) });
  }));
  router.post("/casos", ...deRecepcion, ir(async (r, res) => {
    res.status(201).json(await casos.crear({ empresaId: r.auth.empresaId, clienteId: r.body?.clienteId, sujetoId: r.body?.sujetoId, cabecera: r.body?.cabecera, lineas: r.body?.lineas, ...quien(r) }));
  }));
  router.get("/casos/:code", ...deLectura, ir(async (r, res) => res.json(await casos.obtener({ code: r.params.code }))));
  router.put("/casos/:code", ...deTrabajo, ir(async (r, res) => {
    res.json(await casos.editar({ empresaId: r.auth.empresaId, code: r.params.code, cabecera: r.body?.cabecera, lineas: r.body?.lineas, esperaVersion: r.body?.version, usuarioId: r.auth.usuarioId }));
  }));
  // Cambiar de estado: { a, motivo?: { codigo, detalle? }, version? }. El motor exige el permiso de la estación de destino.
  router.post("/casos/:code/estado", ...deTrabajo, ir(async (r, res) => {
    res.json(await casos.cambiarEstado({ code: r.params.code, a: r.body?.a, motivo: r.body?.motivo, esperaVersion: r.body?.version, ...quien(r) }));
  }));
  // Fotos del caso (la imagen ya está en Drive: se guarda su URL)
  router.post("/casos/:code/fotos", ...deTrabajo, ir(async (r, res) => {
    res.status(201).json(await casos.agregarFoto({ code: r.params.code, url: r.body?.url, nota: r.body?.nota, usuarioId: r.auth.usuarioId }));
  }));
  router.delete("/casos/:code/fotos", ...deTrabajo, ir(async (r, res) => {
    res.json(await casos.quitarFoto({ code: r.params.code, url: r.body?.url, usuarioId: r.auth.usuarioId }));
  }));

  router.get("/estado", (_r, res) => res.json({ servicio: "tocr", tipo: TIPO_CASO.tipo, estaciones: Object.values(ESTACIONES) }));
  // Front (React + Vite, client/dist commiteado) en la raíz del montaje: `<base>/tocr/`. Pide la API en relativo.
  if (fs.existsSync(path.join(dist, "index.html")))
    router.use(
      express.static(dist, {
        index: "index.html",
        setHeaders(res, archivo) {
          if (archivo.endsWith(".html")) res.setHeader("Cache-Control", "no-cache");
          else res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        },
      }),
    );
  return router;
}
