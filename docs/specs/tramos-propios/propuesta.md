# Tramos propios — propuesta de diseño

> 24-oct-2026. Petición del dueño tras retirar Strava (sus segmentos no se pueden
> usar fuera de Strava): el entrenador marca en el mapa sus subidas y rectas de
> test, y la app detecta sola cada vez que un atleta pasa por ahí, con su tiempo,
> potencia y evolución, **solo entre sus atletas**; y además subidas detectadas
> solas del perfil de altitud.
>
> Estado: DISEÑO. Nada construido, nada en la BD. Las decisiones abiertas van en
> la encuesta del final (§9).
>
> **18-nov-2026 — el modelo y el nombre de aquí están SUSTITUIDOS.** El «tramo»
> del entrenador y el segmento del atleta son UN modelo, y se llama **segmento**
> (tablas `segmentos` y `segmento_pasos`, `lib/segmentos/`; decisión D1 del
> dueño): ver [`../mis-rutas/MIS-SEGMENTOS.md`](../mis-rutas/MIS-SEGMENTOS.md),
> que sustituye el §3 (modelo) y el §1.4 (nombres) de este documento y deja en
> pie su §4 (algoritmo, con los cambios de su §9) y su §8 (riesgos). El paso 1
> (el atleta crea y mide los suyos en Nexo) está construido; lo del entrenador
> (§6 de aquí) va sobre esas mismas tablas. No se crea `tramos` ni `lib/tramos/`.

---

## 1. Censo: lo que ya existe y cómo se llama de verdad

Medido el 24-oct en los dos repos y en la BD (`nlxoxzvtykvjuzbwkubs`, solo lectura).

### 1.1 En `entrenos-atleta` (la app del atleta)

| Pieza | Qué es DE VERDAD | ¿Sirve aquí? |
|---|---|---|
| `app/(app)/tramos/` — «Tu ruta de hoy» | Del entreno de HOY al terreno: bucles (BRouter) y **tramos de calle de OSM** donde hacer las series. `acciones-tramos.ts`, `buscador-tramos.tsx` | **No es esto.** Es *recomendar* terreno para un entreno planificado. **Choca de nombre**: allí «tramo» = trozo de calle de OSM apto para series (§1.4) |
| `lib/rutas/exigencia.ts` | Entreno estructurado → lo que el terreno tiene que dar (largo, ventana de pendiente) | No. Es el lado «planificar», el cercano a las patentes (§8) |
| `lib/rutas/bucles.ts`, `distancia-sesion.ts`, `viento.ts` | Generar y ordenar bucles; orientar al viento | No |
| `lib/rutas/osm/` (`grafo`, `vias`, `consulta`, `buscar`, `zonas`) | Índice propio sobre OSM: ways cosidos en tramos de calle. **No puede ir en vivo** (Overpass da 504, memoria `project_rutas_adaptadas_al_entreno`) | No para detectar. Quizá para «encajar a la calle» un tramo dibujado (fase tardía, y precalculado) |
| `lib/rutas/osm/metricas.ts` | `largoDeTramo`, `sinuosidad`, `desnivelAcumuladoM`, `desnivelPorKm`, `pendienteNetaPct`, `muestrear` | **Sí**: medir el tramo (largo, desnivel ACUMULADO — no neto, lección medida —) |
| `lib/rutas/osm/elevacion.ts` | Perfil del CNIG sobre el MDT05 (celda de 5 m, terreno, no superficie) | **Sí, una vez por tramo**: el perfil «oficial» del tramo, no el de cada paso |
| `lib/geo.ts` | `Punto`, `distanciaHaversineM`. Su cabecera ya dice: «geometría de verdad … eso es PostGIS» | **Sí** (el tipo `Punto` y la distancia) |
| `lib/strava/polyline.ts` | Decodificador de polilínea codificada (formato de Google), sin dependencias | **Sí, el formato**; el fichero vive bajo `strava/` y debe salir de ahí (§1.4) |
| `components/rutas/mapa-bucle.tsx`, `components/strava/activity-map.tsx` | Leaflet + react-leaflet, teselas OSM (claro) / CARTO (oscuro) | **Sí, el patrón de mapa**. Ojo con las teselas (§8.4) |
| `lib/meteo/` (WBGT, viento) | Clima por actividad | Fase tardía: condiciones del paso (viento de cara en una recta de test) |
| `lib/instalaciones/` | Piscinas, pistas y gimnasios cerca (OSM + censo municipal) | No |

