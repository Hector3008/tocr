import { useCallback, useEffect, useState } from "react";
import { api, ErrorApi, mensajeDeError, urlCuenta } from "./api.js";
import { puedeConfigurar, puedeRecepcion, puedeVer } from "./logica.js";
import Casos from "./Casos.jsx";
import Clientes from "./Clientes.jsx";
import Config from "./Config.jsx";
import NuevoCaso from "./NuevoCaso.jsx";

const VISTAS = ["casos", "nuevo", "clientes", "config"];
const desdeHash = () => { const [v, code] = location.hash.slice(1).split("/"); return { vista: VISTAS.includes(v) ? v : null, code: v === "casos" && code ? decodeURIComponent(code) : null }; };

// Sin enrutador (como topd): la vista sale del estado y del hash. Sin sesión o sin empresa se manda a `cuenta`.
export default function App() {
  const [yo, setYo] = useState(null);
  const [config, setConfig] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [problema, setProblema] = useState(null);
  const [clientePrevio, setClientePrevio] = useState(null);
  const [{ vista, code }, setNav] = useState(desdeHash);

  const cargar = useCallback(async () => {
    try {
      const d = await api.yo();
      if (d.debeCambiarPassword) return setProblema({ texto: "Debes cambiar tu contraseña temporal antes de usar tocr.", irACuenta: true });
      if (!d.empresaActivaId) return setProblema({ texto: "Elige una empresa para continuar.", irACuenta: true });
      const c = puedeVer(d.permisos) || puedeConfigurar(d.permisos) ? await api.config.leer().catch(() => ({ campos: [] })) : { campos: [] };
      setYo(d); setConfig(c); setProblema(null);
    } catch (e) {
      if (e instanceof ErrorApi && e.status === 401) setProblema({ texto: "Inicia sesión para continuar.", irACuenta: true });
      else setProblema({ texto: mensajeDeError(e), irACuenta: false });
    } finally { setCargando(false); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => { const f = () => setNav(desdeHash()); window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); }, []);

  const ir = (v, c = null) => { setNav({ vista: v, code: c }); history.replaceState(null, "", `#${v}${c ? `/${encodeURIComponent(c)}` : ""}`); };

  if (cargando) return <main className="centrado"><p className="cargando">Cargando…</p></main>;
  if (problema)
    return (
      <main className="centrado"><section className="aviso-pantalla"><p>{problema.texto}</p>
        {problema.irACuenta ? <a className="btn btn--primario" href={urlCuenta}>Ir a mi cuenta</a> : <button type="button" className="btn btn--primario" onClick={() => { setCargando(true); cargar(); }}>Reintentar</button>}
      </section></main>
    );

  const p = yo.permisos;
  const pestanas = [["casos", "Casos", puedeVer(p)], ["nuevo", "Nuevo caso", puedeRecepcion(p)], ["clientes", "Clientes", puedeVer(p)], ["config", "Configuración", puedeConfigurar(p)]].filter(([, , ok]) => ok);
  if (!pestanas.length)
    return <main className="centrado"><section className="aviso-pantalla"><p>Tu rol no tiene acceso a tocr.</p><a className="btn" href={urlCuenta}>Volver a mi cuenta</a></section></main>;
  const actual = pestanas.some(([k]) => k === vista) ? vista : pestanas[0][0];

  return (
    <main className="app">
      <nav className="barra" aria-label="Navegación">
        <a className="enlace" href={urlCuenta}>← Inicio</a>
        <span className="pestanas">
          {pestanas.map(([k, nombre]) => <button key={k} type="button" className={"pestana" + (actual === k ? " activa" : "")} onClick={() => { if (k === "nuevo") setClientePrevio(null); ir(k); }}>{nombre}</button>)}
        </span>
        {yo.empresa?.nombre && <span className="empresa">{yo.empresa.nombre}</span>}
      </nav>
      {actual === "casos" && <Casos config={config} permisos={p} abrir={code} alAbrir={(c) => ir("casos", c)} />}
      {actual === "nuevo" && <NuevoCaso key={clientePrevio?.id ?? "x"} clienteInicial={clientePrevio} config={config} puedeCrearCliente alCrear={(c) => ir("casos", c)} />}
      {actual === "clientes" && <Clientes config={config} puedeEditar={puedeRecepcion(p)} alNuevoCaso={puedeRecepcion(p) ? (c) => { setClientePrevio(c); ir("nuevo"); } : null} />}
      {actual === "config" && <Config config={config} alGuardar={setConfig} />}
    </main>
  );
}
