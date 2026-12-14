import { useCallback, useEffect, useState } from "react";
import { api, mensajeDeError } from "./api.js";
import Fotos from "./Fotos.jsx";
import LineasEditor from "./LineasEditor.jsx";
import { ESTADOS, ESTADOS_ACTIVOS, FINALES, MOTIVOS_CANCELACION, accionesDe, etiquetaEstado, lineaAFormulario, lineasAEnvio, monto, puedeTrabajar } from "./logica.js";

const FILTROS = [["activos", "Activos", ESTADOS_ACTIVOS], ["abierto", "Abiertos", ["abierto"]], ["en_atencion", "En atención", ["en_atencion"]], ["atendido", "Atendidos", ["atendido"]], ["finales", "Cerrados y cancelados", FINALES]];
const fecha = (t) => (t ? new Date(t).toLocaleString("es", { dateStyle: "short", timeStyle: "short" }) : "");

/** Lista de casos con filtro por estado; al abrir uno se ve el detalle. */
export default function Casos({ config, permisos, abrir, alAbrir }) {
  const [filtro, setFiltro] = useState("activos");
  const [casos, setCasos] = useState(null);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    setError("");
    try { setCasos((await api.casos.listar({ estado: FILTROS.find(([k]) => k === filtro)[2].join(","), limite: 200 })).casos); }
    catch (e) { setError(mensajeDeError(e)); setCasos([]); }
  }, [filtro]);
  useEffect(() => { setCasos(null); cargar(); }, [cargar]);

  if (abrir) return <DetalleCaso code={abrir} config={config} permisos={permisos} alVolver={() => { alAbrir(null); cargar(); }} />;

  const t = texto.trim().toLowerCase();
  const visibles = (casos ?? []).filter((c) => !t || [c.code, c.cliente?.nombre, c.sujeto?.nombre, c.titulo, c.motivo].some((x) => String(x ?? "").toLowerCase().includes(t)));
  return (
    <section>
      <div className="cabecera"><h1>Casos</h1><button type="button" className="btn" onClick={cargar}>Actualizar</button></div>
      <div className="botones botones--estado" role="group" aria-label="Filtrar por estado">
        {FILTROS.map(([k, nombre]) => <button key={k} type="button" className={"pestana" + (filtro === k ? " activa" : "")} onClick={() => setFiltro(k)}>{nombre}</button>)}
      </div>
      <label className="buscador">Buscar en la lista<input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={`Código, cliente o ${(config.sujeto?.singular ?? "sujeto").toLowerCase()}`} /></label>
      {error && <p className="aviso-error" role="alert">{error}</p>}
      {casos === null ? <p className="cargando">Cargando…</p> : visibles.length === 0 ? <p className="nota-suave">No hay casos en esta vista.</p> : (
        <ul className="lista">
          {visibles.map((c) => (
            <li key={c.code} className="tarjeta">
              <button type="button" className="tarjeta__cab" onClick={() => alAbrir(c.code)}>
                <span className="codigo">{c.code}</span>
                <span className="cliente">{c.cliente?.nombre ?? "—"}{c.sujeto ? ` · ${c.sujeto.nombre}` : ""}</span>
                <span className="meta"><span className={`chip chip--est-${c.estado}`}>{etiquetaEstado(c.estado)}</span> {c.titulo || c.motivo} · {c.lineas} líneas · {monto(c.total)}{c.fotos ? ` · ${c.fotos} fotos` : ""} · {fecha(c.creadoTs)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DetalleCaso({ code, config, permisos, alVolver }) {
  const [caso, setCaso] = useState(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [editando, setEditando] = useState(false);
  const [lineas, setLineas] = useState([]);
  const [notas, setNotas] = useState("");
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState("cliente_desistio");
  const [detalle, setDetalle] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    try { setCaso(await api.casos.obtener(code)); setError(""); } catch (e) { setError(mensajeDeError(e)); }
  }, [code]);
  useEffect(() => { cargar(); }, [cargar]);

  async function correr(fn, ok) {
    setOcupado(true); setError(""); setAviso("");
    try { await fn(); if (ok) setAviso(ok); await cargar(); }
    catch (e) { setError(mensajeDeError(e)); await cargar(); }
    finally { setOcupado(false); }
  }
  const empezarEdicion = () => { setLineas(caso.lineas.map(lineaAFormulario)); setNotas(caso.notas ?? ""); setEditando(true); };
  async function guardar(e) {
    e.preventDefault();
    const { lineas: envio, errores } = lineasAEnvio(lineas);
    if (errores.length) return setError(errores.join(" "));
    await correr(async () => { await api.casos.editar(code, { cabecera: { notas: notas.trim() }, lineas: envio, version: caso.version }); setEditando(false); }, "Cambios guardados.");
  }
  const cambiar = (accion) => {
    if (accion.pideMotivo) return setCancelando(true);
    correr(() => api.casos.estado(code, { a: accion.a, version: caso.version }), `Caso ${etiquetaEstado(accion.a).toLowerCase()}.`);
  };
  const confirmarCancelacion = () => correr(async () => { await api.casos.estado(code, { a: "cancelado", motivo: { codigo: motivo, ...(detalle.trim() && { detalle: detalle.trim() }) }, version: caso.version }); setCancelando(false); }, "Caso cancelado.");

  if (!caso) return <section><button type="button" className="enlace-btn" onClick={alVolver}>← Casos</button>{error ? <p className="aviso-error" role="alert">{error}</p> : <p className="cargando">Cargando…</p>}</section>;
  const acciones = accionesDe(caso.estado, permisos);
  const trabaja = puedeTrabajar(permisos);
  const etiqueta = config.sujeto?.singular ?? "Sujeto";
  const campos = config.campos ?? [];
  return (
    <section>
      <button type="button" className="enlace-btn" onClick={alVolver}>← Casos</button>
      <div className="cabecera"><h1>{caso.code}</h1><span className={`chip chip--est-${caso.estado}`}>{etiquetaEstado(caso.estado)}</span></div>
      <p><b>{caso.cliente?.nombre ?? "—"}</b>{caso.cliente?.telefono ? ` · ${caso.cliente.telefono}` : ""}</p>
      {caso.sujeto && (
        <p>{etiqueta}: <b>{caso.sujeto.nombre}</b>{campos.map((c) => (caso.sujeto.atributos?.[c.clave] !== undefined && caso.sujeto.atributos[c.clave] !== "" ? ` · ${c.etiqueta}: ${typeof caso.sujeto.atributos[c.clave] === "boolean" ? (caso.sujeto.atributos[c.clave] ? "sí" : "no") : caso.sujeto.atributos[c.clave]}` : "")).join("")}</p>
      )}
      {(caso.titulo || caso.motivo) && <p>{[caso.titulo, caso.motivo].filter(Boolean).join(" — ")}</p>}
      {error && <p className="aviso-error" role="alert">{error}</p>}
      {aviso && <p className="aviso-ok" role="status">{aviso}</p>}

      {!editando ? (
        <>
          <h2>Servicios y productos</h2>
          {caso.lineas.length === 0 ? <p className="nota-suave">Aún no hay líneas cargadas.</p> : (
            <ul className="lineas">
              {caso.lineas.map((l, i) => (
                <li key={l.id ?? i} className="linea"><span className="linea__texto"><span className="cant">{l.cantidad}</span><span className="desc">{l.descripcion}</span><span className="precio">{l.precioUnitario == null ? "—" : monto(l.cantidad * l.precioUnitario)}</span></span></li>
              ))}
            </ul>
          )}
          <p className="total">Total: {monto(caso.total)}</p>
          {caso.notas && <p className="nota">{caso.notas}</p>}
          {caso.editable && trabaja && <button type="button" className="btn" onClick={empezarEdicion}>Editar líneas y notas</button>}
        </>
      ) : (
        <form className="form" onSubmit={guardar} noValidate>
          <h2>Servicios y productos</h2>
          <LineasEditor lineas={lineas} alCambiar={setLineas} />
          <label>Notas<textarea rows={3} maxLength={2000} value={notas} onChange={(e) => setNotas(e.target.value)} /></label>
          <div className="botones">
            <button type="submit" className="btn btn--primario" disabled={ocupado}>Guardar</button>
            <button type="button" className="btn" onClick={() => setEditando(false)}>Descartar</button>
          </div>
        </form>
      )}

      {!editando && acciones.length > 0 && !cancelando && (
        <div className="botones botones--estado">
          {acciones.map((a) => <button key={a.a} type="button" className={"btn" + (a.pideMotivo ? " btn--peligro" : " btn--primario")} disabled={ocupado} onClick={() => cambiar(a)}>{a.etiqueta}</button>)}
        </div>
      )}
      {cancelando && (
        <div className="tarjeta tarjeta--form form">
          <label>Motivo<select value={motivo} onChange={(e) => setMotivo(e.target.value)}>{Object.entries(MOTIVOS_CANCELACION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Detalle (opcional)<input value={detalle} maxLength={300} onChange={(e) => setDetalle(e.target.value)} /></label>
          <div className="botones">
            <button type="button" className="btn btn--peligro" disabled={ocupado} onClick={confirmarCancelacion}>Confirmar cancelación</button>
            <button type="button" className="btn" onClick={() => setCancelando(false)}>Volver</button>
          </div>
        </div>
      )}

      <h2>Fotos</h2>
      <Fotos fotos={caso.fotos} alAgregar={caso.editable && trabaja ? (url) => correr(() => api.casos.agregarFoto(code, url)) : null} alQuitar={caso.editable && trabaja ? (url) => correr(() => api.casos.quitarFoto(code, url)) : null} />

      <h2>Historial</h2>
      <ul className="lista">
        {[...caso.historial].reverse().map((h, i) => (
          <li key={i} className="nota-suave">{fecha(h.ts)} · {h.de ? `${ESTADOS[h.de] ?? h.de} → ` : ""}{ESTADOS[h.a] ?? h.a}{h.motivo?.codigo ? ` (${MOTIVOS_CANCELACION[h.motivo.codigo] ?? h.motivo.codigo}${h.motivo.detalle ? `: ${h.motivo.detalle}` : ""})` : ""}</li>
        ))}
      </ul>
    </section>
  );
}