### 1.2 En `entrenos-online` (la app del entrenador)

| Pieza | Qué es | ¿Sirve? |
|---|---|---|
| `lib/actividades/` | LA actividad (icu + TP), `leer.ts` (la ÚNICA lectura), `fusion.ts` (misma sesión de dos fuentes), `streams.ts` (cubos de 1 s). ESPEJO de la app del atleta | **Sí, es la base**. Los pasos se detectan sobre la actividad que devuelve `leerActividades`, nunca sobre una fila de una fuente (si no, un paso sale dos veces: icu y TP de la misma salida) |
| `lib/actividades/streams.ts` → `SERIES_STREAMS` | `heartrate, watts, velocity_smooth, altitude, cadence, grade_smooth`. **NO hay `latlng`** | Le falta la posición (§2) |
| `lib/intervals/detalle.ts` | Pide `/activity/{id}/streams?types=…` con esos tipos | Basta con añadir `latlng` a la petición (la API de icu lo da como stream) |
| `lib/importacion-tp/fichero-de-entreno.ts` | Lee cada .FIT del ZIP de TP **en el navegador** con `fit-file-parser` (MIT). Guarda solo MMP, NP y ritmo; «la serie entera no sale del navegador: 12 meses de ficheros son cientos de MB» | **Sí, es el punto de entrada del histórico**: aquí se puede sacar la traza resumida (§2) |
| `components/sessions/segment-kind-meta.ts`, `session_segments` | «Segmento» = trozo de una SESIÓN planificada (calentamiento, serie…) | No. Otro concepto con nombre parecido: no reutilizar «segmento» |
| Mapas en el repo | Ninguno: «mapa» en `entrenos-online` es el mapa de TEMPORADA (`components/periodization/mapa-temporada/`) y el del catálogo. **No hay Leaflet** en `package.json` | Habrá que traerlo (el mismo de la app del atleta, no otro) |
| Rama `feat/detalle-desde-fit` (worktree `wt-online-detalle`) | El detalle de actividad desde el .FIT (polilínea, perfil, parciales). **A 24-oct no tiene commits** (solo `package-lock.json` tocado) | **Es la pieza de la que depende todo**: este diseño le pide un contrato (§2.2) |

### 1.3 En la BD

- `intervals_activities`: **0 filas**; `intervals_activity_details`: 0. Hoy no llega nada de icu.
- `trainingpeaks_activities`: **6.074** (jul-2024 → oct-2026, 10 atletas): Run 1.948, Ride 1.942, MTB 9. **Ninguna con serie ni con posición** (la columna `datos` no las lleva).
- No hay PostGIS (extensiones: `pgcrypto`, `uuid-ossp`, `vector`…).
- Dueño: `athletes.coach_id → profiles.id`; peso en `athletes.body_weight_kg` (y el historial de fisiología para el peso del día).

**Conclusión del censo: hoy no hay ni una coordenada GPS guardada en ninguna parte.** Strava era la única fuente con polilínea (`docs/specs/actividades-multifuente/diseno.md`, fila «polilínea (mapa)»). La fase 0 (§7) no es opcional.

### 1.4 UN concepto, UN sitio: los nombres

Hay **tres** cosas que se llaman parecido:

1. **Trozo de calle apto para series** (app del atleta, `/tramos`, `lib/rutas/osm/`): se *recomienda* para un entreno futuro.
2. **Trozo de una sesión planificada** (`session_segments`, «segmento»): calentamiento, serie, vuelta a la calma.
3. **Lo nuevo**: un trozo de terreno fijo, del entrenador, que se *mide* cada vez que alguien pasa.

Propuesta: lo nuevo se llama **«tramo»** en pantalla (es SU palabra, la que usó el dueño) y en código `lib/tramos/`; y el (1) pasa a llamarse por lo que es — «calles para series» / `lib/rutas/osm/` sin «tramo» en la pantalla — porque si no el atleta verá «Tramos» con dos sentidos. Es decisión del entrenador (pregunta 1). Lo que no se hace: crear `lib/segmentos/` ni reutilizar «segmento».

