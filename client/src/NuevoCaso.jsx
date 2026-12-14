import { useEffect, useState } from "react";
import { api, mensajeDeError } from "./api.js";
import Buscador from "./Buscador.jsx";
import FormSujeto from "./FormSujeto.jsx";
import LineasEditor from "./LineasEditor.jsx";
import { lineasAEnvio, resumenDeAtributos } from "./logica.js";

/** Abrir un caso: cliente → sujeto (opcional) → motivo → servicios y productos. */
export default function NuevoCaso({ config, alCrear, puedeCrearCliente, clienteInicial = null }) {
  const [cliente, setCliente] = useState(clienteInicial);
  const [sujetos, setSujetos] = useState([]);
  const [sujetoId, setSujetoId] = useState("");
  const [creandoSujeto, setCreandoSujeto] = useState(false);
  const [creandoCliente, setCreandoCliente] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [motivo, setMotivo] = useState("");
  const [lineas, setLineas] = useState([]);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const etiqueta = config.sujeto?.singular ?? "Sujeto";

  useEffect(() => {
    setSujetos([]); setSujetoId("");
    if (!cliente) return;
    api.sujetos.listar({ clienteId: cliente.id }).then((r) => setSujetos(r.sujetos), (e) => setError(mensajeDeError(e)));
  }, [cliente]);

  async function enviar(e) {
    e.preventDefault();
    setError("");
    const { lineas: envio, errores } = lineasAEnvio(lineas);
    if (errores.length) return setError(errores.join(" "));
    setEnviando(true);
    try {
      const r = await api.casos.crear({ clienteId: cliente.id, ...(sujetoId && { sujetoId }), cabecera: { titulo: titulo.trim(), motivo: motivo.trim() }, lineas: envio });
      alCrear(r.code);
    } catch (x) { setError(mensajeDeError(x)); }
    finally { setEnviando(false); }
  }

  if (!cliente)
    return (
      <section>
        <h1>Nuevo caso</h1>
        <h2>¿De quién es?</h2>
        <Buscador autoFoco etiqueta="Buscar cliente por nombre, teléfono o correo" buscar={async (t) => (await api.clientes.buscar(t)).clientes}
          pintar={(c) => <><b>{c.nombre}</b> <small>{[c.telefono, c.correo].filter(Boolean).join(" · ")}</small></>} alElegir={setCliente} />
        {puedeCrearCliente && !creandoCliente && <button type="button" className="btn" onClick={() => setCreandoCliente(true)}>+ Cliente nuevo</button>}
        {creandoCliente && <ClienteRapido alCrear={(c) => { setCliente(c); setCreandoCliente(false); }} alCancelar={() => setCreandoCliente(false)} />}
      </section>
    );

  return (
    <section>
      <h1>Nuevo caso</h1>
      <form className="form" onSubmit={enviar} noValidate>
        <p className="cliente-elegido"><b>{cliente.nombre}</b> <button type="button" className="enlace-btn" onClick={() => setCliente(null)}>cambiar</button></p>
        <label>{etiqueta}
          <select value={sujetoId} onChange={(e) => setSujetoId(e.target.value)}>
            <option value="">Sin {etiqueta.toLowerCase()}</option>
            {sujetos.map((s) => <option key={s.id} value={s.id}>{s.nombre}{resumenDeAtributos(config.campos ?? [], s.atributos) ? ` — ${resumenDeAtributos(config.campos ?? [], s.atributos)}` : ""}</option>)}
          </select>
        </label>
        {puedeCrearCliente && !creandoSujeto && <button type="button" className="btn" onClick={() => setCreandoSujeto(true)}>+ {etiqueta} nueva</button>}
        {creandoSujeto && <FormSujeto config={config} clienteId={cliente.id} alCancelar={() => setCreandoSujeto(false)}
          alGuardar={(s) => { setSujetos((a) => [...a, s]); setSujetoId(s.id); setCreandoSujeto(false); }} />}
        <label>Título (opcional)<input value={titulo} maxLength={120} onChange={(e) => setTitulo(e.target.value)} /></label>
        <label>Motivo de la visita<input value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} /></label>
        <h2>Servicios y productos</h2>
        <LineasEditor lineas={lineas} alCambiar={setLineas} />
        {error && <p className="aviso-error" role="alert">{error}</p>}
        <button type="submit" className="btn btn--primario btn--ancho" disabled={enviando}>{enviando ? "Abriendo…" : "Abrir caso"}</button>
      </form>
    </section>
  );
}

function ClienteRapido({ alCrear, alCancelar }) {
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  async function enviar(e) {
    e.preventDefault();
    if (!nombre.trim()) return setError("Escribe el nombre.");
    setGuardando(true); setError("");
    try { alCrear(await api.clientes.crear({ nombre: nombre.trim(), ...(telefono.trim() && { telefono: telefono.trim() }) })); }
    catch (x) { setError(mensajeDeError(x)); }
    finally { setGuardando(false); }
  }
  return (
    <form className="form tarjeta tarjeta--form" onSubmit={enviar} noValidate>
      <h2>Cliente nuevo</h2>
      <label>Nombre<input value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} autoFocus /></label>
      <label>Teléfono (con código de país si no es el de la empresa)<input inputMode="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} /></label>
      {error && <p className="aviso-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="submit" className="btn btn--primario" disabled={guardando}>{guardando ? "Guardando…" : "Guardar cliente"}</button>
        <button type="button" className="btn" onClick={alCancelar}>Cancelar</button>
      </div>
    </form>
  );
}
