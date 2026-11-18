# Mis rutas — fase 2: el mapa 3D de tus entrenos y «mis segmentos»

> 18-nov-2026. Estudio de solo lectura (código de las dos apps, BD de producción
> con SELECT de esquema y recuentos, y las páginas reales de los proveedores).
> Petición del dueño: «copiar un poco el sistema de Garmin con *mis segmentos*;
> un mapa 3D de tus rutas, con todas las rutas de tus entrenos en el mapa».
> Estado: PROPUESTA. Nada construido. La fase 1 de «Mis rutas» (`/rutas`: GPX y
> pueblos guardados con el tiempo por el camino) la construye otro agente.

**Antecedente obligado:** [`docs/specs/tramos-propios/propuesta.md`](../tramos-propios/propuesta.md)
(24-oct) ya diseña los segmentos del ENTRENADOR («tramos»): modelo, detección por
puertas, subidas detectadas, patentes. «Mis segmentos» del atleta es **el mismo
concepto con otro dueño**; esta propuesta no inventa un segundo modelo (§4).

---

## 1. Qué GPS tenemos HOY (medido en la BD, solo recuentos)

| Fuente | Dónde | Qué guarda | Cuánto |
|---|---|---|---|
| **intervals.icu** (la que entra hoy) | `intervals_activity_details.streams` (jsonb) | Series compactadas: `lat`, `lng`, `distance`, `altitude`, `heartrate`, `watts`, `cadence`, `velocity_smooth`, `grade_smooth`, `temp`, `sampled_at_s`, `bucket_s` | **75 actividades con posición**, 4 atletas, ~5.200 puntos de media; 11 MB todas las series |
| **TrainingPeaks** (.FIT del ZIP, leído en el navegador) | `trainingpeaks_detalle.detalle->>'traza'` | Solo la **polilínea simplificada** (Douglas-Peucker, ≤ 500 puntos, `lib/actividades/traza.ts`). Sin tiempo ni canales por vértice | **471 trazas**, 1 atleta, nov-2024 → oct-2026, ~1 KB cada una (486 kB en total) |
| Strava | — | Retirado el 24-oct; nada de Strava se usa (licencia, §6) | 0 |
| Garmin directo | — | No construido; alta Starter preparada y sin enviar (`docs/specs/apis-integracion/garmin/`) | 0 |

Detalle que importa:

- **Todas** las actividades de icu tienen `source = GARMIN_CONNECT` (182). **Las de
  origen Garmin SÍ traen `latlng` por la API de icu a día de hoy** (la última, 17-nov).
  El bloqueo anunciado por icu el 9-oct **no ha llegado todavía** (§6.1).
- El `latlng` se pide desde el 25-oct (`lib/intervals-icu/detalle.ts`, `TIPOS_STREAM`).
  Por eso: ago y sep → 0 de 68 salidas con posición; oct → 36 de 40; nov → 39 de 39.
  **Hay 76 salidas de carrera/bici al aire libre sin GPS guardado** que icu aún puede dar
  (una llamada por actividad).
- Sin GPS por naturaleza: rodillo/`VirtualRide` (8, coordenadas de Zwift: excluir),
  aguas abiertas (18, sin series guardadas), `Hike` (4).
- `trainingpeaks_activities` tiene 4.379 salidas de carrera/bici de 10 atletas; **solo
  471 tienen traza** (las del único atleta cuyos .FIT se subieron con el detalle).
- **No existe** la «traza resumida» con tiempo y canales acumulados que pedía
  `tramos-propios` §2.2: hoy la traza es solo la línea. Para dibujar basta; para
  **cronometrar un segmento** hace falta el tiempo en cada vértice → solo las 75 de icu
  sirven hoy (tienen `sampled_at_s` y `distance`); las 471 de TP no.
- La privacidad del grupo ya quita la posición de lo que se comparte
  (`lib/grupo-social/privacidad.ts`: `latlng`, `polyline`, `start_latlng`…).

### 1.1 De dónde vendría más GPS

