# El mapa del recorrido (hoja «El recorrido»)

> 29-nov-2026. Decisiones del dueño: base clara de OpenFreeMap; encima la salida y la meta
> con su nombre, los avituallamientos con los colores del perfil, un hito cada 5 km y los
> sitios cercanos de `carreras_entorno` (supermercado, farmacia, urgencias). En la guía, en el
> A4 personal y en Nexo. Sin track (la mayoría de las de asfalto): un mapa pequeño con la
> salida y la meta y nada más. **La línea no se inventa nunca.**

## 1. Qué se guarda y dónde

| Qué | Dónde | Lo escribe |
|---|---|---|
| El **trazado** simplificado de cada tramo (Douglas-Peucker, ≤ 350 puntos, polilínea codificada con precisión 1e-5) | `carreras_catalogo.extra.altimetria.<bici\|carrera>.trazado`, junto al perfil | `scripts/catalogo/perfiles-de-desnivel.ts --apply` |
| La **base del mapa** de cada tramo con trazado o, sin ninguno, la de la salida y la meta (`salida_meta`): agua, verde, vías por clase, ríos, tren y nombres de sitios, YA PROYECTADOS a un lienzo de 1000 de ancho | columna nueva `carreras_catalogo.mapa_base` (jsonb) — migración `38-mapa-base.sql` | el mismo script, `--apply` |

- **El trazado, en `extra`; la base, en su columna.** `extra` viaja entero en la lista del
  catálogo (`COLUMNAS_CATALOGO`, ~140 filas) y una base de ciudad pesa decenas de KB: en su
  columna solo la lee quien pinta una hoja (`leerMapaBase`, una fila). El trazado codificado
  pesa ~1-2 KB.
- **Fuera de la IA, por lo mismo que el perfil**: ni `recorrido` ni `cifras.rasgos` llevan
  el trazado ni la base; nada de `mapa/` entra en una entrada de IA, en el chat ni en la
  comprobación de cifras de las enmiendas. La línea vive en `extra.altimetria`, que solo leen
  la guía y el terreno (cifras, no puntos).
- **Por carrera y edición**: la fila del catálogo ya es `clave + edicion`. Cambiar de edición
  es otra pasada.

## 2. De dónde sale la base (OpenFreeMap, sin pedir nada al ver)

`lib/mapa/proveedores.ts` (un proveedor, un sitio): el estilo `ESTILOS_DEL_MAPA.claro`
(Positron). El script lee el estilo, su TileJSON y de ahí la URL de las teselas vectoriales
y los colores de Positron (fondo, agua, verde, vías). Pide las teselas de un zoom (el que da
~600 px de ancho al encuadre, de 6 a 14, como mucho 16 teselas por mapa), las decodifica
(`lib/preparacion-carrera/mapa/mvt.ts`, sin dependencias), recorta al encuadre, simplifica y
guarda trazos SVG en coordenadas enteras relativas.

**Sus condiciones** (openfreemap.org y /tos, leídas el 29-11-2026): uso comercial sí; las
descargas automáticas solo como «offline download» iniciada por una persona, **≤ 3.000
teselas y ≤ 50 MB por descarga, ≤ 4 peticiones en paralelo y un User-Agent propio**. El
script pide **de una en una**, con un User-Agent propio (`MAPA_USER_AGENT` o uno genérico),
caché en disco (`<salida>/cache-teselas/`: repetir no pide nada) y tope por pasada
(`--tope-teselas`, 3.000 por defecto y nunca más). Una pasada = una descarga que lanza el
dueño. Las apps **no piden teselas nunca**: pintan lo guardado.

## 3. Cómo se pinta

`components/preparacion-carrera/mapa-de-la-carrera.tsx`: un SVG en línea, sin JS ni
dependencias (sirve en `renderToStaticMarkup`, en el navegador y al imprimir: vectorial en
A4). Lo que pinta lo calcula `lib/preparacion-carrera/mapa/plano.ts` (`planoParaPintar`):
la base guardada + encima, con la misma proyección (Mercator):

