import { useEffect, useRef, useState } from "react";
import { mensajeDeError } from "./api.js";

/**
 * Buscador con espera: `buscar(texto)` devuelve la lista; `pintar(elemento)` da el texto de cada resultado;
 * al elegir se llama a `alElegir(elemento)`. Sirve para clientes y para el catálogo.
 */
export default function Buscador({ buscar, pintar, alElegir, etiqueta, espera = 350, autoFoco = false }) {
  const [texto, setTexto] = useState("");
  const [lista, setLista] = useState(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const fn = useRef(buscar); fn.current = buscar;

  useEffect(() => {
    const t = texto.trim();
    if (t.length < 2) { setLista(null); setError(""); return undefined; }
    let vigente = true;
    setCargando(true);
    const id = setTimeout(async () => {
      try { const x = await fn.current(t); if (vigente) { setLista(x); setError(""); } }
      catch (e) { if (vigente) setError(mensajeDeError(e)); }
      finally { if (vigente) setCargando(false); }
    }, espera);
    return () => { vigente = false; clearTimeout(id); };
  }, [texto, espera]);

  return (
    <div className="buscador-cat">
      <input type="search" className="buscador" placeholder={etiqueta} aria-label={etiqueta} value={texto} autoFocus={autoFoco} onChange={(e) => setTexto(e.target.value)} />
      {error && <p className="aviso-error" role="alert">{error}</p>}
      {cargando && <p className="nota-suave">Buscando…</p>}
      {lista && !cargando && (lista.length === 0 ? <p className="nota-suave">Sin coincidencias.</p> : (
        <ul className="buscador-cat__lista">
          {lista.map((x) => (
            <li key={x.id}>
              <button type="button" className="btn" onClick={() => { alElegir(x); setTexto(""); setLista(null); }}>Elegir</button> {pintar(x)}
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}