Y dos piezas que hoy viven mal y que este trabajo debería mover, retirando lo viejo en el mismo paso (`git grep` como prueba):
- `lib/strava/polyline.ts` → `lib/geo/polilinea.ts` (codificar Y decodificar), ESPEJO en las dos apps. Strava ya no es fuente.
- `lib/geo.ts` (atleta) + medidas de `lib/rutas/osm/metricas.ts` que usen los dos → `lib/geo/`, ESPEJO.

---

## 2. Fuente de datos: la traza resumida

### 2.1 Por qué no la serie entera

Una salida de 2 h a 1 Hz son 7.200 puntos × 7 canales. Con 3.900 salidas de bici y carrera ya importadas (y creciendo) guardar la serie entera de cada una son cientos de MB, que es justo lo que `fichero-de-entreno.ts` decidió no subir. Y para detectar un tramo no hace falta.

### 2.2 El contrato que este diseño pide a `feat/detalle-desde-fit`

Una **traza resumida** por actividad con GPS, la MISMA forma venga de donde venga (icu, .FIT de TP, mañana Garmin):

```ts
// lib/actividades/traza.ts (o donde lo deje feat/detalle-desde-fit; UNA vez)
interface TrazaResumida {
  version: 1;
  polilinea: string;        // lat/lon codificados (formato polilínea, precisión 1e-5 ≈ 1 m)
  t_s: number[];            // segundos desde el inicio en cada vértice (reloj de pared, con pausas)
  d_m: number[];            // distancia acumulada en cada vértice
  alt_m?: number[];         // altitud en cada vértice (la del reloj: barométrica si la hay)
  // Canales ACUMULADOS en cada vértice — permiten la media de CUALQUIER trozo sin la serie:
  trabajo_j?: number[];     // Σ vatios·s        → potencia media = Δtrabajo / Δt
  np4?: number[];           // Σ (media móvil 30 s)^4 · s → NP = (Δnp4 / Δt)^(1/4)
  latidos?: number[];       // Σ FC·s / 60       → FC media
  ciclos?: number[];        // Σ cadencia·s / 60 → cadencia media
  caja: [minLat, minLon, maxLat, maxLon];
}
```

- **Simplificación**: Douglas-Peucker a ~3 m sobre la traza a 1 Hz, conservando SIEMPRE el vértice de cada pausa y forzando un vértice al menos cada 10 s (para que la interpolación del tiempo en una puerta no se equivoque más de ~1 s). Estimado: 600-1.500 vértices por salida de 2 h → **10-25 KB** con los canales; 4.000 salidas ≈ 60-100 MB. Hay que medirlo sobre .FIT reales antes de fijar los números.
- **Los canales acumulados son el truco**: con ellos la potencia media, la NP, la FC y la cadencia de cualquier tramo salen de dos restas e interpolaciones, y un tramo creado MAÑANA se puede medir sobre todo el histórico sin volver a pedir el .FIT. Sin ellos, cada tramo nuevo obliga a resubir dos años de ficheros.
- **icu**: añadir `latlng` (y `time`) a `TIPOS_STREAM` de `lib/intervals/detalle.ts` y construir la traza al guardar el detalle. Riesgo: icu anunció que probablemente bloqueará los datos de Garmin por su API (memoria `project_reloj_sin_intermediario`); el diseño no depende de icu.
- **TP**: en `fichero-de-entreno.ts`, del mismo `datos.records` (`position_lat`/`position_long` en semicírculos, `enhanced_altitude`, `power`, `heart_rate`, `cadence`, `distance`) sale la traza en el navegador y se sube SOLO ella. Es el único camino al histórico de dos años.
- **Garmin** (futuro): push con .FIT → el mismo lector en el servidor.
- **Excluir**: rodillo/virtual (`trainer`, `sub_type` virtual: Zwift tiene coordenadas inventadas), natación, y trazas sin GPS.

Si `feat/detalle-desde-fit` ya guarda la polilínea para pintar el mapa, **es la misma columna**: no dos polilíneas por actividad.

---

## 3. Modelo de datos

Sin PostGIS en la fase 1: la caja (`bbox`) como cuatro números indexados filtra lo bastante, y la geometría es TS puro testeable. PostGIS cuando haga falta índice espacial de verdad (decisión técnica, no del entrenador; ver §4.3).

