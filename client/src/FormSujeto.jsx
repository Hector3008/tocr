import { useState } from "react";
import { api, mensajeDeError } from "./api.js";
import { atributosDeFormulario, valoresIniciales } from "./logica.js";

/** Formulario del sujeto según los campos que la empresa configuró. Con `sujeto` edita; sin él, crea para `clienteId`. */
export default function FormSujeto({ config, clienteId, sujeto = null, alGuardar, alCancelar }) {
  const campos = config.campos ?? [];
  const [nombre, setNombre] = useState(sujeto?.nombre ?? "");
  const [nacimiento, setNacimiento] = useState(sujeto?.nacimiento ? String(sujeto.nacimiento).slice(0, 10) : "");
  const [nota, setNota] = useState(sujeto?.nota ?? "");
  const [valores, setValores] = useState(() => valoresIniciales(campos, sujeto?.atributos));
  const [errores, setErrores] = useState({});
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const etiqueta = config.sujeto?.singular ?? "Sujeto";

  async function enviar(e) {
    e.preventDefault();
    setError("");
    const { atributos, errores: er } = atributosDeFormulario(campos, valores, sujeto?.atributos);
    setErrores(er);
    if (!nombre.trim()) return setError("Escribe el nombre.");
    if (Object.keys(er).length) return;
    setGuardando(true);
    try {
      const cuerpo = { nombre: nombre.trim(), nacimiento: nacimiento || null, nota: nota.trim(), atributos };
      const r = sujeto ? await api.sujetos.editar(sujeto.id, cuerpo) : await api.sujetos.crear(clienteId, cuerpo);
      alGuardar(r);
    } catch (x) { setError(mensajeDeError(x)); }
    finally { setGuardando(false); }
  }
  const poner = (k, v) => setValores((a) => ({ ...a, [k]: v }));

  return (
    <form className="form tarjeta tarjeta--form" onSubmit={enviar} noValidate>
      <h2>{sujeto ? `Editar ${etiqueta.toLowerCase()}` : `Nueva ${etiqueta.toLowerCase()}`}</h2>
      <label>Nombre<input value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} required /></label>
      {campos.map((c) => (
        <label key={c.clave} className={errores[c.clave] ? "campo--error" : ""}>
          {c.etiqueta}{c.obligatorio ? " *" : ""}{c.unidad ? ` (${c.unidad})` : ""}
          {c.tipo === "lista" ? (
            <select value={valores[c.clave]} onChange={(e) => poner(c.clave, e.target.value)}>
              <option value="">—</option>
              {c.opciones.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          ) : c.tipo === "booleano" ? (
            <select value={valores[c.clave]} onChange={(e) => poner(c.clave, e.target.value)}>
              <option value="">—</option><option value="si">Sí</option><option value="no">No</option>
            </select>
          ) : c.tipo === "fecha" ? (
            <input type="date" value={valores[c.clave]} onChange={(e) => poner(c.clave, e.target.value)} />
          ) : (
            <input inputMode={c.tipo === "numero" ? "decimal" : "text"} value={valores[c.clave]} onChange={(e) => poner(c.clave, e.target.value)} />
          )}
          {c.ayuda && <small>{c.ayuda}</small>}
          {errores[c.clave] && <small className="aviso-error" role="alert">{errores[c.clave]}</small>}
        </label>
      ))}
      <label>Fecha de nacimiento<input type="date" value={nacimiento} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setNacimiento(e.target.value)} /></label>
      <label>Nota<input value={nota} maxLength={500} onChange={(e) => setNota(e.target.value)} /></label>
      {error && <p className="aviso-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="submit" className="btn btn--primario" disabled={guardando}>{guardando ? "Guardando…" : "Guardar"}</button>
        <button type="button" className="btn" onClick={alCancelar}>Cancelar</button>
      </div>
    </form>
  );
}
