// Cliente HTTP del front de tocr. El front se sirve en `<base>/tocr/` y la API vive en `<base>/`; con "../" relativo al
// documento se obtiene `<base>/` sin conocer el BASE_PATH (mismo origen: la cookie de sesión funciona).
const BASE = new URL("../", document.baseURI).pathname;

/** Dónde iniciar sesión o elegir empresa (el front de `cuenta`). */
export const urlCuenta = BASE + "cuenta/";

export class ErrorApi extends Error {
  constructor(status, codigo, mensaje, datos) {
    super(mensaje || "Error inesperado");
    this.status = status;
    this.codigo = codigo;
    this.datos = datos;
  }
}

async function pedir(metodo, ruta, cuerpo) {
  const cabeceras = { Accept: "application/json" };
  const opciones = { method: metodo, credentials: "same-origin", headers: cabeceras };
  if (metodo !== "GET") cabeceras["x-requested-with"] = "tocr"; // protección CSRF del núcleo
  if (cuerpo !== undefined) {
    cabeceras["Content-Type"] = "application/json";
    opciones.body = JSON.stringify(cuerpo);
  }
  let r;
  try {
    r = await fetch(BASE + ruta, opciones);
  } catch {
    throw new ErrorApi(0, "SIN_CONEXION", "No se pudo conectar con el servidor.");
  }
  const datos = await r.json().catch(() => null);
  if (!r.ok) {
    const e = datos?.error;
    throw new ErrorApi(r.status, datos?.codigo ?? e?.codigo ?? null, datos?.mensaje ?? (typeof e === "string" ? e : e?.mensaje) ?? null, datos);
  }
  return datos;
}

/** Lo mínimo de /auth/yo que usa este front: permisos y empresa activa. */
export function normalizarYo(d) {
  const yo = d?.yo ?? d ?? {};
  const empresas = yo.empresas ?? yo.membresias ?? [];
  const activa = empresas.find((e) => (e.empresaId ?? e.id ?? e._id) === (yo.empresaActivaId ?? yo.empresaId));
  return {
    empresaActivaId: yo.empresaActivaId ?? yo.empresaId ?? null,
    empresa: activa ? { nombre: activa.nombre ?? activa.empresa?.nombre ?? "" } : null,
    permisos: Array.isArray(yo.permisos) ? yo.permisos : [],
    debeCambiarPassword: Boolean(yo.debeCambiarPassword ?? yo.usuario?.debeCambiarPassword),
  };
}

const enc = encodeURIComponent;
const q = (o) => new URLSearchParams(Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ""))).toString();

export const api = {
  yo: async () => normalizarYo(await pedir("GET", "auth/yo")),
  config: {
    leer: () => pedir("GET", "tocr/config"),
    guardar: (cuerpo) => pedir("PUT", "tocr/config", cuerpo),
    plantillas: () => pedir("GET", "tocr/config/plantillas"),
  },
  clientes: {
    buscar: (texto) => pedir("GET", `clientes?${q({ q: texto, limite: 20 })}`),
    crear: (cuerpo) => pedir("POST", "clientes", cuerpo),
  },
  catalogo: { buscar: (texto) => pedir("GET", `catalogo?${q({ q: texto, limite: 20 })}`) },
  sujetos: {
    listar: (f) => pedir("GET", `tocr/sujetos?${q(f)}`),
    crear: (clienteId, cuerpo) => pedir("POST", `tocr/clientes/${enc(clienteId)}/sujetos`, cuerpo),
    editar: (id, cuerpo) => pedir("PUT", `tocr/sujetos/${enc(id)}`, cuerpo),
  },
  casos: {
    listar: (f) => pedir("GET", `tocr/casos?${q(f)}`),
    obtener: (code) => pedir("GET", `tocr/casos/${enc(code)}`),
    crear: (cuerpo) => pedir("POST", "tocr/casos", cuerpo),
    editar: (code, cuerpo) => pedir("PUT", `tocr/casos/${enc(code)}`, cuerpo),
    estado: (code, cuerpo) => pedir("POST", `tocr/casos/${enc(code)}/estado`, cuerpo),
    agregarFoto: (code, url, nota) => pedir("POST", `tocr/casos/${enc(code)}/fotos`, { url, nota }),
    quitarFoto: (code, url) => pedir("DELETE", `tocr/casos/${enc(code)}/fotos`, { url }),
  },
  fotos: {
    estado: () => pedir("GET", "tocr/fotos"),
    subir: (imagen) => pedir("POST", "tocr/fotos", { imagen }),
  },
};

export function mensajeDeError(e) {
  if (!(e instanceof ErrorApi)) return "Ocurrió un error inesperado.";
  if (e.status === 0) return e.message;
  if (e.status === 401) return "Tu sesión caducó. Vuelve a entrar.";
  if (e.status === 403) return "Tu rol no puede hacer esto.";
  if (e.status === 429) return "Demasiados intentos. Espera unos minutos.";
  if (e.codigo === "CONFLICTO_VERSION") return "Otra persona cambió este caso mientras lo editabas. Ábrelo de nuevo para ver lo último.";
  if (e.codigo === "ESTADO_NO_EDITABLE") return "Este caso ya no se puede editar.";
  if (e.codigo === "TRANSICION_INVALIDA") return "Ese cambio de estado ya no es posible. Se recargó el caso.";
  if (e.codigo === "PERMISO_INSUFICIENTE") return "Tu rol no puede hacer este paso.";
  if (e.codigo === "MOTIVO_REQUERIDO") return "Elige el motivo.";
  if (e.status >= 500) return "El servidor tuvo un problema. Intenta de nuevo en un momento.";
  return e.message || "No se pudo completar la acción.";
}
