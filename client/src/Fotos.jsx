import { useEffect, useState } from "react";
import { api, mensajeDeError } from "./api.js";
import { fotoReducida } from "./foto.js";
import { miniaturaDe } from "./logica.js";

// ¿Están configuradas las fotos en el servidor? Se pregunta una sola vez y se recuerda.
let consulta = null;
const fotosActivas = () => (consulta ??= api.fotos.estado().then((r) => r.activo === true, () => { consulta = null; return false; }));

/** Fotos del caso: miniaturas que abren la foto completa y botones para tomar o elegir otra (se sube a Drive; solo viaja la URL). */
export default function Fotos({ fotos = [], max = 30, alAgregar = null, alQuitar = null }) {
  const [activo, setActivo] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState("");
  const editable = Boolean(alAgregar);
  useEffect(() => { if (editable) fotosActivas().then(setActivo); }, [editable]);
  if (!fotos.length && !(editable && activo)) return <p className="nota-suave">Sin fotos.</p>;

  async function elegir(e) {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    setSubiendo(true); setError("");
    try {
      const { url } = await api.fotos.subir(await fotoReducida(archivo));
      await alAgregar(url);
    } catch (x) { setError(mensajeDeError(x)); }
    finally { setSubiendo(false); }
  }
  async function quitar(url) {
    setError("");
    try { await alQuitar(url); } catch (x) { setError(mensajeDeError(x)); }
  }
  return (
    <div className="fotos" role="group" aria-label="Fotos del caso">
      {fotos.map((f) => (
        <span key={f.url} className="fotos__item">
          <a href={f.url} target="_blank" rel="noreferrer"><img src={miniaturaDe(f.url, 300)} alt={f.nota || "Foto del caso"} loading="lazy" /></a>
          {alQuitar && <button type="button" className="fotos__quitar" aria-label="Quitar foto" onClick={() => quitar(f.url)}>✕</button>}
        </span>
      ))}
      {editable && activo && fotos.length < max && (
        <>
          <label className={"btn fotos__agregar" + (subiendo ? " btn--ocupado" : "")}>
            {subiendo ? "Subiendo…" : "📷 Foto"}
            <input type="file" accept="image/*" capture="environment" hidden disabled={subiendo} onChange={elegir} />
          </label>
          {!subiendo && (
            <label className="btn fotos__agregar" aria-label="Elegir de la galería" title="Galería">
              🖼️
              <input type="file" accept="image/*" hidden onChange={elegir} />
            </label>
          )}
        </>
      )}
      {editable && !activo && <p className="nota-suave">Las fotos aún no están configuradas en el servidor.</p>}
      {error && <span className="aviso-error" role="alert">{error}</span>}
    </div>
  );
}
