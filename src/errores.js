import { ErrorDocumento, ErrorCliente, ErrorCatalogo } from "core";

export class ErrorTocr extends Error {
  constructor(codigo, mensaje, detalle) {
    super(mensaje);
    this.name = "ErrorTocr";
    this.codigo = codigo;
    this.detalle = detalle;
  }
}

/** Traduce los errores conocidos a una respuesta HTTP; lo demás pasa a `next` (500). */
export function responderError(e, res, next) {
  if (e instanceof ErrorTocr) {
    const http = e.codigo.endsWith("NO_ENCONTRADO") || e.codigo.endsWith("NO_ENCONTRADA") ? 404
      : ["ESTADO_NO_EDITABLE", "ESTADO_NO_FOTOS", "SUJETO_INACTIVO", "FOTO_REPETIDA", "TOPE_FOTOS"].includes(e.codigo) ? 409
      : e.codigo === "FOTO_GRANDE" ? 413
      : e.codigo === "LIMITE_FOTOS" ? 429
      : e.codigo === "FOTOS_NO_CONFIGURADAS" ? 503
      : e.codigo.startsWith("GOOGLE_") ? 502
      : 400;
    return res.status(http).json({ error: e.message, codigo: e.codigo, detalle: e.detalle });
  }
  if (e instanceof ErrorDocumento) {
    const http = { DOCUMENTO_NO_ENCONTRADO: 404, CONFLICTO_VERSION: 409, PERMISO_INSUFICIENTE: 403, ESTADO_NO_EDITABLE: 409 }[e.codigo] ?? 400;
    return res.status(http).json({ error: e.message, codigo: e.codigo, detalle: e.detalle });
  }
  if (e instanceof ErrorCliente || e instanceof ErrorCatalogo) {
    const http = e.codigo === "NO_ENCONTRADO" ? 404 : e.codigo === "PERMISO_INSUFICIENTE" ? 403 : 400;
    return res.status(http).json({ error: e.message, codigo: e.codigo, detalle: e.detalle });
  }
  next(e);
}