- la **línea** (tinta con halo blanco); con vueltas, una vuelta y lo dice;
- **salida y meta** con su nombre (`logistica.salida/meta`; en triatlón T1/T2 en la bici,
  T2 y meta a pie); juntas (< 150 m), una sola etiqueta;
- los **avituallamientos** en su km, con los colores del perfil
  (`colores-de-avituallamiento.ts`, el mismo sitio para el perfil, la leyenda y el mapa);
- un **hito cada 5 km** (fuera de la línea, en su perpendicular);
- **supermercados, farmacias y urgencias** con el número de su lista («Compra y salud»),
  solo en mapas de menos de 15 km de lado (en la bici se amontonarían en T1).

Sin trazado: la base `salida_meta` con la salida, la meta y los sitios cercanos. Sin base
(la carrera no ha pasado por el script): la hoja sigue como hasta hoy (tarjetas de salida y
meta). El PNG de MapLibre del recorrido que pintaba `scripts/guia-carrera/mapa.ts` **se
retira** (era otro mapa del mismo concepto); el de «Alrededores» se queda.

**Crédito, impreso y visible bajo el mapa** (VALIDACION-SALUD-CONSUMO §6.4 y §9):
«Mapa: OpenFreeMap © OpenMapTiles · Datos © OpenStreetMap contributors, ODbL ·
openstreetmap.org/copyright». Con trazado de OSM, además «Trazado © OpenStreetMap».

## 4. Dónde va

| Hoja | Cómo |
|---|---|
| La guía (`guia-carrera.tsx`, «El recorrido») | el mapa de cada tramo entre su título y su perfil; con mapa y dos perfiles (triatlón), una hoja por tramo con el mismo número (como el material). Sin línea, el mapa pequeño de la salida y la meta en lugar de las tarjetas. Lo lee `guia-de-la-version.ts` (`leerLoDelMapa`) |
| El A4 personal (`informe-carrera.tsx`) | bloque de «El recorrido» (`datos.mapas`); el personal solo trae esa sección con GPX: con mapas y sin ella, va un capítulo «El recorrido» tras «La carrera». Oculta, no sale. Los pasa `/competiciones/[id]/imprimir` (`leerMapasDelInforme`) |
| Nexo (`informe-impreso.tsx`, original en entrenos-atleta; copia idéntica aquí) | sección «El recorrido» con los mapas (`mapas`), tras «La carrera»; oculta, no sale. Los pasan `app/informe-carrera/[id]` y `app/preparar/informe/[ficha]` de Nexo y la pestaña «Nexo» de la revisión (`leerMapasDeLaFila`) |

La vista previa del A4 de la revisión ya pasa `mapas` (`revision.tsx`, `datos.mapas`), como `/imprimir`.
Bajo el mapa de la carrera a pie va el perfil con sus tramos de ritmo (`plano.perfil_por_tramos`,
RITMO-POR-DESNIVEL.md) y en «Logística», `LogisticaDelInforme` (§8), en los tres sitios.

## 5. Ficheros