```sql
-- El tramo: del entrenador.
create table public.tramos (
  id            uuid primary key default gen_random_uuid(),
  coach_id      uuid not null references public.profiles(id) on delete cascade,
  nombre        text not null,
  tipo          text not null check (tipo in ('subida','recta','otro')),
  disciplina    text check (disciplina in ('bici','carrera')),   -- null = las dos
  polilinea     text not null,          -- simplificada, mismo formato que la traza
  alturas_m     real[],                 -- perfil cada 25 m (CNIG si se pudo; si no, la mediana de los pasos)
  largo_m       real not null,
  desnivel_m    real,                   -- ACUMULADO positivo
  pendiente_pct real,                   -- media (desnivel neto / largo)
  tolerancia_m  real not null default 25,
  sentido       text not null default 'ida' check (sentido in ('ida','ambos')),
  min_lat real not null, min_lon real not null, max_lat real not null, max_lon real not null,
  origen        text not null check (origen in ('dibujado','actividad','subida_detectada')),
  origen_actividad text,                -- fuente:id de la actividad de la que salió
  version       int not null default 1, -- sube al cambiar geometría, tolerancia o sentido
  archivado_at  timestamptz,
  created_at    timestamptz not null default now()
);
create index tramos_coach_caja on public.tramos (coach_id, min_lat, max_lat);

-- El paso: un atleta pasó por el tramo en una actividad.
create table public.tramo_pasos (
  id             uuid primary key default gen_random_uuid(),
  tramo_id       uuid not null references public.tramos(id) on delete cascade,
  tramo_version  int  not null,
  athlete_id     uuid not null references public.athletes(id) on delete cascade,
  actividad      text not null,         -- la clave de la actividad FUSIONADA (fuente:id de la que manda)
  indice         smallint not null,     -- 1.º, 2.º… paso en la misma actividad (6× la subida)
  inicio_at      timestamptz not null,
  t_inicio_s     real not null,         -- dentro de la actividad, interpolado en la puerta
  duracion_s     real not null,         -- reloj de pared (con pausas, como un test)
  pausa_s        real not null default 0,
  distancia_m    real not null,
  potencia_w     real, np_w real, w_kg real,   -- w_kg con el peso DE ESE DÍA
  fc_media       real, cadencia real,
  velocidad_ms   real,                  -- de ahí el ritmo en carrera
  vam_mh         real,                  -- solo subidas
  calidad        text not null default 'ok' check (calidad in ('ok','gps_dudoso','con_pausa')),
  detectado_at   timestamptz not null default now(),
  unique (tramo_id, actividad, indice)
);
create index tramo_pasos_tramo_atleta on public.tramo_pasos (tramo_id, athlete_id, inicio_at);
```

- RLS: `tramos` y `tramo_pasos` solo para `coach_id = auth.uid()` (por el tramo); el atleta, si se decide (pregunta 4), lee SOLO sus filas de `tramo_pasos` por `athletes.user_id` y el tramo por el que pasó. Sin `anon`. Sin vistas públicas.
- Cambiar la geometría sube `version`, borra los pasos de la versión vieja y relanza el lote (§4.4). Cambiar solo el nombre no.
- Las subidas detectadas solas (§5) no necesitan tabla en la fase 1: se calculan al pintar el detalle de la actividad. La agrupación entre actividades (fase 3) sí: `subidas_sugeridas` (coach_id, polilínea, caja, nº de pasos, `ignorada`).

---

## 4. Algoritmo de detección

Puro, en `lib/tramos/detectar.ts` (test colocado). Entrada: un tramo y una `TrazaResumida`. Salida: lista de pasos. Coordenadas a metros con una proyección equirectangular local centrada en el tramo (error despreciable en < 50 km).

### 4.1 Las puertas

La **puerta de inicio** es un segmento perpendicular al tramo en su primer punto, de ancho `2 × tolerancia`; igual la de fin. Para el rumbo de la puerta se usan los primeros/últimos ~30 m del tramo (no el primer par de puntos: un vértice suelto da un rumbo cualquiera).

### 4.2 Pasos