| Camino | GPS | Histórico | Licencia / riesgo |
|---|---|---|---|
| **icu, series `latlng`** (ya montado) | Sí, también de origen Garmin (medido) | Lo que tenga icu (su traída de Garmin llega a 1 año atrás) | icu avisó el 9-oct de que «probablemente» bloqueará los datos de Garmin por su API (series, .FIT, histórico incluido). Sin fecha. Intervals Pro cerró el 12-oct por eso. Las marcas no Garmin (COROS, Polar, Suunto) no estarían afectadas |
| **Garmin Connect Developer Program, Activity API** | Sí: entrega el .FIT original (los `record` con `position_lat/long`) | **Ninguno**: Starter es solo push, desde que el atleta conecta | Gratis, hasta 1.000 usuarios. §5.2(o) no redistribuir por API; §5.2(t) no competir con Garmin (dueña de TrainingPeaks desde jul-2026: riesgo real de rechazo). Lo firma oficiosos. *Datos del repo verificados el 23-oct; la página de Garmin de la Activity API daba 404 el 18-nov* |
| **.FIT del ZIP de TP** (ya montado para un atleta) | Sí | Dos años | El fichero es del atleta; ningún tercero. Hay que volver a subir los ZIP para sacar la traza resumida |
| GPX que sube el atleta | Sí | Lo que suba | Ninguno; ya lo lee `lib/rutas/gpx.ts` |

---

## 2. El mapa en Nexo hoy

- **Leaflet 1.9.4 + react-leaflet 5** (las dos apps; Next 16.4, React 19.2). Dos piezas:
  `components/actividades/mapa-del-recorrido.tsx` (el «Foto + mapa» del detalle de la
  actividad, ESPEJO en la app del entrenador) y `components/rutas/mapa-bucle.tsx`
  (bucles de «Dónde entrenar»). Carga con `dynamic(..., { ssr: false })`.
- **Teselas: `tile.openstreetmap.org`** (una con `{s}.`, la otra sin él — desalineadas).
  Atribución puesta.
- **La política de teselas de OSM** (leída el 18-nov): best-effort, sin SLA; «Commercial
  services […] should be especially aware that access may be withdrawn at any point»;
  bloqueo sin aviso por uso fuerte; prohibido precargar y el modo sin conexión. Hoy
  pasa porque el tráfico es mínimo; un mapa con todas las rutas en zoom bajo multiplica
  las teselas. **Es deuda aunque no se haga la fase 2.**
- Leaflet no hace 3D ni terreno. Pesa ~42 KB gzip (+3,5 KB de CSS).

---

## 3. 3D gratis y con uso comercial: la pila recomendada

| Pieza | Elección | Por qué | Condiciones (leídas en su página, 18-nov) |
|---|---|---|---|
| Motor | **MapLibre GL JS 6.x** (BSD-3) | Terreno 3D (`terrain` en el estilo + `TerrainControl`), sombreado (`hillshade`), cielo; las líneas se «pegan» al relieve solas. Es el ejemplo oficial de 3D de MapLibre | v6 (jul-2026): **WebGL2 obligatorio** y **solo ESM**. iOS Safari tiene WebGL2 desde iOS 15 |
| Teselas base | **OpenFreeMap** (vectoriales, estilos Liberty, Positron, Bright, Dark, Fiord, 3D) | Sin clave, sin registro, sin cookies | «Commercial usage allowed: Yes»; «no limits on the number of map views or requests»; atribución obligatoria («OpenFreeMap © OpenMapTiles Data from OpenStreetMap», MapLibre la pone sola). **Sin SLA**; vive de donaciones |
| Relieve (DEM) | **Mapterhorn** `https://tiles.mapterhorn.com/tilejson.json` (WebP 512 px, codificación Terrarium) | Lo usa el ejemplo oficial; **España a 2 m** (MDT02/MDT05 del CNIG, `scne.es`) y base mundial Copernicus GLO-30 | Código BSD-3. Fuentes: España **CC BY 4.0 scne.es**, Copernicus «full, free and open»; **ninguna fuente no comercial** (`attribution.json`). **No publica límites de uso ni SLA** → plan B: sus PMTiles descargables (planeta z0-12 + regiones z13+) servidos por nosotros |
| DEM alternativo | AWS Terrain Tiles (Mapzen/Tilezen, `elevation-tiles-prod-eu`) | Terrarium también; réplica en Frankfurt | Atribución por fuente (EU-DEM: «Produced using Copernicus data…»); la página no da licencia propia. Peor resolución que Mapterhorn en España |
| Base autoalojada (plan B de OpenFreeMap) | Protomaps PMTiles, extracto de España con `pmtiles extract` | Un fichero, peticiones por rango | ODbL Produced Work, atribución OSM. Planeta ~120 GB (z0-15); el extracto de España, unos GB: necesita almacenamiento con peticiones por rango |

