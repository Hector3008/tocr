import { api } from "./api.js";
import Buscador from "./Buscador.jsx";
import { lineaDeCatalogo, lineaVacia, monto, totalDe, aNumero } from "./logica.js";

/** Lista editable de servicios y productos: se agregan desde el catálogo o como línea libre. `lineas` va en texto (ver lineaAFormulario). */
export default function LineasEditor({ lineas, alCambiar }) {
  const poner = (i, k, v) => alCambiar(lineas.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const quitar = (i) => alCambiar(lineas.filter((_, j) => j !== i));
  const total = totalDe(lineas.map((l) => ({ cantidad: aNumero(l.cantidad) || 0, precioUnitario: aNumero(l.precioUnitario) || 0 })));
  return (
    <div className="lineas-editor">
      <Buscador
        etiqueta="Buscar servicio o producto del catálogo"
        buscar={async (t) => (await api.catalogo.buscar(t)).items}
        pintar={(it) => <><b>{it.nombre}</b> <small>{it.codigo}{it.precio != null ? ` · ${monto(it.precio)}` : ""}{it.atributos?.TIPO_ITEM ? ` · ${it.atributos.TIPO_ITEM}` : ""}</small></>}
        alElegir={(it) => alCambiar([...lineas, lineaDeCatalogo(it)])}
      />
      <button type="button" className="btn" onClick={() => alCambiar([...lineas, lineaVacia()])}>+ Línea libre</button>
      {lineas.length === 0 && <p className="nota-suave">Aún no hay servicios ni productos. Puedes agregarlos ahora o después.</p>}
      <ul className="form-lineas">
        {lineas.map((l, i) => (
          <li key={l.id ?? `n${i}`} className="linea-editable">
            <input className="num" inputMode="decimal" aria-label="Cantidad" value={l.cantidad} onChange={(e) => poner(i, "cantidad", e.target.value)} />
            <input className="desc-in" aria-label="Descripción" placeholder="Descripción" maxLength={200} value={l.descripcion} onChange={(e) => poner(i, "descripcion", e.target.value)} />
            <input className="num" inputMode="decimal" aria-label="Precio unitario" placeholder="Precio" value={l.precioUnitario} onChange={(e) => poner(i, "precioUnitario", e.target.value)} />
            <button type="button" className="btn" aria-label={`Quitar la línea ${i + 1}`} onClick={() => quitar(i)}>✕</button>
            {l.codigo && <small className="nota-suave">{l.codigo}{l.tipo ? ` · ${l.tipo}` : ""}</small>}
          </li>
        ))}
      </ul>
      <p className="total">Total: {monto(total)}</p>
    </div>
  );
}