1. **Prefiltro** (barato): la caja de la actividad, ampliada en la tolerancia, corta la caja del tramo; y la disciplina casa. En SQL, antes de bajar la traza.
2. **Cruces de la puerta de inicio**: para cada par de vértices consecutivos de la traza, intersección segmento-segmento con la puerta. **Sentido**: el rumbo del trozo de traza debe ir a menos de 60° del rumbo del tramo (con `sentido = 'ambos'`, se prueba también el tramo invertido y se guarda como el mismo tramo, con el sentido en el paso — o dos tramos: pregunta 3).
3. **El instante en la puerta, interpolado**: fracción `f` del cruce en el trozo → `t = t_i + f·(t_{i+1} − t_i)`, y lo mismo para `d` y para cada canal acumulado. Así el tiempo no depende de cuándo grabó el reloj.
4. Desde cada cruce de inicio, se busca el **primer cruce de fin** con el mismo sentido dentro de `1,5 × largo + 200 m` de distancia recorrida. Si hay otro cruce de inicio antes del de fin (dio la vuelta y volvió a empezar), se reinicia desde ese.
5. **Que de verdad fue por el tramo** (y no por la paralela, ni atajando):
   - **Corredor**: la distancia de cada vértice de la traza entre las dos puertas a la polilínea del tramo ≤ tolerancia; se admite hasta un 5 % del recorrido fuera (saltos de GPS bajo árboles o entre edificios) pero ningún vértice a más de 3 × tolerancia.
   - **Cobertura**: cada punto del tramo remuestreado cada 25 m tiene un vértice de la traza (o un trozo de ella) a ≤ tolerancia. Esto mata los atajos y las paralelas que tocan las dos puertas.
   - **Largo**: distancia recorrida entre puertas entre 0,9 y 1,15 × largo del tramo.
6. **Medidas** del paso, todas por diferencia de los acumulados interpolados en las dos puertas: duración, distancia, potencia media, NP (si el paso dura ≥ 60 s; por debajo la NP no significa nada y se deja vacía), FC media, cadencia, velocidad; VAM = desnivel del tramo / duración (el desnivel del TRAMO, no el del GPS de ese día: así dos pasos son comparables); W/kg con el peso del día.
7. **Calidad**: `con_pausa` si dentro hay un hueco de tiempo sin avance (> 10 s); `gps_dudoso` si se usó la holgura del 5 %. Se guardan igual y la tabla los marca; el «mejor» solo cuenta los `ok`.

Una actividad puede dar **varios pasos** del mismo tramo (repeticiones en cuesta): `indice` 1, 2, 3… Es de lo más valioso para el entrenador: los 6 pasos de unas series en subida, con su caída de potencia.

### 4.3 Coste

Por par (tramo, actividad) que pasa el prefiltro: O(vértices) con una rejilla de celdas de 50 m sobre el tramo para la distancia punto-polilínea. Con ~1.000 vértices y tramos de < 100 vértices: **< 1 ms** en TS. Lo caro es leer la traza de la BD (10-25 KB), no la cuenta.

- **Al llegar cada actividad**: los tramos de su entrenador cuya caja corta la de la actividad (hoy, decenas como mucho) → milisegundos. Se engancha donde se guarda el detalle: la traída de icu (`traer-actividades.ts` y `traida-automatica.ts`, tras guardar el detalle) y la importación de TP (al subir las trazas). Se ejecuta sobre la actividad fusionada (§1.2): si ya había paso con la misma clave, `upsert`.
- **En lote para el histórico** (tramo nuevo, tramo editado, o trazas recién subidas): las actividades de los atletas del entrenador cuya caja corta la del tramo. 4.000 actividades → con el prefiltro bajan a decenas o cientos; leer 300 trazas son ~5 MB y unos segundos. Se hace en una ruta del servidor por tandas de 200 con progreso, sin IA ni terceros. Si un día son 100.000 actividades, ahí entra PostGIS o un precálculo por celdas.
- Coste de terceros: **cero**. Ni Overpass (no aguanta en vivo, medido), ni IA, ni API de pago. El CNIG solo una vez por tramo, al crearlo, y opcional.

### 4.4 Idempotencia

Clave única `(tramo_id, actividad, indice)`. Relanzar el lote es seguro. Al subir `version`, se borra lo de la vieja y se recalcula. Si una actividad desaparece (borrada, fusionada en otra), sus pasos se van con ella (borrado por `actividad` en el mismo camino que la borra).

---

## 5. Subidas detectadas solas

Del perfil de altitud de la traza (`alt_m` sobre `d_m`), en `lib/tramos/subidas.ts`, puro:

1. **Suavizado por distancia**, no por tiempo: remuestrear cada 10 m y media móvil de ~100 m (la altitud del GPS sin barómetro tiene ruido de varios metros; la barométrica, deriva).
2. **Subida = tramo que sube con histéresis**: se abre al empezar a ganar y se cierra cuando baja más de `max(10 m, 10 % de lo ganado)` desde el máximo; los descansillos que no bajan eso quedan dentro (un puerto con un llano no son dos subidas).
3. **Umbrales** (parámetros de doctrina, configurables, nunca constantes enterradas): largo ≥ 500 m, pendiente media ≥ 3 %, desnivel ≥ 20 m (carrera: largo ≥ 200 m, pendiente ≥ 4 %).
4. **Categoría** por una puntuación `largo_m × pendiente_pct` con cortes configurables (p. ej. 8.000 / 16.000 / 32.000 / 64.000 / 80.000 → 4.ª, 3.ª, 2.ª, 1.ª, especial). Es la convención pública de la cicloturista; los cortes los decide el entrenador (pregunta 5) y pueden no usarse.
5. **Uso**:
   - Fase 1-2: en el detalle de la actividad, la lista de subidas de ESA salida (km de inicio, largo, %, desnivel, tiempo, W, VAM) y un botón «Guardar como tramo» (crea el tramo con `origen = 'subida_detectada'` y lanza el lote).
   - Fase 3: **agrupar** las subidas de todas las actividades de sus atletas: dos subidas son la misma si sus inicios y sus fines están a < 50 m y el sentido casa (las mismas puertas de §4). La que aparece en ≥ 3 actividades es una **subida sugerida** en la lista de tramos, que el entrenador acepta (pasa a tramo) o ignora. Nada se convierte en tramo sin que él lo toque.
6. **El perfil del tramo**: al crearlo se pide una vez el perfil del CNIG (`lib/rutas/osm/elevacion.ts`, MDT05) y, si falla o está fuera de España, la mediana de los perfiles de los pasos. Ese es el perfil que se pinta y el desnivel con el que se calcula la VAM.

---

## 6. Pantallas

Para iPad grande táctil (1366×1024 y 1024×1366, sin hover), tablas densas, **cero leyendas ni textos explicativos** (memorias `feedback_tablas_sin_texto_ia`, `project_ipad_dispositivo_principal`). Tutea al entrenador. Mapa: el mismo Leaflet de la app del atleta.

### 6.1 Lista de tramos (`/tramos` en la app del entrenador)

Mapa arriba (un tercio del alto) con todos sus tramos; tabla debajo:

| Tramo | Tipo | Dep. | km | % | +m | Pasos | Atletas | Último | Mejor |
|---|---|---|---|---|---|---|---|---|---|
| Alto del León | S | 🚲 | 6,9 | 7,1 | 490 | 38 | 6 | 12-oct | 21:04 · Laura |

Tocar una fila → ficha del tramo. Debajo, plegadas, las **sugeridas** (fase 3) con «Guardar» / «Ignorar».

### 6.2 Crear un tramo

1. **Desde una actividad** (el camino principal, fase 1): en el detalle de la actividad (`feat/detalle-desde-fit`), «Crear tramo» → se toca el inicio y el fin **sobre el perfil** (no sobre el mapa: con el dedo, el perfil es una línea y el mapa una maraña) y el mapa resalta el trozo; nombre, tipo, tolerancia → guardar. El tramo es el trozo de esa traza, simplificado.
2. **Desde una subida detectada**: un toque (§5).
3. **Dibujando** (fase 2): tocar puntos en el mapa, con lupa al arrastrar el último; cada toque se pega al trazado de las actividades de sus atletas si hay una a < 15 m (si no, queda donde se tocó). Pegarlo a la calle de OSM exigiría el índice precalculado (§1.1) y queda fuera.

### 6.3 Ficha del tramo

Cabecera: mapa + perfil del tramo, km · % · +m · tolerancia. Dos pestañas:

- **Por atleta** (abre esta): una fila por atleta — mejor (tiempo · W · W/kg · fecha), último, Δ del último contra su mejor, nº de pasos, y una columna por mes con su mejor de ese mes (la evolución como números, no una gráfica explicada). Tocar un atleta → sus pasos.
- **Pasos**: una fila por paso — fecha · atleta · tiempo · W · NP · W/kg · FC · cad · ritmo/vel · VAM · marca de calidad · enlace a la actividad. Ordenable por columna. Filtro por atleta y por periodo.