**Peso.** `maplibre-gl@6.19.0` `dist/maplibre-gl.mjs`: **1,1 MB sin comprimir, ~298 KB
gzip** (medido), + 10 KB de CSS. Siete veces Leaflet. Se carga solo en la pantalla que lo
usa (`import()` dentro de un componente `ssr: false`), nunca en el bundle común.

**Móvil.** No hay cifras oficiales de MapLibre para terreno en iPhone; WebKit tiene
casos de páginas WebGL con muchas texturas que iOS mata por memoria. Reglas de diseño:
`maxPitch` ~60°, exageración 1-1,5, `pixelRatio` tope 2, terreno **apagado por defecto**
y un botón «3D» que lo enciende (el sombreado 2D da el 80 % del efecto y cuesta poco);
si no hay WebGL2, el mismo mapa en 2D. **Verificar en un iPhone y un Android de gama
media reales** antes de cerrar (memoria «iterar la UI hasta que esté bien»).

---

## 4. «Mis segmentos»: el modelo mínimo

**Es el «tramo» de `tramos-propios`**, no otra cosa: un trozo fijo de terreno
(polilínea + caja + largo + desnivel + tolerancia + sentido) y sus **pasos** (cada vez
que alguien lo recorre, con tiempo, W, FC…). La detección ya está diseñada allí (§4):
prefiltro por caja → cruce de la puerta de inicio con el rumbo a < 60° → primera puerta
de fin → corredor (vértices a ≤ tolerancia, 5 % de holgura) + cobertura cada 25 m +
largo entre 0,9 y 1,15 → medidas por diferencia de acumulados interpolados en las
puertas. Puro, en TS, < 1 ms por par; sin PostGIS en la primera vuelta.

Lo único nuevo para el atleta: **el dueño**. Propuesta: la misma tabla `tramos` con
`coach_id` **o** `athlete_id` (exactamente uno) y RLS por dueño; los pasos en
`tramo_pasos` como allí. Un segmento del atleta solo se mide sobre SUS actividades;
uno del entrenador, sobre las de sus atletas. Nada de clasificaciones públicas.

**Nombre** (UN concepto, UN sitio): «segmento» ya es en el código el trozo de una
SESIÓN planificada (`session_segments`), y «tramo» ya es en Nexo la calle apta para
series (`buscador-tramos`, `tramos_zonas`). La pregunta 1 de `tramos-propios` sigue sin
contestar; esta fase la necesita contestada (decisión D3).

**Qué se puede calcular con lo que hay:**

| | icu (75, y creciendo) | TP (471) |
|---|---|---|
| Dibujar en el mapa / mapa de calor | Sí | Sí |
| Crear un segmento desde una actividad | Sí | Sí (la geometría) |
| Detectar pasos y cronometrarlos | **Sí** (tiempo y distancia por punto) | **No** (sin tiempo por vértice) → reimportar el .FIT |
| W, FC, cadencia del paso | Sí | No |
| Subidas detectadas del perfil | Sí (`altitude`) | Solo las del detalle ya guardado (`altitud`) |

**Prior art y licencias.** Nada de Strava: ni sus segmentos, ni nombres, ni geometrías,
ni trazas que vinieran de Strava (su API Policy prohíbe almacenar y agregar; memoria
`project_strava_riesgo_licencia_api`). Nada importado de Garmin Connect «Segments»
tampoco: lo nuestro se crea desde las trazas del propio atleta. Patentes: medir el
pasado está fuera del casamiento perfil-a-perfil patentado (`tramos-propios` §8.1);
**prohibido** sugerir «este segmento te sirve para el entreno de hoy» sin revisión legal.

---

## 5. Mapa de calor de todas sus rutas (en el cliente)

Cuentas con lo medido: una traza simplificada ≈ 1 KB de polilínea ≈ 200-300 vértices.
Un atleta activo hace ~200-250 salidas al año de carrera y bici (4.379 / 10 atletas / 2 años).