| Fichero | Qué |
|---|---|
| `lib/preparacion-carrera/mapa/trazado.ts` (+ test) | Douglas-Peucker, polilínea codificada, el punto de un km |
| `lib/preparacion-carrera/mapa/base.ts` (+ test) | el modelo guardado, su lector, la proyección, el encuadre y las teselas |
| `lib/preparacion-carrera/mapa/mvt.ts` (+ test) | decodificar una tesela vectorial (protobuf), sin dependencias |
| `lib/preparacion-carrera/mapa/dibujar-base.ts` (+ test) | de las teselas a la base (recortar, simplificar, nombres sin choques) |
| `lib/preparacion-carrera/mapa/plano.ts` (+ test) | lo que pinta el componente; los mapas de una carrera (`planosDeLaCarrera`, `mapasDelInforme`) |
| `lib/preparacion-carrera/mapa/mapa-base-queries.ts` | leer `extra` + `mapa_base` de una fila (tolera la columna sin crear) y armar los de un informe |
| `lib/preparacion-carrera/colores-de-avituallamiento.ts` | los tres colores de los puestos (el perfil, la regla, la leyenda y el mapa) |
| `components/preparacion-carrera/mapa-de-la-carrera.tsx` (+ test) | el SVG |
| `scripts/catalogo/teselas.ts` | el cliente de OpenFreeMap del script (caché, tope, User-Agent, de una en una) |
| `supabase/migrations/20261129140000_carreras_mapa_base.sql` = `docs/entregables/aplicar-en-supabase/38-mapa-base.sql` (+ `lib/preparacion-carrera/migracion-mapa-base.test.ts`) | la columna |
| entrenos-atleta: `lib/preparacion-carrera/mapa/{trazado,base,plano,mapa-base-queries}.ts`, `colores-de-avituallamiento.ts`, `components/preparacion-carrera/mapa-de-la-carrera.tsx` | ESPEJOS idénticos (el original, aquí; `npm run espejo:check`) |

## 6. Pasos del dueño

1. Pegar `38-mapa-base.sql`.
2. `npx tsx --env-file=.env.local --tsconfig scripts/eval/tsconfig.json scripts/catalogo/perfiles-de-desnivel.ts --datos=<carpeta> [--claves=…] [--edicion=…]`
   en seco: deja `perfiles.json`, `mapas.json` e `informe.txt` (cuántas teselas y cuánto pesa cada mapa).
   Para verlo sin escribir: `scripts/guia-carrera/generar.ts --informe=<id> --altimetria=<perfiles.json> --mapa=<mapas.json>`.
3. Revisado, lo mismo con `--apply`. Sin trazado ni `logistica.salida/meta`, la carrera no tiene mapa (no se inventa).

## 7. El trazado reconstruido (29-nov, decisión del dueño)

Para las de asfalto SIN track oficial, la línea se REHACE sobre las calles de OSM con la descripción
oficial del recorrido: la tabla «km → calle» de la organización (tiempos de paso, reglamento o la
página del recorrido). Nada de servidores de rutas ajenos: OSRM/Valhalla de demostración tienen
condiciones de uso (no para cargas); el camino se calcula aquí, sobre las vías que da Overpass (la
misma vía que ya usa el catálogo: `overpass-por-lotes.ts`, 1/s y User-Agent).

- `lib/preparacion-carrera/perfil/reconstruir-trazado.ts` (+ test): la consulta de las calles (una por
  carrera y tramo, caché en `<salida>/cache-osm/`), el grafo, el casado del nombre (castellano o
  valenciano/catalán, `name:es`, y los alias `osm` del fichero: TRADUCCIONES de la misma calle), y el
  encaje (Viterbi sobre los nodos de cada calle: de un km al siguiente, lo que dice la tabla; el
  camino, Dijkstra, prefiere las calles de la tabla, luego las demás, y los paseos al doble).
- **No se publica** si un km no casa con ninguna calle, si la línea no mide la oficial ±2 %
  (`TOLERANCIA_DE_LA_RECONSTRUCCION`) o si no empieza y acaba a menos de `CASA_CON_LA_LINEA_M` (500 m,
  la vara del mapa) de la salida y la meta de la logística. Sin logística situada, tampoco.
- Se marca: `procedencia.track_fuente = "osm_reconstruido"`, `track_url` = la descripción oficial,
  `nota` con su cita y lo que mide. El mapa dice «trazado reconstruido sobre las calles de
  OpenStreetMap con la tabla oficial del recorrido (km a km)» y el crédito añade «Trazado ©
  OpenStreetMap»; la guía lo acredita como OSM (`esLineaDeOsm`), nunca como «track oficial».
- El perfil sale del DEM sobre esa línea, como cualquier línea sin altitud.
- Orden en el script: track del organizador → reconstruido → relación de OSM. NUNCA Strava, Wikiloc,
  Garmin ni el visor de Google My Maps del organizador (sus condiciones no dejan sacar la geometría).