En carrera las columnas cambian: ritmo en vez de W (y W si el atleta tiene potencia de carrera).

### 6.4 En la actividad y en la ficha del atleta

- Detalle de la actividad: bloque «Tramos» con los pasos de esa salida (tramo · índice · tiempo · W · Δ con su mejor) y sus subidas detectadas.
- Ficha del atleta: sus tramos con mejor y último (la misma fila de 6.3 «por atleta», filtrada).

### 6.5 App del atleta

Solo si el entrenador lo decide (pregunta 4): sus propios pasos en los tramos de su entrenador. Nunca los de otro atleta salvo que él elija la clasificación del grupo.

---

## 7. Fases y coste

| Fase | Qué | Depende de | Esfuerzo |
|---|---|---|---|
| **F0** | La traza resumida (§2.2): `latlng` en icu, traza desde el .FIT de TP subida desde el navegador, y la reimportación de los .FIT del histórico para tenerla | `feat/detalle-desde-fit` | M (sobre todo medir tamaño y precisión de la simplificación con .FIT reales) |
| **F1** | `tramos` + `tramo_pasos` + RLS; `lib/tramos/detectar.ts`; crear desde una actividad; detección al llegar y lote del histórico; lista y ficha (pestaña Pasos) | F0 | M-L |
| **F2** | Pestaña «Por atleta» con evolución por mes; bloque en la actividad y en la ficha del atleta; dibujar en el mapa; sentido «ambos»; perfil CNIG | F1 | M |
| **F3** | Subidas detectadas en el detalle; agrupación en sugeridas | F0 (independiente de F1/F2 salvo «Guardar como tramo») | M |
| **F4** | App del atleta (si se decide); condiciones del paso (viento a favor/en contra, WBGT, de `lib/meteo/`); Garmin como fuente | F2 + decisiones | M |

Coste de funcionamiento: CPU de servidor y ~60-100 MB de trazas por cada 4.000 actividades. Sin terceros de pago ni IA.

---

## 8. Riesgos

### 8.1 La patente del casamiento perfil-a-perfil — el diseño NO hace eso

La memoria `project_rutas_adaptadas_al_entreno` recoge que el hueco de «rutas adaptadas al entreno» está **patentado**: la familia del reloj GPS (US 9122250, US 10429204, US 10564002, US 11092459) cubre «presentar rutas locales con cuestas similares a un tramo de la carrera objetivo, opcionalmente en el mismo momento relativo de la sesión» — «literalmente el casamiento perfil-a-perfil» —, y US 11248918 (Toyota, activa hasta 2040) alinea el plan de ruta con los atributos de la actividad. La memoria pide **revisión legal antes de invertir** en eso, con el texto íntegro sin leer.

Este diseño se mantiene fuera a propósito:
- **Mide lo pasado, no recomienda lo futuro.** Un tramo es un trozo de terreno fijo que el entrenador elige; la app solo dice cuándo pasó alguien y cuánto tardó. No hay entreno planificado en la entrada del algoritmo.
- **No compara perfiles de rutas con el perfil de un entreno ni de una carrera objetivo.** Las subidas detectadas se agrupan comparando PUERTAS geográficas (inicio y fin a < 50 m), no perfiles de altitud entre sí.
- **Regla para quien lo construya**: nada de «sugiere un tramo parecido a la subida de tu carrera» ni «este tramo te sirve para el entreno de hoy» sin pasar antes por la revisión legal. Eso es la fase 2 de rutas, y es donde están las patentes.

El emparejado de una traza GPS con un segmento fijo existe en el mercado desde hace más de una década (Strava, Garmin), lo que hace pensar en mucha técnica anterior, **pero no se ha buscado patente sobre ello**: antes de abrirlo fuera del entrenador de pruebas, una búsqueda de libertad de operación sobre «segment matching». No es opinión legal.

### 8.2 Los datos

- **No se usa NADA de Strava** (§5.7 de su acuerdo prohíbe agregar o almacenar geolocalización; un catálogo propio de segmentos es exactamente eso — memoria `project_strava_riesgo_licencia_api`). Ni tramos importados de Strava, ni sus nombres, ni trazas que vinieran de Strava a través de icu (la traída ya los descarta, `traer-actividades.ts`).
- **icu** probablemente bloqueará los datos de Garmin por su API: el histórico llega por TP (.FIT) y lo nuevo, a la larga, por Garmin directo.
- **Garmin**: su licencia prohíbe redistribuir por API (§5.2(o)); enseñar el paso del atleta A al atleta B (clasificación del grupo) hay que mirarlo con el texto en la mano antes de la F4.

