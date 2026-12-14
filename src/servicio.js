import { ErrorTocr } from "./errores.js";
import { TIPO_CASO, ESTADOS_FINALES } from "./tipos.js";
import { TIPOS_ITEM } from "./catalogo.js";
import { MAX_FOTOS_CASO, urlDeFotoValida } from "./fotos.js";
import { idValido, texto, limpiarSujeto, limpiarCaso, limpiarLineas, totalDe } from "./validacion.js";
import { CONFIG_POR_DEFECTO, limpiarConfig, validarAtributos } from "./campos.js";

const DESTINOS = ["en_atencion", "atendido", "cerrado", "cancelado"];
const CAMPOS_CLIENTE = ["nombre", "telefono", "identificacion"];
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Servicio de tocr. Todas las operaciones corren dentro de la empresa activa (conEmpresa), que deja el
 * middleware de permisos del núcleo; `empresaId` se pasa donde el núcleo lo pide (clientes y catálogo).
 */
export function crearServicioCasos({ core, Sujeto, Foto, Config }) {
  const { documentos, modelos } = core;

  async function registrarEvento(tipo, { code, usuarioId, estacion, datos }) {
    // El evento no debe romper lo que ya se guardó
    try {
      await modelos.Evento.create({
        usuarioId, documentoCode: code, tipoDocumento: TIPO_CASO.tipo, estacion,
        tipo, origen: "servidor", ts: new Date(), recibidoTs: new Date(), datos,
      });
    } catch (e) {
      console.error("tocr: no se pudo guardar el evento", e);
    }
  }

  const dtoSujeto = (s) => ({
    id: String(s._id), clienteId: String(s.clienteId), nombre: s.nombre, tipo: s.tipo ?? "", atributos: s.atributos ?? {},
    nacimiento: s.nacimiento ?? null, nota: s.nota ?? "", activo: s.activo !== false, creadoTs: s.createdAt,
  });

  async function configDe() {
    const c = await Config.findOne({ clave: "config" }).lean();
    return c ? { sujeto: { ...CONFIG_POR_DEFECTO.sujeto, ...(c.sujeto ?? {}) }, campos: c.campos ?? [] } : structuredClone(CONFIG_POR_DEFECTO);
  }

  const config = {
    leer: configDe,
    async guardar({ entrada, usuarioId }) {
      const nueva = limpiarConfig(entrada);
      await Config.updateOne({ clave: "config" }, { $set: { ...nueva, actualizadoPor: usuarioId ?? null } }, { upsert: true });
      await registrarEvento("config.guardada", { usuarioId, estacion: "configuracion", datos: { campos: nueva.campos.length } });
      return nueva;
    },
  };

  const sujetos = {
    async crear({ empresaId, clienteId, entrada, usuarioId }) {
      idValido(clienteId, "clienteId");
      await core.clientes.instantanea({ empresaId, clienteId, campos: ["nombre"] }); // existe, activo y no anonimizado
      const d = limpiarSujeto(entrada);
      d.atributos = validarAtributos(entrada?.atributos, (await configDe()).campos);
      const s = await Sujeto.create({ ...d, clienteId, creadoPor: usuarioId ?? null });
      await registrarEvento("sujeto.creado", { usuarioId, estacion: "recepcion", datos: { sujetoId: String(s._id), clienteId } });
      return dtoSujeto(s.toObject());
    },

    async obtener({ sujetoId }) {
      const s = await Sujeto.findById(idValido(sujetoId, "sujetoId")).lean();
      if (!s) throw new ErrorTocr("SUJETO_NO_ENCONTRADO", "No existe el sujeto");
      return dtoSujeto(s);
    },

    async listar({ clienteId, texto: q, incluirInactivos = false, limite = 100 } = {}) {
      const f = {};
      if (clienteId !== undefined) f.clienteId = idValido(clienteId, "clienteId");
      if (!incluirInactivos) f.activo = true;
      if (typeof q === "string" && q.trim()) f.nombre = { $regex: escapar(q.trim().slice(0, 60)), $options: "i" };
      const filas = await Sujeto.find(f).sort({ nombre: 1 }).limit(Math.min(Math.max(Number(limite) || 100, 1), 200)).lean();
      return filas.map(dtoSujeto);
    },

    async editar({ sujetoId, entrada, usuarioId }) {
      idValido(sujetoId, "sujetoId");
      const cambios = limpiarSujeto(entrada, { parcial: true });
      if (cambios.atributos !== undefined) {
        const previo = await Sujeto.findById(sujetoId).lean();
        if (!previo) throw new ErrorTocr("SUJETO_NO_ENCONTRADO", "No existe el sujeto");
        cambios.atributos = validarAtributos(entrada.atributos, (await configDe()).campos, { previos: previo.atributos ?? {} });
      }
      if (entrada?.activo !== undefined) {
        if (typeof entrada.activo !== "boolean") throw new ErrorTocr("DATOS_INVALIDOS", "activo: debe ser verdadero o falso");
        cambios.activo = entrada.activo;
      }
      if (!Object.keys(cambios).length) throw new ErrorTocr("DATOS_INVALIDOS", "No hay nada que cambiar");
      const s = await Sujeto.findOneAndUpdate({ _id: sujetoId }, { $set: cambios }, { returnDocument: "after", lean: true });
      if (!s) throw new ErrorTocr("SUJETO_NO_ENCONTRADO", "No existe el sujeto");
      await registrarEvento("sujeto.editado", { usuarioId, estacion: "recepcion", datos: { sujetoId, campos: Object.keys(cambios) } });
      return dtoSujeto(s);
    },
  };

  // ---------- casos ----------
  async function cargarCaso(code) {
    const doc = await documentos.obtener({ code });
    if (!doc || doc.tipo !== TIPO_CASO.tipo) throw new ErrorTocr("CASO_NO_ENCONTRADO", `No existe el caso ${code}`);
    return doc;
  }

  // Las líneas con código se completan desde el catálogo (nombre, precio, tipo, unidad); lo que el usuario escribió gana.
  async function lineasCompletas({ empresaId, lineas, existentes = [] }) {
    if (lineas === undefined || lineas === null) return [];
    if (!Array.isArray(lineas)) throw new ErrorTocr("DATOS_INVALIDOS", "lineas: debe ser una lista");
    const nuevas = (l) => typeof l?.codigo === "string" && l.codigo.trim() && existentes.find((x) => x.id === l.id)?.codigo !== l.codigo.trim();
    const codigos = [...new Set(lineas.filter(nuevas).map((l) => l.codigo.trim()))];
    let porCodigo = new Map();
    if (codigos.length) {
      const snaps = await core.catalogo.instantanea({ empresaId, items: codigos, campos: ["nombre", "precio", "atributos"] });
      porCodigo = new Map(snaps.map((s) => [String(s.codigo).toLowerCase(), s]));
    }
    return lineas.map((l) => {
      if (!nuevas(l)) return l;
      const s = porCodigo.get(l.codigo.trim().toLowerCase());
      if (!s) return l;
      const tipoCat = s.atributos?.TIPO_ITEM;
      return {
        ...l,
        codigo: s.codigo,
        descripcion: l.descripcion || s.nombre,
        precioUnitario: l.precioUnitario ?? s.precio ?? null,
        tipo: l.tipo || (TIPOS_ITEM.includes(tipoCat) ? tipoCat : ""),
        unidad: l.unidad || (typeof s.atributos?.UNIDAD === "string" ? s.atributos.UNIDAD : ""),
      };
    });
  }

  const resumen = (d, nFotos = undefined) => ({
    code: d.code, estado: d.estado, version: d.version, creadoTs: d.createdAt, actualizadoTs: d.updatedAt,
    titulo: d.payload?.doc?.titulo ?? "", motivo: d.payload?.doc?.motivo ?? "",
    cliente: d.snapshot?.cliente ?? null, sujeto: d.snapshot?.sujeto ?? null,
    lineas: d.payload?.doc?.lineas?.length ?? 0, total: d.payload?.doc?.total ?? 0,
    ...(nFotos !== undefined && { fotos: nFotos }),
  });

  const casos = {
    async crear({ empresaId, clienteId, sujetoId, cabecera, lineas, usuarioId, permisos }) {
      idValido(clienteId, "clienteId");
      const cliente = await core.clientes.instantanea({ empresaId, clienteId, campos: CAMPOS_CLIENTE });
      let sujeto = null;
      if (sujetoId !== undefined && sujetoId !== null) {
        const s = await Sujeto.findById(idValido(sujetoId, "sujetoId")).lean();
        if (!s) throw new ErrorTocr("SUJETO_NO_ENCONTRADO", "No existe el sujeto");
        if (String(s.clienteId) !== String(clienteId)) throw new ErrorTocr("SUJETO_AJENO", "El sujeto no pertenece a ese cliente");
        if (s.activo === false) throw new ErrorTocr("SUJETO_INACTIVO", "El sujeto está dado de baja");
        sujeto = { sujetoId: String(s._id), nombre: s.nombre, tipo: s.tipo ?? "", atributos: s.atributos ?? {} };
      }
      const limpias = limpiarLineas(await lineasCompletas({ empresaId, lineas }));
      const doc = await documentos.crear({
        tipo: TIPO_CASO.tipo, usuarioId,
        snapshot: { cliente, sujeto },
        doc: { ...limpiarCaso(cabecera), lineas: limpias, total: totalDe(limpias) },
      });
      await registrarEvento("caso.creado", { code: doc.code, usuarioId, estacion: "recepcion", datos: { clienteId, sujetoId: sujeto?.sujetoId ?? null, lineas: limpias.length } });
      return { code: doc.code, estado: doc.estado, version: doc.version };
    },

    /** Casos con filtros opcionales; lectura directa sobre los documentos del motor (los más recientes primero). */
    async listar({ estados, clienteId, sujetoId, limite = 100 } = {}) {
      const f = { tipo: TIPO_CASO.tipo };
      if (estados?.length) f.estado = { $in: estados };
      if (clienteId !== undefined) f["snapshot.cliente.clienteId"] = idValido(clienteId, "clienteId");
      if (sujetoId !== undefined) f["snapshot.sujeto.sujetoId"] = idValido(sujetoId, "sujetoId");
      const docs = await modelos.Documento.find(f).sort({ createdAt: -1 }).limit(Math.min(Math.max(Number(limite) || 100, 1), 200)).lean();
      if (!docs.length) return [];
      const fotos = await Foto.find({ code: { $in: docs.map((d) => d.code) } }).lean();
      const cuenta = new Map();
      for (const x of fotos) cuenta.set(x.code, (cuenta.get(x.code) ?? 0) + 1);
      return docs.map((d) => resumen(d, cuenta.get(d.code) ?? 0));
    },

    async obtener({ code }) {
      const d = await cargarCaso(code);
      const fotos = await Foto.find({ code }).sort({ ts: 1 }).lean();
      return {
        ...resumen(d, fotos.length),
        editable: TIPO_CASO.editables.includes(d.estado),
        notas: d.payload?.doc?.notas ?? "",
        lineas: d.payload?.doc?.lineas ?? [],
        historial: (d.historial ?? []).map((h) => ({ de: h.de, a: h.a, ts: h.ts, usuarioId: h.usuarioId ?? null, motivo: h.motivo ?? null })),
        fotos: fotos.map((x) => ({ url: x.url, nota: x.nota ?? "", ts: x.ts, porId: x.porId ?? null })),
      };
    },

    /** Corrige título, motivo, notas y líneas (nueva versión). Solo se pasan los campos que cambian. */
    async editar({ empresaId, code, cabecera, lineas, esperaVersion, usuarioId }) {
      const d = await cargarCaso(code);
      if (!TIPO_CASO.editables.includes(d.estado))
        throw new ErrorTocr("ESTADO_NO_EDITABLE", `El caso ${code} está '${d.estado}': ya no se puede editar`);
      const previo = d.payload?.doc ?? {};
      const limpias = lineas === undefined ? (previo.lineas ?? []) : limpiarLineas(await lineasCompletas({ empresaId, lineas, existentes: previo.lineas ?? [] }), previo.lineas ?? []);
      const nuevo = await documentos.nuevaVersion({
        code, usuarioId, esperaVersion: esperaVersion ?? d.version,
        doc: { ...previo, ...limpiarCaso(cabecera, { parcial: true }), lineas: limpias, total: totalDe(limpias) },
      });
      await registrarEvento("caso.editado", { code, usuarioId, estacion: "atencion", datos: { version: nuevo.version } });
      return { code, estado: nuevo.estado, version: nuevo.version };
    },

    /** Mueve el caso entre estados. El motor valida la transición, el permiso y el motivo. */
    async cambiarEstado({ code, a, motivo, esperaVersion, usuarioId, permisos }) {
      if (!DESTINOS.includes(a)) throw new ErrorTocr("DESTINO_INVALIDO", `No se puede pasar a '${a}'`, { validos: DESTINOS });
      const d = await cargarCaso(code);
      if (a === "atendido" && !(d.payload?.doc?.lineas ?? []).length)
        throw new ErrorTocr("LINEAS_REQUERIDAS", "Registra al menos un servicio o producto antes de marcar el caso como atendido");
      const nuevo = await documentos.transicionar({ code, a, ...(motivo && { motivo }), usuarioId, permisos, esperaVersion: esperaVersion ?? d.version });
      return { code, estado: nuevo.estado, version: nuevo.version };
    },

    async agregarFoto({ code, url, nota, usuarioId }) {
      if (!urlDeFotoValida(url)) throw new ErrorTocr("FOTO_INVALIDA", "La URL de la foto no es válida");
      const d = await cargarCaso(code);
      if (ESTADOS_FINALES.includes(d.estado)) throw new ErrorTocr("ESTADO_NO_FOTOS", `El caso ${code} está '${d.estado}': ya no admite fotos`);
      if ((await Foto.countDocuments({ code })) >= MAX_FOTOS_CASO)
        throw new ErrorTocr("TOPE_FOTOS", `Un caso admite hasta ${MAX_FOTOS_CASO} fotos`);
      try {
        await Foto.create({ code, url, nota: texto(nota, 200, "nota"), porId: usuarioId ?? null });
      } catch (e) {
        if (e?.code === 11000) throw new ErrorTocr("FOTO_REPETIDA", "Esa foto ya está en el caso");
        throw e;
      }
      await registrarEvento("caso.foto", { code, usuarioId, estacion: "atencion", datos: { url } });
      return { code, url };
    },

    async quitarFoto({ code, url, usuarioId }) {
      const d = await cargarCaso(code);
      if (ESTADOS_FINALES.includes(d.estado)) throw new ErrorTocr("ESTADO_NO_FOTOS", `El caso ${code} está '${d.estado}': ya no admite cambios en las fotos`);
      const r = await Foto.deleteOne({ code, url: String(url ?? "") });
      if (!r.deletedCount) throw new ErrorTocr("FOTO_NO_ENCONTRADA", "Esa foto no está en el caso");
      await registrarEvento("caso.foto_quitada", { code, usuarioId, estacion: "atencion", datos: { url } });
      return { code, url };
    },
  };

  return { sujetos, casos, config };
}