- Datos: `docs/specs/preparar-carrera/datos/recorridos/<clave>-<edicion>.json`, la forma de la
  investigación (`disciplinas.carrera.reconstruccion: { fuente_url, cita, distancia_km, radio_m,
  puntos: [{ km, calle, osm?, en? }] }`). Para otra carrera de asfalto: su tabla km a km y, solo si
  hace falta, el nombre de la calle en OSM.

**Valencia 2026** (pasada en seco del 29-nov): tabla «Tiempos de paso 06.12.26» (km 0 a 42 y meta) →
41,71 km (−1,2 %), salida a 82 m y meta a 119 m de las de la logística; peores tramos km 24→25 (−272 m)
y 27→28 (−237 m), en el casco antiguo. Perfil del DEM: 2–30 m, D+ 87 m calculado (ruido del DEM en
puentes; la organización dice 1,8–18 m y «llano»).

Para escribirlo (el dueño): la pasada con la carpeta de la investigación que traiga este fichero y las
cifras oficiales (si no, el perfil sale como «calculado» sin la cita de 1,8–18 m):
`npx tsx --env-file=.env.local --tsconfig scripts/eval/tsconfig.json scripts/catalogo/perfiles-de-desnivel.ts --datos=<carpeta> --claves=maraton-valencia --edicion=2026`,
revisar `informe.txt` y, después, lo mismo con `--apply`.

## 8. Etiquetas enteras y los sitios de la logística (29-nov)

- **Las etiquetas no se cortan nunca**: el nombre entero de la salida y la meta, en líneas de
  `LETRAS_POR_LINEA` (26) por palabras; la caja, la de menos choques (otras etiquetas, sitios, nombres,
  y un poco la línea) y siempre dentro del lienzo. Las cajas se pintan encima de todos los puntos.
- **Avituallamientos en la línea**, en su km y con los colores del perfil (ya estaba; ahora los hitos
  esquivan los puestos).
- **Consigna, cajones y puntos de encuentro** (`logistica.consigna`, `.cajones`, `.encuentro.puntos`):
  solo los SITUADOS (`lat/lon`, que pone `--coordenadas` del importador con su `referencia` o su
  `lugar`, como la salida y la meta; nunca el fichero). Van en el mapa de la salida y la meta (con el
  trozo de línea que caiga), que sale tras el del recorrido cuando hay alguno; etiqueta corta en el
  mapa y el lugar entero en la leyenda. Lo que no está, no se dibuja (los cajones de Valencia no tienen
  sitio publicado más que en un PDF: no salen).
- La base de ese mapa la dibuja el script cuando hay sitios situados (encuadra salida, meta, sitios y
  los del entorno a menos de 2,5 km).

## 9. La logística ampliada (29-nov)

`lib/preparacion-carrera/logistica.ts` añade, todo opcional y validado (lo mal formado se descarta y se
dice): `consigna.abre/hasta/referencia`, `cajones.abre/lugar/referencia/oleadas[]` (n, hora, marca
desde/hasta), `encuentro { puntos[], url }` y tres listas de HECHOS con su URL https (`tema`, `texto` ≤
200 con nuestras palabras): `llegada` (transporte, cortes, aparcamiento, hora), `antes_de_salir`
(consigna, cajones, oleadas) y `tras_la_meta` (medalla, avituallamiento, bolsa, salida, duchas). El
chat de Nexo los sirve (`logisticaDeLaCarrera`); los pinta `components/preparacion-carrera/
logistica-del-informe.tsx` en el A4, en Nexo y en la revisión. El importador del catálogo conserva las
coordenadas de los sitios al reimportar y, ahora, también `extra.altimetria` (antes `--apply` la
habría borrado al escribir `extra` del fichero).

Valencia 2026: `docs/specs/preparar-carrera/datos/valencia-2026.json` (guía del corredor y reglamento
2026). No publicado (no sale): dónde están los cajones, su hora de cierre, la salida del recinto y
dónde se recoge la bolsa de la consigna.

