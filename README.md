# tocr — to Case Record

Servicio de la base común (`core`) para registrar **clientes, sujetos atendidos, productos y servicios prestados por caso, con fotos**. Pensado para una veterinaria, pero sin vocabulario de rubro en el código: «mascota», «especie» o «raza» son texto y atributos que cada empresa elige usar.

Es un paquete ES module que exporta `createRouter({ core })`; el gateway lo monta en `/tocr`:

```js
import { createRouter as crearTocr } from "tocr";
gateway.use("/tocr", crearTocr({ core }));
```

## Conceptos

- **Cliente**: el del núcleo (`core.clientes`).
- **Producto / servicio**: ítem del catálogo del núcleo (`core.catalogo`) con los atributos `TIPO_ITEM` (`servicio` o `producto`), `UNIDAD` y `DURACION_MIN`.
- **Sujeto**: lo que se atiende y pertenece a un cliente (mascota, vehículo…). Colección `tocr_sujetos`: nombre, tipo, atributos simples, nacimiento, nota, activo.
- **Caso**: documento `caso` (prefijo `CS`, p. ej. `CS-0000001`) con cliente y sujeto copiados al crearlo, líneas (servicios y productos, desde el catálogo o libres), notas y total.
- **Fotos**: la base guarda solo la URL de Google Drive (colección `tocr_fotos`, hasta 30 por caso). No crean versiones del caso.

## Datos configurables del sujeto

Cada empresa define qué pide de su sujeto (`PUT /config`, permiso `tocr:configurar`; el administrador ya lo tiene): el nombre («Mascota», «Vehículo»…) y una lista de campos `{ clave, etiqueta, tipo, obligatorio, opciones, min, max, unidad, ayuda }` con tipos `texto`, `numero`, `booleano`, `lista` y `fecha` (AAAA-MM-DD). Hasta 30 campos. Sin configuración los atributos son libres; con ella solo valen esos campos y se validan tipo, rango y obligatorios. `GET /config/plantillas` ofrece puntos de partida (`veterinaria`, `peluqueria_canina`, `taller`) que la pantalla puede aplicar y la empresa ajustar. Al cambiar la lista, los sujetos viejos conservan sus datos.

## Estados y estaciones

```
abierto ─► en_atencion ─► atendido ─► cerrado
   │            │            └─► en_atencion
   ├─► atendido (atención rápida)
   └─► cancelado (motivo)  ◄── también desde en_atencion
```

| Estación | Permiso | Puede |
|---|---|---|
| Recepción | `estacion:recepcion` | crear casos y sujetos, cerrar y cancelar |
| Atención | `estacion:atencion` | pasar a `en_atencion` y `atendido` |
| Consulta | `estacion:consulta` | solo leer |

Roles de la plantilla `tocr` en `core`: `recepcion_casos`, `atencion_casos`, `consulta_casos`.

## Rutas (`/tocr`)

`GET /estado` (pública) · `GET /opciones` · `GET|PUT /config` · `GET /config/plantillas` · `GET /sujetos?clienteId=&q=&inactivos=1` · `POST /clientes/:clienteId/sujetos` · `GET|PUT /sujetos/:id` · `GET /casos?estado=a,b&clienteId=&sujetoId=` · `POST /casos` · `GET|PUT /casos/:code` · `POST /casos/:code/estado` `{ a, motivo?, version? }` · `POST /fotos` `{ imagen }` (sube a Drive y devuelve la URL) · `POST|DELETE /casos/:code/fotos` `{ url, nota? }`.

Las escrituras exigen sesión y la cabecera `x-requested-with` (CSRF del núcleo).

## Fotos (Google Drive)

Variables de entorno: `TOCR_FOTOS_CARPETA_ID` y, o bien OAuth (`GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN`), o una cuenta de servicio (`GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`). Sin ellas las fotos quedan apagadas (`GET /fotos` → `activo: false`). Límite: 4 MB, JPEG/PNG/WebP, 150 subidas por persona y hora.

## Pruebas

`npm test` (Node >= 22). No necesita MongoDB: el servicio se prueba con un núcleo falso y el montaje con el `core` real sin conexión abierta.