| Caso | Vértices | Transferencia | MapLibre (WebGL) | Leaflet canvas |
|---|---|---|---|---|
| 1 año | ~60 k | ~250 KB | Fluido | Aceptable |
| 2 años | ~150 k | ~500 KB | Fluido | Arrastre pesado en móvil |
| 5 años / atleta muy activo | ~400 k | ~1,3 MB | Bien | No |
| > 1 M | — | — | Simplificar a 15-20 m para la vista general, o teselas ráster precalculadas | — |

- **«Calor» sin capa de calor**: una sola capa `line` con todas las trazas, opacidad
  0,15-0,25 y color por disciplina; donde se repite, se satura. La capa `heatmap` de
  MapLibre es de PUNTOS y no sirve para líneas.
- Un **solo GeoJSON** (`MultiLineString` por disciplina) decodificado en el cliente;
  tocar una línea → la actividad (`queryRenderedFeatures`).
- Las series de icu se simplifican **al guardar** con el mismo `trazaDeLaSerie`
  (500 puntos), nunca se mandan las 5.000 al mapa.
- **Privacidad**: el mapa de calor dibuja dónde vive el atleta. Solo lo ve él (y su
  entrenador, que ya ve cada actividad). Nunca en el grupo. Si algún día se comparte:
  recortar 200 m al principio y al final.

---

## 6. Riesgos

1. **icu puede cortar los datos de Garmin** (anunciado 9-oct, sin fecha). Hoy llegan
   (medido). Si corta, se pierde lo NUEVO de quien use Garmin; lo ya guardado se queda.
   Por eso F0 rellena ya las 76 salidas sin GPS y guarda la traza de cada actividad
   al llegar. Salida a largo plazo: Garmin directo (riesgo §5.2(t)) o .FIT del atleta.
2. **OpenFreeMap y Mapterhorn no tienen SLA** y viven de donaciones/voluntarios. Mitigación:
   el estilo y la URL del DEM en UNA constante; plan B en PMTiles propios. Ninguno de
   los dos pide clave → cambiar es una línea.
3. **`tile.openstreetmap.org` en producción** (las dos piezas Leaflet): la política
   avisa a los servicios comerciales de que el acceso puede retirarse. Existe ya.
4. **Peso y memoria en móvil**: ~300 KB gzip y WebGL2; iOS mata pestañas con muchas
   texturas. 3D apagado por defecto y probado en dispositivo real.
5. **Atribuciones**: OpenFreeMap/OpenMapTiles/OSM (ODbL) visible y no tapada; el DEM
   «CC BY 4.0 scne.es» y Copernicus en la atribución del mapa con terreno.
6. **Dato de localización (RGPD)**: la política de privacidad debe nombrar las trazas;
   la purga de datos del atleta (`project_rgpd_derechos_nov`) debe borrar trazas y pasos.
7. **Garmin §5.2(o)**: mostrar al atleta B un paso del atleta A hecho con datos de
   Garmin puede ser «redistribuir»; por eso nada de clasificaciones en esta fase.
8. **GPS de muñeca**: saltos bajo árboles y entre edificios. Tolerancia por segmento y
   marca `gps_dudoso` (ya diseñado), nunca descartar en silencio.

---

## 7. Fases

| Fase | Qué | Necesita | Coste de terceros |
|---|---|---|---|
| **F0 · Datos** (sin pantalla) | (a) Al guardar el detalle de icu, guardar la **traza resumida** de `tramos-propios` §2.2 (polilínea + `t_s` + `d_m` + `alt_m` + acumulados + caja), UNA por actividad, y retirar cualquier segunda polilínea. (b) Rellenar las 76 salidas de ago-sep sin GPS pidiendo sus series a icu, por tandas. (c) Caja (`min/max lat/lng`) indexada por actividad | Nada nuevo | 0 € (API de icu del atleta) |
| **F1 · Mapa de mis entrenos** | `/rutas` → pestaña «Mapa»: MapLibre + OpenFreeMap; todas sus trazas (icu + TP) por disciplina; filtro por año y disciplina; tocar → actividad; botón «3D» con Mapterhorn + sombreado; sus rutas guardadas de la fase 1 encima | F0 (a, c) | 0 € |
| **F1b · Unificar el motor** (si D1 = A) | Pasar `mapa-del-recorrido` y `mapa-bucle` a MapLibre y OpenFreeMap en el mismo paso; quitar Leaflet de `package.json` con `git grep` como prueba | F1 | 0 € |
| **F2 · Mis segmentos** | Crear desde una actividad (inicio y fin sobre el PERFIL, no sobre el mapa); detección al llegar cada actividad + lote sobre su histórico; lista «Mis segmentos» con mejor, último y pasos; bloque en el detalle de la actividad | F0, D3, y `tramos`/`tramo_pasos` de `tramos-propios` | 0 € |
| **F3 · Extras** | Subidas detectadas del perfil (sin categoría, salvo que se decida); «sobrevolar» una ruta en 3D (cámara a lo largo de la línea); Garmin directo como fuente cuando el alta esté aprobada | F2 y alta Garmin | 0 € |