### 8.3 Privacidad

- Todo es del entrenador y de sus atletas: RLS por `coach_id`, sin `anon`, sin enlaces públicos, sin clasificaciones entre entrenadores.
- Un tramo creado desde una actividad puede empezar en la puerta de casa del atleta. El tramo solo lo ve el entrenador (que ya ve la actividad entera), pero si el atleta o el grupo llegan a verlo (F4), recortar los primeros/últimos 200 m de cualquier tramo que salga de una actividad, o avisarle al crearlo.
- La traza es dato de localización: la política de privacidad y el consentimiento del alta deben nombrarlo (la de Garmin ya exige una política publicada).

### 8.4 Técnicos

- **El GPS miente**: bajo árboles, en ciudad y en carrera con reloj de muñeca. Tolerancia por tramo (25 m por defecto, más en bosque) y marcas de calidad, nunca descartar en silencio. Medir el porcentaje de pasos `gps_dudoso` sobre los primeros tramos reales antes de fijar los números de §4.2.
- **Pasos perdidos que el entrenador sabe que existen** son peores que no tener la función: la ficha del tramo debe poder decir «esta actividad pasó cerca y no cuenta, por esto» (en la vista de la actividad, no como texto en la tabla).
- **Teselas**: la app del atleta pide teselas a `tile.openstreetmap.org`; su política de uso no admite tráfico fuerte de una app comercial. Antes de llevar mapas a la app del entrenador, un proveedor de teselas con condiciones claras (o el CARTO que ya se usa en oscuro, con sus condiciones leídas).
- **Altitud**: con GPS sin barómetro el desnivel por paso no vale; por eso la VAM se calcula con el desnivel del tramo.
- **Tamaño**: los números de §2.2 son estimados; medir antes de la migración.

---

## 9. Preguntas para el entrenador (encuesta; la recomendada, primero)

1. **¿Cómo se llama lo nuevo en pantalla?**
   - a) **«Tramos»**, y la pantalla del atleta de calles para series pasa a llamarse «Calles para series» *(recomendada)*
   - b) «Tramos de test», y lo del atleta se queda como está
   - c) «Subidas y rectas»

2. **¿Cómo vas a crear los tramos casi siempre?**
   - a) **Desde una actividad de un atleta, marcando inicio y fin en el perfil** *(recomendada: lo más preciso con el dedo)*
   - b) Dibujándolos en el mapa
   - c) Aceptando subidas que la app detecte sola

3. **Un tramo que se pasa en los dos sentidos (subida y bajada, recta de ida y vuelta):**
   - a) **Dos tramos distintos, uno por sentido** *(recomendada: subir y bajar no se comparan)*
   - b) Un tramo con «sentido» en cada paso
   - c) Solo cuenta un sentido; el otro se ignora

4. **¿Qué ve el atleta en su app?**
   - a) **Nada por ahora; solo tú** *(recomendada para la primera versión)*
   - b) Sus propios pasos en tus tramos
   - c) Sus pasos y la clasificación del grupo en cada tramo

5. **Las subidas detectadas solas, ¿con categoría?**
   - a) **Sin categoría: largo, %, desnivel y tiempo** *(recomendada: tabla densa sin etiquetas)*
   - b) Con categorías 4.ª-1.ª y especial, con cortes que tú fijas
   - c) No quiero subidas automáticas; solo mis tramos

6. **¿Qué medida manda en la tabla del tramo?**
   - a) **Tiempo, y al lado W y W/kg** *(recomendada)*
   - b) W/kg primero
   - c) VAM primero (solo subidas)

7. **El histórico: para medir tus tramos en los dos años pasados hay que volver a subir los .FIT del ZIP de TrainingPeaks (una vez) para sacar su traza. ¿Lo hacemos?**
   - a) **Sí, al empezar** *(recomendada: sin eso, un tramo nuevo no tiene pasos hasta que alguien vuelva a pasar)*
   - b) Solo los últimos 6 meses
   - c) No; solo desde ahora
