import { useEffect, useState } from "react";
import { api, mensajeDeError } from "./api.js";
import { campoNuevo, configAFormulario, formularioAConfig } from "./logica.js";

const TIPOS = { texto: "Texto", numero: "Número", booleano: "Sí / No", lista: "Lista de opciones", fecha: "Fecha" };

/** Qué datos se piden del sujeto (mascota, vehículo…) en esta empresa. Cada empresa define los suyos. */
export default function Config({ config, alGuardar }) {
  const [f, setF] = useState(() => configAFormulario(config));
  const [plantillas, setPlantillas] = useState({});
  const [errores, setErrores] = useState([]);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [guardando, setGuardando] = useState(false);
  useEffect(() => { api.config.plantillas().then((r) => setPlantillas(r.plantillas ?? {}), () => {}); }, []);

  const campo = (i, k, v) => setF((a) => ({ ...a, campos: a.campos.map((c, j) => (j === i ? { ...c, [k]: v } : c)) }));
  const mover = (i, d) => setF((a) => { const c = [...a.campos]; const j = i + d; if (j < 0 || j >= c.length) return a; [c[i], c[j]] = [c[j], c[i]]; return { ...a, campos: c }; });
  const aplicar = (k) => {
    const p = plantillas[k];
    if (!p) return;
    if (f.campos.some((c) => c.etiqueta) && !window.confirm("Esto reemplaza los datos que tienes configurados. ¿Seguir?")) return;
    setF(configAFormulario(p)); setAviso(""); setErrores([]);
  };

  async function enviar(e) {
    e.preventDefault();
    setError(""); setAviso("");
    const { config: cuerpo, errores: er } = formularioAConfig(f);
    setErrores(er);
    if (er.length) return;
    setGuardando(true);
    try { const r = await api.config.guardar(cuerpo); alGuardar(r); setF(configAFormulario(r)); setAviso("Configuración guardada."); }
    catch (x) { setError(mensajeDeError(x)); }
    finally { setGuardando(false); }
  }

  return (
    <section>
      <h1>Configuración</h1>
      <p className="nota-suave">Define qué se atiende (mascota, vehículo, equipo…) y qué datos se piden de cada uno. Lo ya guardado no se pierde si cambias los datos.</p>
      <form className="form" onSubmit={enviar} noValidate>
        {Object.keys(plantillas).length > 0 && (
          <label>Empezar desde una plantilla
            <select value="" onChange={(e) => aplicar(e.target.value)}><option value="">Elegir…</option>{Object.entries(plantillas).map(([k, p]) => <option key={k} value={k}>{p.sujeto?.plural ?? k} ({k.replace(/_/g, " ")})</option>)}</select>
          </label>
        )}
        <label>Se llama (singular)<input value={f.singular} maxLength={30} placeholder="Mascota" onChange={(e) => setF({ ...f, singular: e.target.value })} /></label>
        <label>Se llama (plural)<input value={f.plural} maxLength={30} placeholder="Mascotas" onChange={(e) => setF({ ...f, plural: e.target.value })} /></label>
        <h2>Datos que se piden</h2>
        {f.campos.length === 0 && <p className="nota-suave">Sin datos configurados: se aceptan datos libres.</p>}
        {f.campos.map((c, i) => (
          <fieldset key={i} className="tarjeta tarjeta--form">
            <legend>Dato {i + 1}</legend>
            <label>Nombre<input value={c.etiqueta} maxLength={60} onChange={(e) => campo(i, "etiqueta", e.target.value)} /></label>
            <label>Tipo<select value={c.tipo} onChange={(e) => campo(i, "tipo", e.target.value)}>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            {c.tipo === "lista" && <label>Opciones (separadas por coma)<input value={Array.isArray(c.opciones) ? c.opciones.join(", ") : c.opciones} onChange={(e) => campo(i, "opciones", e.target.value)} /></label>}
            {c.tipo === "numero" && <div className="botones"><label>Mínimo<input inputMode="decimal" value={c.min} onChange={(e) => campo(i, "min", e.target.value)} /></label><label>Máximo<input inputMode="decimal" value={c.max} onChange={(e) => campo(i, "max", e.target.value)} /></label><label>Unidad<input value={c.unidad} maxLength={12} placeholder="kg" onChange={(e) => campo(i, "unidad", e.target.value)} /></label></div>}
            <label>Ayuda (opcional)<input value={c.ayuda} maxLength={120} onChange={(e) => campo(i, "ayuda", e.target.value)} /></label>
            <label className="check"><input type="checkbox" checked={c.obligatorio} onChange={(e) => campo(i, "obligatorio", e.target.checked)} /> Obligatorio</label>
            <div className="botones">
              <button type="button" className="btn" aria-label="Subir" disabled={i === 0} onClick={() => mover(i, -1)}>↑</button>
              <button type="button" className="btn" aria-label="Bajar" disabled={i === f.campos.length - 1} onClick={() => mover(i, 1)}>↓</button>
              <button type="button" className="btn btn--peligro" onClick={() => setF((a) => ({ ...a, campos: a.campos.filter((_, j) => j !== i) }))}>Quitar</button>
            </div>
          </fieldset>
        ))}
        {f.campos.length < 30 && <button type="button" className="btn" onClick={() => setF((a) => ({ ...a, campos: [...a.campos, campoNuevo()] }))}>+ Agregar dato</button>}
        {errores.length > 0 && <ul className="aviso-error" role="alert">{errores.map((x) => <li key={x}>{x}</li>)}</ul>}
        {error && <p className="aviso-error" role="alert">{error}</p>}
        {aviso && <p className="aviso-ok" role="status">{aviso}</p>}
        <button type="submit" className="btn btn--primario btn--ancho" disabled={guardando}>{guardando ? "Guardando…" : "Guardar configuración"}</button>
      </form>
    </section>
  );
}