El histórico de TP sirve para el mapa desde F1; para segmentos hay que **reimportar los
.FIT** (pregunta 7 de `tramos-propios`) — fuera de esta propuesta.

---

## 8. Decisiones del dueño (la recomendada, primero)

**D1 · ¿Un motor de mapa o dos?**
- **A) MapLibre para TODO: el mapa nuevo y, en el mismo paso, los dos mapas de Leaflet
  (detalle de la actividad y bucles).** *(recomendada: un solo motor, se acaba la
  dependencia de las teselas de OSM; a cambio, el detalle de la actividad carga ~250 KB
  más, solo cuando hay mapa)*
- B) MapLibre solo en `/rutas`; Leaflet se queda en el resto (dos motores conviviendo).
- C) Sin 3D: Leaflet con relieve sombreado en 2D.

**D2 · ¿De dónde salen las teselas base?**
- **A) OpenFreeMap** (gratis, comercial permitido, sin clave ni límites; sin SLA). *(recomendada)*
- B) Servirlas nosotros (extracto PMTiles de España): más control, almacenamiento con
  rangos y mantenimiento.
- C) Seguir con `tile.openstreetmap.org` (riesgo de corte para uso comercial).

**D3 · ¿Qué es un segmento del atleta y cómo se llama?**
- **A) El mismo «tramo» del entrenador con otro dueño (una tabla, dueño = entrenador o
  atleta); cada uno ve solo los suyos; nombre en pantalla según la pregunta 1 de
  `tramos-propios`.** *(recomendada: UN concepto, UN sitio)*
- B) Una tabla aparte solo para el atleta.
- C) Solo los tramos del entrenador; el atleta ve sus pasos, no crea.

**D4 · ¿Rellenamos YA el GPS que falta mientras icu aún lo da?**
- **A) Sí: las 76 salidas de ago-sep y, desde hoy, la traza resumida de cada actividad
  al llegar.** *(recomendada: gratis, y la ventana se puede cerrar sin aviso)*
- B) Solo desde ahora.
- C) Esperar a Garmin directo.

---

## Fuentes (leídas el 18-nov-2026)

- Política de teselas de OSM: <https://operations.osmfoundation.org/policies/tiles/>
- OpenFreeMap: <https://openfreemap.org/>
- Mapterhorn: <https://mapterhorn.com/>, acceso <https://mapterhorn.com/data-access/>, fuentes <https://download.mapterhorn.com/attribution.json>
- MapLibre, ejemplo 3D: <https://maplibre.org/maplibre-gl-js/docs/examples/3d-terrain/>; v6 (WebGL2, ESM): <https://newreleases.io/project/github/maplibre/maplibre-gl-js/release/v6.0.0>
- AWS Terrain Tiles: <https://registry.opendata.aws/terrain-tiles/>, atribución <https://github.com/tilezen/joerd/blob/master/docs/attribution.md>
- Protomaps: <https://docs.protomaps.com/basemaps/downloads>
- Garmin e icu: <https://the5krunner.com/2026/10/14/garmin-api-intervals-third-party-apps/>; Activity API: <https://developer.garmin.com/gc-developer-program/activity-api/> (404 el 18-nov)
- Peso de MapLibre: `cdn.jsdelivr.net/npm/maplibre-gl@6.19.0/dist/maplibre-gl.mjs`, medido con gzip -9
