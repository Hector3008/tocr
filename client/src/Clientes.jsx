import { useEffect, useState } from "react";
import { api, mensajeDeError } from "./api.js";
import Buscador from "./Buscador.jsx";
import FormSujeto from "./FormSujeto.jsx";
import { resumenDeAtributos } from "./logica.js";

/** Buscar un cliente y ver o editar sus mascotas/vehículos/… (el sujeto que la empresa configuró). */
export default function Clientes({ config, puedeEditar, alNuevoCaso }) {
  const [cliente, setCliente] = useState(null);
  const [sujetos, setSujetos] = useState(null);
  const [editando, setEditando] = useState(null); // sujeto, "nuevo" o null
  const [error, setError] = useState("");
  const singular = config.sujeto?.singular ?? "Sujeto";
  const plural = config.sujeto?.plural ?? "Sujetos";

  useEffect(() => {
    setSujetos(null); setEditando(null);
    if (!cliente) return;
    api.sujetos.listar({ clienteId: cliente.id, inactivos: "1" }).then((r) => setSujetos(r.sujetos), (e) => { setError(mensajeDeError(e)); setSujetos([]); });
  }, [cliente]);

  return (
    <section>
      <h1>Clientes</h1>
      {!cliente ? (
        <Buscador autoFoco etiqueta="Buscar cliente por nombre, teléfono o correo" buscar={async (t) => (await api.clientes.buscar(t)).clientes}
          pintar={(c) => <><b>{c.nombre}</b> <small>{[c.telefono, c.correo].filter(Boolean).join(" · ")}</small></>} alElegir={setCliente} />
      ) : (
        <>
          <p className="cliente-elegido"><b>{cliente.nombre}</b> <small>{[cliente.telefono, cliente.correo].filter(Boolean).join(" · ")}</small> <button type="button" className="enlace-btn" onClick={() => setCliente(null)}>otro cliente</button></p>
          {error && <p className="aviso-error" role="alert">{error}</p>}
          <h2>{plural}</h2>
          {sujetos === null ? <p className="cargando">Cargando…</p> : sujetos.length === 0 ? <p className="nota-suave">Este cliente aún no tiene {plural.toLowerCase()}.</p> : (
            <ul className="lista">
              {sujetos.map((s) => (
                <li key={s.id} className="tarjeta tarjeta__cuerpo">
                  <b>{s.nombre}</b>{!s.activo && <span className="chip"> inactivo</span>}
                  <p className="meta">{resumenDeAtributos(config.campos ?? [], s.atributos) || "Sin datos"}</p>
                  {s.nota && <p className="nota-suave">{s.nota}</p>}
                  {puedeEditar && <button type="button" className="btn" onClick={() => setEditando(s)}>Editar</button>}
                </li>
              ))}
            </ul>
          )}
          {puedeEditar && !editando && <button type="button" className="btn" onClick={() => setEditando("nuevo")}>+ {singular} nueva</button>}
          {editando && (
            <FormSujeto key={editando === "nuevo" ? "n" : editando.id} config={config} clienteId={cliente.id} sujeto={editando === "nuevo" ? null : editando} alCancelar={() => setEditando(null)}
              alGuardar={(s) => { setSujetos((a) => (editando === "nuevo" ? [...a, s] : a.map((x) => (x.id === s.id ? s : x)))); setEditando(null); }} />
          )}
          {alNuevoCaso && <button type="button" className="btn btn--primario btn--ancho" onClick={() => alNuevoCaso(cliente)}>Abrir caso para {cliente.nombre}</button>}
        </>
      )}
    </section>
  );
}
