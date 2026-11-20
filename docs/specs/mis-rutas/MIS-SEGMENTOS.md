# Mis rutas — «Mis segmentos»: diseño para construir

> 18-nov-2026. Etapa F2 de [`FASE2-MAPA-3D.md`](FASE2-MAPA-3D.md). **El PASO 1
> (crear desde una actividad y medir, en Nexo) está EN PRODUCCIÓN** (19-nov:
> Nexo `76a130f`, app del entrenador `8f84029b`, migración 21 aplicada): qué se
> hizo, qué cambió de este diseño y qué queda sin verificar, en **§9**. **El
> PASO 2 del lado del atleta** (en la actividad, desde una ruta, las subidas
> que se proponen y «Archivar») está en producción: **§9.7**. **El PASO 3a** (el
> entrenador crea los suyos y ve a todos sus atletas; el atleta ve sus tiempos
> en los de su entrenador) está construido en el árbol de trabajo de las dos
> apps, sin commit y con la migración 22 sin aplicar: **§9.8**. Los §1-§8 son el diseño tal como se escribió el 18 por
> la mañana (donde §9 dice otra cosa, manda §9). Petición del dueño: «copiar un poco el
> sistema de Garmin con *mis segmentos*». Nombre en pantalla elegido por él:
> **«Mis segmentos»**.
>
> **Regla que manda:** el segmento del atleta es EL MISMO modelo que el «tramo»
> del entrenador de [`tramos-propios/propuesta.md`](../tramos-propios/propuesta.md)
> (puertas de inicio y fin, corredor, cobertura), con otro dueño. Una tabla, un
> detector, un nombre. Este documento sustituye el §3 (modelo) y el §1.4
> (nombres) de aquella propuesta y deja en pie su §4 (algoritmo) y su §8
> (riesgos), con los cambios que se dicen aquí.
>
> Depende de F0 (la traza resumida) y de F1b (el mapa único), que otro agente
> construye hoy. Lo que se cita de ellas se leyó de su árbol de trabajo a
> mediodía y **puede cambiar hasta su commit**: antes de codificar, releer
> `lib/actividades/traza-resumida.ts` y `components/mapa/mapa-base.tsx`.

---

## 1. Censo (medido el 18-nov, código de las dos apps y BD en solo lectura)

### 1.1 Qué hay construido de `tramos-propios`

| Pieza de la propuesta | Estado |
|---|---|
| Tablas `tramos` y `tramo_pasos` | **No existen** (ni en la BD ni en ninguna migración) |
| `lib/tramos/` (`detectar.ts`, `subidas.ts`) | **No existe** en ningún repo |
| Mover la polilínea a `lib/geo/polilinea.ts` | No hecho; vive en `lib/actividades/traza.ts` (ESPEJO en las dos apps) y ahí se queda |
| F0 · `latlng` en la traída de icu | Hecho (25-oct). Hoy **172** actividades de icu con posición, 4 atletas (esta mañana eran 75: `scripts/rellenar-gps-icu.ts` recuperó el resto) |
| F0 · la traza resumida (§2.2) | **En el árbol de trabajo, sin commit**: `lib/actividades/traza-resumida.ts` (ESPEJO) y la migración `20261118110000_actividad_trazas.sql`. **La tabla `actividad_trazas` aún no está en producción** (0 filas, no existe) |
| F0 · traza desde el .FIT de TP | No. Las 479 de `trainingpeaks_detalle` siguen siendo solo la línea, sin tiempo |
| Mapa | `components/mapa/mapa-base.tsx` + `lib/mapa/` (MapLibre), sin commit; `leaflet` sigue en los dos `package.json` |
| «Mis rutas» fase 1 | En producción: `athlete_routes` existe, 0 filas |

Lo medido sobre las 172 con posición (lo que hoy se puede cronometrar):

| Tipo | n | Muestras (media) | KB de serie | Con vatios | Con pulso | Con altitud y distancia |
|---|---|---|---|---|---|---|
| Run | 76 | 2.667 | 66 | 70 | 76 | 76 |
| Ride | 75 | 6.523 | 179 | 75 | 52 | 75 |
| OpenWaterSwim | 17 | 1.862 | 32 | 0 | 17 | — |
| Hike | 4 | 4.370 | 107 | 0 | 4 | 4 |

### 1.2 Lo que F0 deja y este diseño usa tal cual

`actividad_trazas`: UNA fila por actividad con recorrido, clave `actividad_id`
(el id de la FUENTE: `i…` de icu o `tp-<uuid>`), `athlete_id`, `polilinea`,
`canales` (cada canal como texto codificado) y la caja `min_lat … max_lon`
indexada por atleta. En memoria, `TrazaResumida`: `t_s` (reloj de pared),
`d_m`, `mov_s` (segundos grabando), y si los hay `alt_m`, `trabajo_j`, `np4`,
`latidos`, `ciclos`. Vértices: Douglas-Peucker a 3 m, los dos lados de cada
pausa y uno cada 10 s como mucho; tope 3.000. ~8,5 KB por hora (medido por F0
con una salida inventada; falta medirlo con reales).

Las medias de CUALQUIER trozo salen de dos restas (fórmulas de su cabecera):
potencia = Δ`trabajo_j` / Δ`mov_s`; NP = 10·(Δ`np4` / Δ`mov_s`)^¼;
pulso = 60·Δ`latidos` / Δ`mov_s`; cadencia = 60·Δ`ciclos` / Δ`mov_s`.
**Este diseño no pide ningún campo nuevo a la traza.**

### 1.3 Los nombres: qué significa ya cada palabra

| Palabra | Dónde | Qué es | ¿Choca? |
|---|---|---|---|
| «segmento» (pantalla, entrenador) | tarjetas de sesión de la biblioteca («3 segmentos»), `session-segment-row.tsx` | Parte de una SESIÓN planificada (`session_segments`, `segment_kind`) | **Sí, en la app del entrenador** (decisión D1) |
| «segmento» (pantalla, Nexo) | — | No se usa | No: «Mis segmentos» está libre en Nexo |
| «tramo» (pantalla, Nexo) | Dónde entrenar → «Tramos para las series» (`buscador-tramos.tsx`, tabla `tramos_zonas`) | Calle de OSM apta para las series de HOY | Por eso lo nuevo NO se llama «tramo» en Nexo |
| «tramo» (pantalla, Nexo) | `/rutas/[id]`, la tabla «tramo a tramo» | Trozo de una ruta en la previsión (`TramoDeRuta`, `paso-por-la-ruta.ts`) | Ídem |
| `Tramo` (código) | `lib/actividades/parciales.ts` | Un parcial o una vuelta | Solo código |
| «paso» (código) | `paso-por-la-ruta.ts` | A qué hora PASARÁS por cada punto (previsión) | Mismo verbo; lo nuevo es lo MEDIDO: `PasoPorSegmento` |
| `docs/biblioteca/VOCABULARIO.md` | — | No nombra ni «tramo» ni «segmento» | Añadir la fila al cerrar el paso 1 |

**Propuesta de nombres (una palabra, pantalla y código):** el concepto es
**segmento**; cada vez que alguien lo recorre es un **paso**. Tablas
`segmentos` y `segmento_pasos`, código en `lib/segmentos/`. En inglés
(`segment*`) queda lo de la sesión; en español (`segmento*`) lo del terreno, y
la cabecera de `lib/segmentos/` lo dice. No se crea `lib/tramos/`.
En pantalla, la tabla de pasos se titula «Tiempos» y su recuento «Veces»
(«Pasos» se lee como pasos de podómetro).

---

## 2. Modelo de datos

Una tabla para los dos dueños. Lo que cambia respecto a `tramos-propios` §3, y por qué:

| Cambio | Por qué |
|---|---|
| `athlete_id` **o** `coach_id`, exactamente uno | El dueño es lo único nuevo |
| `puntos` + `alturas smallint[]` a la par (no `polilinea` + `alturas_m` cada 25 m) | El formato de `athlete_routes` (fase 1): UN formato para «línea guardada con altitud», y se reutiliza `lib/rutas/forma-de-la-ruta.ts` |
| `deporte` obligatorio (`bici`/`carrera`), no `disciplina` opcional | Los valores de `athlete_routes`; subir a pie y en bici no se comparan y las columnas de la tabla cambian. «Duplicar para carrera» es un toque |
| Sin columna `sentido` | Un segmento = un sentido (la opción recomendada de su pregunta 3). «Crear el de vuelta» es un toque |
| `origen` gana `'ruta'`; `origen_ref` en vez de `origen_actividad` | Se crea también desde una ruta guardada |
| `actividad_id` del paso con clave foránea a `actividad_trazas` | Sin traza no hay paso; si la traza se borra, sus pasos se van solos |
| `buscado_at` | Saber si la búsqueda en el histórico terminó (estado, no texto) |

### 2.1 Migración (boceto, solo crea; `20261119100000_mis_segmentos.sql`)

Va DESPUÉS de `20261118110000_actividad_trazas.sql` (por la clave foránea).
Copia en `docs/entregables/aplicar-en-supabase/` con el siguiente número libre y
prueba en PGlite (`lib/segmentos/migracion-mis-segmentos.test.ts`), como
`athlete_routes`. Ni un `drop`; se puede pegar dos veces.

```sql
begin;

create table if not exists public.segmentos (
  id            uuid primary key default gen_random_uuid(),
  -- EL DUEÑO: el atleta (Nexo, «Mis segmentos») o el entrenador (tramos-propios). Exactamente uno.
  athlete_id    uuid references public.athletes(id) on delete cascade,
  coach_id      uuid references public.profiles(id) on delete cascade,
  nombre        text not null check (char_length(btrim(nombre)) between 1 and 80),
  deporte       text not null check (deporte in ('bici', 'carrera')),
  tipo          text not null default 'otro' check (tipo in ('subida', 'recta', 'otro')),
  -- La forma, como en athlete_routes: polilínea (precisión 5) y alturas a la par.
  puntos        text not null check (char_length(puntos) between 4 and 30000),
  alturas       smallint[] check (alturas is null or cardinality(alturas) between 2 and 1000),
  largo_m       integer not null check (largo_m between 200 and 100000),
  subida_m      integer not null default 0 check (subida_m between 0 and 10000),   -- ACUMULADA
  pendiente_pct numeric(4,1) not null default 0 check (pendiente_pct between -40 and 40), -- neta / largo
  tolerancia_m  smallint not null default 25 check (tolerancia_m between 15 and 60),
  min_lat       double precision not null check (min_lat between -90 and 90),
  min_lon       double precision not null check (min_lon between -180 and 180),
  max_lat       double precision not null check (max_lat between -90 and 90),
  max_lon       double precision not null check (max_lon between -180 and 180),
  origen        text not null check (origen in ('actividad', 'ruta', 'subida_detectada', 'dibujado')),
  origen_ref    text check (origen_ref is null or char_length(origen_ref) <= 64), -- id de la actividad o de la ruta
  version       integer not null default 1 check (version >= 1), -- sube si cambia la forma o la tolerancia
  buscado_at    timestamptz,   -- fin de la última búsqueda completa en el histórico; null = a medias
  archivado_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint segmentos_un_dueno check (num_nonnulls(athlete_id, coach_id) = 1),
  constraint segmentos_caja_ordenada check (min_lat <= max_lat and min_lon <= max_lon)
);
create index if not exists segmentos_del_atleta     on public.segmentos (athlete_id) where athlete_id is not null;
create index if not exists segmentos_del_entrenador on public.segmentos (coach_id)   where coach_id   is not null;

create table if not exists public.segmento_pasos (
  id               uuid primary key default gen_random_uuid(),
  segmento_id      uuid not null references public.segmentos(id) on delete cascade,
  segmento_version integer not null,
  athlete_id       uuid not null references public.athletes(id) on delete cascade,
  actividad_id     text not null references public.actividad_trazas(actividad_id) on delete cascade,
  indice           smallint not null check (indice between 1 and 50),  -- 1.º, 2.º… en la misma actividad
  inicio_at        timestamptz not null,
  t_inicio_s       real not null check (t_inicio_s >= 0),   -- dentro de la actividad, interpolado en la puerta
  duracion_s       real not null check (duracion_s > 0),    -- RELOJ DE PARED entre puertas (con paradas)
  pausa_s          real not null default 0 check (pausa_s >= 0),
  distancia_m      real not null check (distancia_m > 0),
  potencia_w real, np_w real, w_kg real, fc_media real, cadencia real,
  velocidad_ms real, vam_mh real,
  calidad          text not null default 'ok' check (calidad in ('ok', 'gps_dudoso', 'con_pausa')),
  detectado_at     timestamptz not null default now(),
  constraint segmento_pasos_unico unique (segmento_id, actividad_id, indice)
);
create index if not exists segmento_pasos_del_segmento   on public.segmento_pasos (segmento_id, inicio_at desc);
create index if not exists segmento_pasos_de_la_actividad on public.segmento_pasos (actividad_id);
create index if not exists segmento_pasos_del_atleta     on public.segmento_pasos (athlete_id);

-- TOPES (trigger con candado por dueño, como athlete_routes_tope): 100 por atleta, 300 por entrenador.
-- updated_at por trigger (como athlete_routes_actualizada).
-- COHERENCIA del paso (trigger before insert/update, security definer, solo lee):
--   · la traza es de new.athlete_id;
--   · el segmento es SUYO (segmentos.athlete_id = new.athlete_id) o de SU entrenador
--     (segmentos.coach_id = athletes.coach_id de new.athlete_id);
--   · new.segmento_version = segmentos.version.

alter table public.segmentos      enable row level security;
alter table public.segmento_pasos enable row level security;
-- Policies (una por operación, creadas solo si faltan, con los arrays de 20261108160000):
--  segmentos
--   select  atleta      athlete_id = any ((select fn_mis_atletas_ids())::uuid[])
--   select  entrenador  coach_id = (select auth.uid())
--                       or athlete_id = any ((select fn_mis_atletas_gestionados_ids())::uuid[])
--   insert/update/delete atleta      coach_id is null and athlete_id = any (fn_mis_atletas_ids())
--   insert/update/delete entrenador  athlete_id is null and coach_id = (select auth.uid())
--                                    and (select fn_is_coach_or_admin())
--   → el entrenador VE los de sus atletas y no los toca.
--  segmento_pasos
--   select/insert/update/delete atleta      athlete_id = any (fn_mis_atletas_ids())
--   select/insert/update/delete entrenador  athlete_id = any (fn_mis_atletas_gestionados_ids())
--  anon: nada. Ninguna policy nombra grupos: nadie del grupo los ve.

-- ESCRITURA (tres funciones, las tres reemplazan los pasos de UN par segmento-actividad en una transacción):
--   segmento_pasos_reemplazar(p_segmento_id uuid, p_actividad_id text, p_pasos jsonb) returns int
--     security INVOKER: con sesión (Nexo y la app del entrenador); la RLS decide.
--   icu_traida_segmentos(p_secret text, p_athlete_id uuid) returns jsonb
--     security definer + private.assert_webhook_secret('icu_traida', …): los segmentos que le tocan
--     a ese atleta (los suyos y los de su entrenador), para la traída sin sesión.
--   icu_traida_pasos(p_secret text, p_athlete_id uuid, p_segmento_id uuid, p_actividad_id text, p_pasos jsonb)
--     la misma escritura, sin sesión (patrón de icu_traida_traza).

revoke all on public.segmentos, public.segmento_pasos from anon;
grant select, insert, update, delete on public.segmentos, public.segmento_pasos to authenticated;
commit;
```

### 2.2 Límites

| Límite | Valor | Dónde |
|---|---|---|
| Segmentos por atleta / por entrenador | 100 / 300 | trigger |
| Largo | 200 m – 100 km | CHECK (NO VERIFICADO el mínimo: con un vértice cada 10 s el error de cada puerta es ~1 s) |
| Puntos de la forma | ≤ 1.000 (`simplificarRuta(puntos, 1000)`) | app + CHECK |
| Tolerancia | 15–60 m, 25 por defecto | CHECK |
| Pasos por actividad y segmento | 50 | CHECK |
| Nombre | 1–80 | CHECK |

### 2.3 Lo que no cambia de sitio

- **RGPD**: los pasos y los segmentos del atleta caen con su ficha (cascada).
  Añadir `segmentos` y `segmento_pasos` a `lib/rgpd/mis-datos.ts` (descarga) y a
  la política de privacidad («recorridos y segmentos»).
- **Grupo**: ninguna consulta de `lib/grupo-social/` puede nombrar estas tablas
  (test que lo comprueba, al lado de `privacidad.ts`). Sin insignias ni avisos al
  grupo por un mejor tiempo.
- **Confianza**: el atleta puede escribir sus propios pasos con su sesión, igual
  que hoy puede escribir `intervals_activity_details`. Se acepta.

---

## 3. Crear un segmento en el móvil

El servidor corta la forma: el navegador manda **de dónde sale y dos distancias**
(`origen`, `origen_ref`, `d_inicio_m`, `d_fin_m`, nombre), nunca coordenadas.
En la URL solo van ids (regla de la fase 1).

`crearSegmento` (acción de servidor, `lib/segmentos/segmentos-escritura.ts`):
lee la línea de origen con la RLS de quien llama → corta entre las dos
distancias → `simplificarRuta` + `codificarRuta` + `medidaDeLaRuta`
(`forma-de-la-ruta.ts`) → `tipo = 'subida'` si pendiente ≥ 3 % y subida ≥ 20 m
(NO VERIFICADO; editable) → inserta → devuelve el id. Para una actividad de icu
corta de **la serie entera** (`intervals_activity_details.streams`, una fila)
y no de la traza resumida: la forma del segmento sale a 1 Hz.

### 3.1 Desde una actividad (el camino principal)

Entrada: botón «Crear segmento» en la tarjeta del mapa del detalle
(`mapa-del-recorrido.tsx`, hueco `controles` de `MapaBase`). Abre
`/rutas/segmentos/nuevo?actividad=<id>`.

Pantalla a 375 px, de arriba abajo:

1. **Mapa** (40 % del alto): el recorrido entero fino y gris; el trozo elegido,
   grueso; punto de inicio y bandera de fin. Tocar la línea lleva ahí el extremo
   más cercano.
2. **Perfil** (112 px, el dibujo de `Perfil` de `detalle-del-recorrido.tsx`,
   extraído a un componente) con **dos tiradores** de 44 px de zona de toque y el
   trozo sombreado. Sin altitud, una barra de distancia.
3. **Ajuste fino**: `Inicio ‹ ›` y `Fin ‹ ›`, 10 m por toque (mantener: 100 m).
   `− +` acerca el perfil al trozo; al soltar un tirador, si el trozo ocupa menos
   del 20 % de la ventana, el perfil se acerca solo hasta que ocupe la mitad
   (en una salida de 100 km un píxel son ~290 m: sin esto no se puede marcar
   una cuesta de 500 m).
4. **Cifras del trozo**, una línea: `1,82 km · 6,4 % · 117 m+ · 7:42`
   (el tiempo de ese día, si la traza lo tiene).
5. **Atajos** (paso 2): fichas con las subidas detectadas y con las vueltas del
   reloj; tocar una pone los dos tiradores.
6. `Nombre` (obligatorio) y «Guardar» (apagado con menos de 200 m o sin nombre).

Al guardar va a `/rutas/segmentos/[id]`, que busca en el histórico (§4.4) y va
llenando la tabla.

Una actividad con solo la línea de TrainingPeaks sirve para crear (la forma),
sin el tiempo del día.

### 3.2 Desde una ruta guardada

`/rutas/[id]` → menú ⋯ → «Crear segmento» → la misma pantalla
(`?ruta=<uuid>`) con la línea y las `alturas` de `athlete_routes`. Sin tiempo.
`origen = 'ruta'`. Atajo «La ruta entera» si mide ≤ 100 km.

### 3.3 Subidas detectadas del perfil

`lib/segmentos/subidas.ts`, puro, ESPEJO: entra `(d_m[], alt_m[])` — de la serie
entera si la página ya la tiene, de la traza resumida si no — y sale la lista de
subidas de ESA salida. Se calcula al pintar el detalle; no escribe nada.

1. Altitud llevada a la distancia y suavizada con las piezas de
   `lib/actividades/altitud.ts` (`PASO_M` 10, `VENTANA_M` 100): no se escribe
   otro suavizado.
2. Una subida se abre al empezar a ganar y se cierra cuando se baja más de
   `max(cierreM, cierrePct × ganado)` desde su máximo.
3. Se queda si pasa TODOS los umbrales de su deporte.

`UMBRALES_DE_SUBIDA` — parámetros con nombre, **configurables, NO VERIFICADOS**
(los de bici son los de `tramos-propios` §5 más la puntuación que usa la
detección de subidas de los ciclocomputadores, citada de memoria y sin leer la
fuente hoy; los de carrera son nuestros):

| Parámetro | Bici | Carrera |
|---|---|---|
| `largoMinM` | 500 | 200 |
| `pendienteMinPct` | 3 | 4 |
| `subidaMinM` | 20 | 15 |
| `puntosMin` (largo en m × pendiente en %) | 1.500 | 800 |
| `cierreM` / `cierrePct` | 10 / 0,10 | 10 / 0,10 |
| `maximasPorActividad` | 20 | 20 |

Sin categorías (D3). Cada subida lleva «Guardar» (un toque: crea el segmento con
`origen = 'subida_detectada'` y pide el nombre). Si sus dos puertas caen a
< 50 m de las de un segmento que ya existe con el mismo sentido, en vez del
botón sale el nombre de ese segmento. Se comparan **puertas geográficas**, nunca
perfiles entre sí (§6).

---

## 4. Casar los pasos

### 4.1 El detector (`lib/segmentos/detectar.ts`, puro, ESPEJO, test al lado)

```ts
detectarPasos(segmento: SegmentoParaDetectar, traza: TrazaResumida, p = PARAMETROS_DE_DETECCION): PasoDetectado[]
cajaContiene(cajaDeLaActividad, cajaDelSegmento, toleranciaM): boolean
```

Es el §4 de `tramos-propios` con cuatro cambios. Coordenadas a metros en una
proyección plana local centrada en el segmento.

| Paso | Regla | Parámetro (NO VERIFICADO salvo que se diga) |
|---|---|---|
| 0. Prefiltro | La caja de la actividad, ensanchada en la tolerancia, **contiene** la del segmento (*cambio 1*: antes «la corta»; contenerla es condición necesaria y descarta mucho más) y el deporte casa | — |
| 1. Puertas | Perpendiculares al segmento en su primer y último punto; rumbo con los primeros/últimos 30 m | ancho = 2 × tolerancia |
| 2. Cruce de inicio | Un lado de la traza corta la puerta y su rumbo va a < 60° del del segmento | `anguloMax` 60° |
| 3. Instante en la puerta | Interpolado en el lado: `t`, `d` y cada acumulado. El tiempo no depende de cuándo grabó el reloj | — |
| 4. Cruce de fin | El primero con el mismo sentido **después de recorrer ≥ 0,9 × largo** (*cambio 2*: un circuito, con inicio y fin juntos, antes casaba el fin a los 0 m y perdía el paso) y antes de 1,15 × largo + 2 × tolerancia. Otro cruce de inicio antes reinicia | `largoMin` 0,9 · `largoMax` 1,15 |
| 5a. Corredor | Los vértices entre puertas, a ≤ tolerancia de la línea del segmento; hasta un 5 % del recorrido fuera, ninguno a > 3 × tolerancia | `fueraMax` 0,05 |
| 5b. Cobertura | El segmento remuestreado cada 25 m: el 95 % de sus puntos tiene un LADO de la traza (no un vértice: en recta están a ~80 m) a ≤ tolerancia (*cambio 3*: antes el 100 %) | `coberturaMin` 0,95 |
| 6. Medidas | `duracion_s` = Δ`t_s`; `pausa_s` = Δ`t_s` − Δ`mov_s`; `distancia_m` = Δ`d_m`; potencia, NP (solo si dura ≥ 60 s), pulso y cadencia con las fórmulas de §1.2 (*cambio 4*: el divisor es Δ`mov_s`, el canal que F0 añadió); velocidad = distancia / duración; VAM = `subida_m` DEL SEGMENTO / duración, solo si `tipo = 'subida'` | — |
| 7. Calidad | `con_pausa` si `pausa_s` > 10; `gps_dudoso` si usó la holgura de 5a o 5b. Se guardan igual; **el mejor solo cuenta los `ok`** | `PAUSA_S` (ya existe) |

Sentido: solo el del segmento. Bajarlo no cuenta. Varias pasadas en una salida
(series en cuesta) dan `indice` 1, 2, 3…

Deporte de la actividad: `esAlAireLibre` (de `traza-resumida.ts`) y la familia
de `lib/actividades/fusion.ts` (`familiaDeporte`) → `bici` (carretera, grava,
montaña) o `carrera` (asfalto, trail). Rodillo, virtual, natación y senderismo,
fuera. No se escribe otro clasificador.

`w_kg`: con el peso de la fisiología vigente ese día; sin peso, vacío.

### 4.2 Dónde corre (las lecturas no escriben)

| Camino | Cuándo | Con qué cliente | Qué hace |
|---|---|---|---|
| **A · Al llegar** | Justo después de guardar la traza, en las tres escrituras que ya usan `trazaParaGuardar`: `detalle.ts` con sesión (las dos apps), `traida-automatica.ts` sin sesión (cron 05:00, webhook, `/api/atleta/traer`) y `scripts/rellenar-trazas.ts` | Sesión → RLS + `segmento_pasos_reemplazar`; sin sesión → `icu_traida_segmentos` + `icu_traida_pasos` | UNA función, `detectarAlLlegar` (`lib/segmentos/al-llegar.ts`): los segmentos del atleta y de su entrenador, prefiltro en memoria, detector, reemplazo |
| **B · Al crear** | La acción de crear o de cambiar la tolerancia | Sesión | La búsqueda en el histórico (§4.4) |
| **C · Red** | En el mismo cron diario, para atletas con algún segmento: las trazas con `updated_at` de las últimas 48 h | Sin sesión | Lo mismo que A. Cubre una traza guardada desde el detalle de una actividad antigua y un A que falló |
| **D · A mano** | ⋯ → «Buscar otra vez» en la ficha del segmento | Sesión | B entero |

Las tres pantallas (lista, ficha, detalle de la actividad) hacen **solo
`select`** de `segmento_pasos`. Las subidas detectadas se calculan al pintar y
no se guardan. Ninguna página llama al detector.

Si A falla, la traída no falla: se registra y sigue (lo recoge C).

### 4.3 Coste (estimado; se mide en el paso 1)

- Detector: O(vértices) con una rejilla de 50 m sobre el segmento; ~800
  vértices por 2 h → **< 1 ms** por par.
- Al llegar: ≤ 100 + 300 cajas en memoria, casi siempre < 10 pares → ms.
- Histórico de un atleta: ~250 salidas/año × ~10-17 KB = 2,5-4 MB por año de
  trazas; el prefiltro de caja deja pasar las de su zona. Tandas de 50 trazas.
- Terceros: **0 €**. Ni IA, ni Overpass, ni CNIG, ni API de pago.

### 4.4 El histórico

`buscarEnHistorico(segmentoId, cursor?)` (acción de servidor,
`lib/segmentos/historico.ts`):

1. Lista ligera de sus actividades (id, tipo, comienzo) con `leerTodas`
   (PostgREST corta en 1.000 filas y no avisa).
2. Trazas del atleta cuya caja contiene la del segmento, ordenadas por
   `actividad_id`, de 50 en 50 desde el cursor; las de otro deporte se saltan
   en memoria.
3. Detector y `segmento_pasos_reemplazar` por actividad.
4. Devuelve `{ miradas, encontradas, siguiente }`; con ~8 s gastados corta y
   devuelve el cursor. El navegador repite mientras haya `siguiente`. Al acabar,
   `buscado_at = now()`.

Si el atleta se va a medias, `buscado_at` sigue vacío y la ficha enseña «Seguir
buscando». Relanzar es seguro (clave única y reemplazo). Cambiar la tolerancia
sube `version`, borra los pasos y relanza. **La forma no se edita** en los pasos
1 y 2: para otros extremos, otro segmento.

Qué histórico hay: lo que tenga tiempo por vértice, es decir **lo de icu** (172
hoy, en cuanto `npm run trazas:rellenar` las pase a `actividad_trazas`). Los dos
años de TrainingPeaks no se pueden cronometrar hasta reimportar sus .FIT (D4).
Cuando lleguen, la misma sesión tendrá dos trazas (`i…` y `tp-…`): al guardar
los pasos de una `tp-…` se salta si su grupo fundido (`agruparFuentes`) ya tiene
traza de icu.

### 4.5 Precisión, a medir antes de dar el paso 1 por bueno

Sobre 20 pasos reales: (a) el tiempo del detector contra el de la serie de 1 s
de icu — si la diferencia pasa de 1 s, los pasos encontrados se afinan con la
serie de su actividad (una fila por actividad con paso, no por actividad
mirada); (b) el porcentaje de `gps_dudoso` — si pasa del 20 %, se revisan
tolerancia y holguras antes de enseñar nada.

---

## 5. Pantallas (Nexo, móvil primero; tablas densas, sin leyendas; de tú)

### 5.1 Cómo vive dentro de `/rutas`

La sección sigue llamándose «Mis rutas» y gana un selector de tres:
**Rutas · Mapa · Segmentos** (`/rutas`, la pestaña de mapa de F1,
`/rutas/segmentos`). Si F1 ya trae su selector, «Segmentos» es su tercera
entrada; no se hace otro.

| Ruta | Qué |
|---|---|
| `/rutas/segmentos` | La lista |
| `/rutas/segmentos/[id]` | La ficha |
| `/rutas/segmentos/nuevo?actividad=…` · `?ruta=…` | Crear (§3) |

En la pestaña Mapa, una ficha «Segmentos» enciende su capa (línea de otro color
sobre las trazas); tocar uno abre su ficha. Entradas: el detalle de una
actividad y el menú ⋯ de una ruta. Sin pestaña nueva en la barra.

### 5.2 Lista — «Mis segmentos»

Sin mapa (no se gasta un contexto WebGL en una lista). Una fila por segmento,
los de pasada más reciente primero; archivados, plegados al final.

| Segmento | Mejor | Último | Δ |
|---|---|---|---|
| **Alto del León** 🚲<br><small>6,9 km · 7,1 % · 38</small> | 21:04 | 22:10 · 12-oct | +1:06 |

La segunda línea del nombre lleva km · % · veces: a 375 px no caben como
columnas. Desde 768 px pasan a columnas (`km`, `%`, `m+`, `Veces`). Arriba,
fichas `Bici · Carrera` si hay de los dos. Vacía: «Aún no tienes segmentos» y el
botón «Crear desde una actividad» (abre sus actividades con recorrido).

### 5.3 Ficha del segmento

1. Nombre; ⋯ → Renombrar · Ancho (Estrecho 15 · Normal 25 · Ancho 40) · Buscar
   otra vez · Crear el de vuelta · Archivar · Borrar.
2. Una línea: `6,9 km · 7,1 % · 490 m+`.
3. **Mapa** (`MapaBase`, estilo `calles`, con su botón 3D): la línea, inicio y fin.
4. **Perfil** del segmento (sus `alturas`).
5. Dos cifras grandes: **Mejor** `21:04 · 3-jun-2026` · **Último** `22:10 · 12-oct · +1:06`.
6. **Tendencia**: un SVG de puntos, fecha en horizontal y tiempo en vertical con
   lo rápido arriba, el mejor relleno. Sin ejes rotulados ni texto: los números
   están en la tabla de debajo. Con menos de 3 pasos no se pinta.
7. **Tiempos**: una fila por paso, el más reciente primero; tocar una cabecera
   ordena; tocar una fila abre la actividad.

| Fecha | Tiempo | Δ | W | FC | VAM |
|---|---|---|---|---|---|
| 12-oct-26 | 22:10 | +1:06 | 251 | 158 | 1.326 |
| 3-jun-26 | **21:04** | — | 268 | 164 | 1.396 |

Carrera: `Ritmo` en vez de `W` (y `W` si la traza lo trae). `VAM` solo en
subidas. Columnas sin dato en ningún paso, no se pintan. `con_pausa` y
`gps_dudoso` van como una marca pegada al tiempo (`22:10 ⏸`, `22:10 ~`) con su
texto para lector de pantalla. La primera columna queda fija al desplazar de
lado (el patrón `FIJA`). Con más de un año, fichas por año.

Mientras `buscado_at` está vacío: una barra fina de progreso y «Seguir buscando»
si se paró.

### 5.4 En el detalle de una actividad

En `detalle-del-recorrido.tsx` (el mismo componente, gemelo en la app del
entrenador), dos tablas nuevas, solo si tienen filas:

**Segmentos**

| Segmento | Tiempo | Δ | W | n.º |
|---|---|---|---|---|
| Alto del León | 22:10 | +1:06 | 251 | 4 de 38 |
| Cuesta del cementerio · 1 | **3:41** | Mejor | 312 | 1 de 12 |

`n.º` es el puesto entre SUS pasos `ok`. Tocar la fila abre la ficha.

**Subidas** (paso 2)

| km | Largo | % | m+ | Tiempo | W | |
|---|---|---|---|---|---|---|
| 23,4 | 1,8 km | 6,4 | 117 | 7:42 | 262 | Guardar |

En la app del entrenador se ven las dos (la RLS ya le deja leer los segmentos y
pasos de sus atletas), sin «Guardar» ni «Crear» hasta el paso 3.

---

## 6. Límites legales (reglas para quien lo construya)

1. **Nada de Strava.** Ni sus segmentos, ni sus nombres, ni sus ids, ni
   clasificaciones, ni trazas que vinieran de Strava (la traída ya las descarta:
   `esDeStrava`). La pantalla de crear no acepta enlaces ni ids de segmentos de
   nadie: un segmento sale de una actividad o una ruta DEL atleta y el nombre lo
   escribe él.
2. **Nada importado de Garmin Connect «Segments»**, ni se manda un segmento al
   reloj, ni se guía en vivo. El dato de Garmin llega solo por intervals.icu,
   con la conexión del atleta.
3. **Medir lo pasado, no recomendar lo futuro.** Queda fuera del casamiento
   perfil-a-perfil patentado (`tramos-propios` §8.1). Prohibido sin revisión
   legal: «este segmento te sirve para el entreno de hoy», buscar un segmento
   «parecido» a una subida de la carrera objetivo, ordenar segmentos por lo que
   toca entrenar. **Comprobable:** `lib/segmentos/` no importa nada de
   `lib/rutas/exigencia.ts`, `lib/rutas/sesion-de-hoy.ts`, `lib/planning/` ni
   `lib/workouts/`, y «Dónde entrenar» no importa `lib/segmentos/` (test de
   dependencias).
4. **Sin clasificaciones entre atletas.** Un paso lo ven su atleta y su
   entrenador, que ya ve la actividad entera. Enseñar a B el paso de A hecho con
   datos de Garmin puede ser redistribuir (§5.2(o) de su licencia): no entra.
5. **Si icu corta lo de Garmin** (anunciado el 9-oct, sin fecha), se pierden los
   pasos NUEVOS de quien use Garmin; lo guardado sigue midiendo. Qué pasa con
   conservar lo ya guardado no se ha mirado con el texto en la mano.
6. **Sin búsqueda de patentes** sobre casar una traza con un segmento fijo
   (`tramos-propios` §8.1): hacerla antes de abrirlo más allá de los atletas de
   prueba. Esto no es opinión legal.
7. **Mapa**: la atribución la pinta `MapaBase`; el segmento no se ajusta a
   calles de OSM.

---

## 7. Pasos de entrega

Antes de empezar: F0 con commit, su migración aplicada y `npm run trazas:rellenar`
pasado; F1b con `MapaBase` en las dos apps.

### Paso 1 — Crear desde una actividad y medir (Nexo)

Migración §2.1 + su prueba · `lib/segmentos/` (`detectar`, `al-llegar`,
`historico`, lecturas y escrituras; lo puro, ESPEJO) · crear desde una actividad
(§3.1 sin atajos) · caminos A, B y C (§4.2) · lista y ficha sin tendencia ·
RGPD y test del grupo · fila en `VOCABULARIO.md` · nota en la cabecera de
`tramos-propios/propuesta.md` que apunte aquí.

Hecho cuando:

- [x] La prueba de la migración en PGlite pasa: un atleta no lee ni escribe los
      de otro; su entrenador los lee y no los cambia; otro entrenador, nada;
      `anon`, nada; el tope y la coherencia del paso saltan.
      (`lib/segmentos/migracion-mis-segmentos.test.ts`, 18 pruebas.)
- [x] La actividad de la que se creó un segmento da SIEMPRE un paso, con el
      tiempo que enseñaba la pantalla de crear ± 1 s. (Con salidas INVENTADAS:
      `cortar.test.ts`, cinco trozos, también desde el primer metro y hasta el
      último.)
- [x] Tests del detector con trazas de forma real: sentido contrario no cuenta;
      la calle paralela no cuenta; el atajo no cuenta; un circuito cerrado
      cuenta; 6 series en cuesta dan 6 pasos; una parada da `con_pausa`.
      (`detectar.test.ts`; «forma real» = la traza resumida de verdad de una
      serie inventada a 1 s con ruido de GPS, no de una salida de nadie.)
- [ ] Medido sobre 20 pasos reales (§4.5): error contra la serie de 1 s y
      porcentaje de `gps_dudoso`, escritos en este documento. **El script está
      (`scripts/medir-segmentos.ts`) y no se ha ejecutado** (§9.5).
- [ ] Una actividad nueva que pasa por un segmento aparece en su ficha tras la
      traída, sin abrir ninguna pantalla. Enganchado y con sus tests; **no visto
      contra la base** (la migración está sin aplicar).
- [ ] Abrir lista, ficha y detalle de actividad no hace ninguna escritura
      (comprobado en el registro de la base). Comprobado SOBRE EL CÓDIGO
      (`fronteras.test.ts`: las pantallas no importan el detector ni la
      búsqueda, y la lectura no tiene ni un `insert`/`update`/`rpc`); en el
      registro de la base, no.
- [x] Sin la migración, la lista dice que aún no se pueden guardar segmentos y
      nada se rompe (el patrón `sin-tabla` de `rutas-queries.ts`).
- [ ] Crear y ficha vistos en un iPhone y un Android reales a 375 px: los
      tiradores se cogen con el pulgar y se marca una cuesta de 500 m en una
      salida de 100 km. Visto solo en Chromium sin pantalla (375×812,
      1024×1366 y 1366×1024), con el ratón.

### Paso 2 — En la actividad, desde una ruta y las subidas

Tablas «Segmentos» y «Subidas» en el detalle (las dos apps) · crear desde una
ruta · `subidas.ts` + «Guardar» + atajos de subidas y vueltas en la pantalla de
crear · tendencia · capa en la pestaña Mapa · «Buscar otra vez», «Crear el de
vuelta», «Ancho».

Hecho cuando:

- [x] El entrenador ve, en el detalle de la actividad de su atleta, los mismos
      pasos que el atleta (y los de sus propios segmentos); los del atleta no
      los cambia. Hecho en el paso 3a (§9.8), sin ver contra la base.
- [ ] Las subidas detectadas de 10 salidas reales, revisadas a ojo contra su
      perfil; los umbrales que se queden, escritos aquí con «NO VERIFICADO» o
      con su fuente. **Sin hacer**: los umbrales están en §9.7, todos NO
      VERIFICADOS, probados solo con perfiles inventados.
- [x] Una subida ya guardada no vuelve a salir con «Guardar». Cambiado: no
      sale en «Subidas» (ya está, con su nombre y su tiempo, en la tabla
      «Segmentos» de encima). `en-la-actividad.test.ts`, `segmentos-queries.test.ts`.
- [x] El test de dependencias del §6.3 pasa (`fronteras.test.ts` de Nexo: cubre
      también `subidas.ts` y `en-la-actividad.ts`).

### Paso 3 — El entrenador y lo repetido

Los segmentos DEL ENTRENADOR sobre las mismas tablas (`tramos-propios` §6:
lista, ficha «Por atleta», crear desde la actividad de un atleta) · el atleta ve
sus pasos en los de su entrenador (D2; una policy más de `select`) · subidas
repetidas en ≥ 3 salidas como sugerencia (columna `estado`, migración propia) ·
el histórico de TrainingPeaks (D4).

Hecho cuando:

- [x] `git grep -i "tramo_pasos\|lib/tramos"` no encuentra nada en el código:
      no nació un segundo modelo (lo fija `lib/segmentos/fronteras.test.ts` de
      la app del entrenador).
- [x] Un segmento del entrenador mide a todos sus atletas y cada atleta ve solo
      sus pasos. Sobre PGlite (`migracion-segmentos-del-entrenador.test.ts`) y
      con la base de mentira; **no visto contra la base** (§9.8).

---

## 8. Decisiones del dueño (la recomendada, primero)

**D1 · El nombre, en las dos apps y en el código**
- **A) «Segmentos» en las dos apps y `segmentos` / `segmento_pasos` en el
  código. En la app del entrenador, las tarjetas de sesión dejan de decir
  «3 segmentos» y dicen «3 partes». «Tramos para las series» de Nexo se queda
  como está.** *(recomendada: una palabra para una cosa, y es la que elegiste)*
- B) «Mis segmentos» en Nexo y «Tramos» en la app del entrenador (dos palabras
  para lo mismo).
- C) «Tramos» en todo y renombrar «Tramos para las series».

**D2 · ¿Ve el atleta sus tiempos en los segmentos de su entrenador?**
- **A) Sí, solo los suyos, marcados «De tu entrenador», en el paso 3.**
  *(recomendada)*
- B) No: cada uno ve solo los que creó.
- C) Sí, y con la clasificación del grupo (necesita mirar antes la licencia de
  Garmin; no recomendada).

**D3 · Las subidas que la app detecta sola**
- **A) Se proponen en la actividad y las guardas tú con un toque; sin
  categorías.** *(recomendada)*
- B) Las que repitas tres veces se guardan solas.
- C) Sin subidas automáticas.

**D4 · Los dos años de TrainingPeaks**
- **A) Empezar con lo que ya tiene tiempo (lo de intervals.icu) y, en el paso 3,
  volver a subir los .FIT del ZIP para medir también lo anterior.**
  *(recomendada: no frena el paso 1)*
- B) Reimportar los .FIT antes de empezar.
- C) No reimportar: los segmentos miden solo desde que hay intervals.icu.

---

## Decisiones del dueño (18-nov-2026, encuesta)

- **D1 · Nombre:** «Segmentos» en las dos apps (`segmentos` / `segmento_pasos` en código). Las tarjetas de sesión del entrenador pasan a decir «partes». «Tramos para las series» de Nexo se queda.
- **D2 · Segmentos del entrenador:** el atleta ve sus tiempos en ellos, solo los suyos. Sin clasificación del grupo.
- **D3 · Subidas detectadas:** se proponen en el entreno y el atleta las guarda con un toque. Sin categorías.
- **D4 · Histórico de TrainingPeaks:** empezar con lo de intervals.icu y reimportar los .FIT en el paso 3.

---

## 9. Lo construido el 18-nov (paso 1) y lo que cambió del diseño

Sin commit en ninguna de las dos apps y con la migración **sin aplicar**.

### 9.1 Qué hay

| Pieza | Dónde |
|---|---|
| Migración (solo crea) | `supabase/migrations/20261119100000_mis_segmentos.sql`; copia `docs/entregables/aplicar-en-supabase/21-segmentos.sql`; prueba en PGlite `lib/segmentos/migracion-mis-segmentos.test.ts` |
| Lo puro, ESPEJO idéntico en las dos apps | `lib/segmentos/`: `segmento.ts` (modelo, topes), `detectar.ts` (detector, `PARAMETROS_DE_DETECCION`), `medidas.ts` (las medias de un trozo), `al-llegar.ts` (medir una actividad con sesión; `medirYGuardar` es LA escritura de pasos con sesión) |
| Solo en Nexo | `cortar.ts` (la forma entre dos distancias), `historico.ts` (la búsqueda por tandas), `segmentos-queries.ts` (solo lee), `segmentos-escritura.ts`, `resumen.ts` (mejor/último/Δ, la tabla), `perfil.ts` (la ventana del perfil y su zoom) |
| Solo en la app del entrenador | `sin-sesion.ts` (`segmentosSinSesion`, enganchada al final de `traerDelAtletaSinSesion`: cron de las 05:00 y «traer al momento»), `precision.ts` + `scripts/medir-segmentos.ts` (§4.5) |
| Pantallas (Nexo) | `/rutas/segmentos` (lista), `/rutas/segmentos/[id]` (ficha: mapa, perfil, mejor/último, tendencia, «Tiempos», ⋯ con Cambiar el nombre · Buscar otra vez · Borrar), `/rutas/segmentos/nuevo` (elegir salida → los dos tiradores); `components/segmentos/`; el selector Rutas · Mapa · Segmentos (`components/rutas/secciones-de-mis-rutas.tsx`) en las tres; «Crear segmento» bajo el mapa del detalle de una actividad |
| Guía y «Mis datos» | `lib/ayuda/guia.ts` (sección «Mis segmentos»), `lib/rgpd/mis-datos.ts` (`segmentos`, `segmento_pasos`) |
| Fronteras, sobre el código | `lib/segmentos/fronteras.test.ts` (Nexo): nada del grupo nombra estas tablas; `lib/segmentos/` no importa `exigencia`, `sesion-de-hoy`, `planning`, `workouts` ni `ai`; «Dónde entrenar» no importa `lib/segmentos/`; las pantallas no importan el detector |

Dónde se mide (y solo ahí): al crear (`crearSegmento` lanza la primera tanda),
«Buscar otra vez» / «Seguir buscando», al guardar una traza desde el detalle de
una actividad de Nexo (`detectarAlLlegar`) y al final de cada traída sin sesión
(las trazas de las últimas 48 h: lo recién traído y lo que quedara sin medir —
los caminos A y C de §4.2 son UNA llamada).

### 9.2 Cambios en el detector (§4.1), todos por un test que falló

| Cambio | Por qué |
|---|---|
| **La forma se corta de la TRAZA RESUMIDA, no de la serie a 1 s** (§3 pedía la serie) | Con una salida inventada con 2 m de ruido, la línea de la serie salía un 12 % más larga que lo recorrido y la propia actividad de origen no pasaba el mínimo de largo. La traza es la misma clase de línea con la que luego se compara, es la que mira la pantalla y ahorra leer 60-180 KB |
| **Lo recorrido se mide sobre la LÍNEA de la traza**, no con la distancia del reloj (el paso guarda la del reloj en `distancia_m`) | El largo del segmento es el de una línea de GPS: se comparan dos medidas de la misma clase. Lo que va «fuera del corredor» sí se cuenta con la distancia del reloj (un salto del GPS alarga la línea, no lo recorrido) |
| **El rumbo en una puerta se mira en 30 m de traza** (cómo SALE de la de inicio, cómo LLEGA a la de fin), no en el lado que la corta | Un lado suelto es a menudo un temblor del GPS de 4 m: en el test apuntaba a 61° del segmento y el paso se perdía |
| **`margenDePuertaM` = 15** (nuevo): quien arranca o se da la vuelta a ≤ 15 m de una puerta sin cruzarla cuenta, medido desde ahí o hasta ahí | Sin esto, unas series en cuesta con el segmento marcado justo donde se da la vuelta daban 0 pasos, y una salida que empieza en el primer metro del segmento, también. El mínimo de largo (0,9) sigue mandando |
| **Corredor y cobertura comparan cada punto con el trozo del otro que le toca por distancia** (`ventanaM` = 100), en vez de una rejilla de 50 m | Cuesta lo que mide la traza, y en un circuito o una ida y vuelta no se da por bueno un punto por estar cerca de OTRA parte de la línea. Medido: un segmento de 60 km contra una salida de 6 h, < 250 ms en el test |
| `gps_dudoso` gana a `con_pausa` (una columna, dos cosas) | La marca ⏸ de la pantalla sale también de `pausa_s`, así que no se pierde |
| **`gps_dudoso` pide algo material** (19-nov, decisión del dueño): más del 3 % del recorrido fuera de la tolerancia (`dudosoFuera`), o algún vértice a más de 1,5 tolerancias (`dudosoDesvio`, 37,5 m con 25), o menos del 98 % del segmento cubierto (`dudosoCobertura`). Antes bastaba UN vértice fuera o UN punto sin cubrir. Lo que DESCARTA un paso no cambia (5 % fuera, 3 tolerancias, 95 % de cobertura) | Con una salida real, 1 vértice de 59 a 27,7 m (el 1,1 % del recorrido, cobertura del 100 %, largo 0,997) marcaba como dudoso un paso limpio. Los tres son parámetros con nombre, NO VERIFICADOS |
| Fuera: bici eléctrica, andar y senderismo | `familiaDeporte` los mete con bici y carrera; no se comparan |

**19-nov — «otro cruce de inicio anula el anterior» se quitó.** La medida sobre
salidas reales (§9.6) dio 0 pasos a un segmento en la propia salida de la que se
cortó. Reproducido con salidas inventadas (`cortar.test.ts`): si la salida
repite un circuito MÁS CORTO que el segmento (una pista de 400 m y un segmento
de 950), la traza vuelve a pasar por la puerta de inicio dentro del segmento y
la regla anulaba todos los candidatos. Ahora: cada cruce de inicio se mira con
el primer cruce de fin con el que de verdad fue por el segmento (corredor y
cobertura por ventana ya descartan al que dio la vuelta); si varios inicios
valen con el mismo fin, manda el último desde el que aún se recorre el mínimo;
cada cruce de fin cierra un solo paso. `explicarPasos` (el mismo código) cuenta
cada cruce y cada intento: lo usa `scripts/medir-segmentos.ts --diagnostico`.

### 9.3 Cambios en la base (§2.1)

- **La versión la lleva la base** (trigger `segmentos_version`): cambiar la
  forma, la tolerancia o el deporte sube `version`, borra los pasos y vacía
  `buscado_at`. «Ancho» (paso 2) solo tiene que hacer el `update` y relanzar.
- `segmento_pasos_reemplazar` lee ella el atleta y la versión (no llegan de
  fuera), devuelve −1 si quien llama no ve el segmento o la traza, y **no
  escribe si lo guardado ya es lo mismo**.
- Una función más para la traída sin sesión: `icu_traida_trazas_recientes`.
- El atleta TODAVÍA no ve los segmentos de su entrenador (D2 = sí, en el paso
  3: una policy de lectura más). Sus pasos en ellos ya los vería.

### 9.4 Cambios en las pantallas (§3 y §5)

- **La búsqueda al crear corre en la pantalla de crear** (la primera tanda,
  dentro de la propia action) y luego abre la ficha; la ficha NO busca sola al
  abrirse (§3.1 decía que sí): solo enseña «Seguir buscando» si se quedó a
  medias. Leer no escribe.
- «Crear segmento» va **debajo** del mapa del detalle de la actividad, no en el
  hueco `controles` de `MapaBase` (en táctil ahí está «Ampliar»).
- `/rutas/segmentos/nuevo` sin actividad enseña sus últimas salidas con
  recorrido para elegir (es adonde lleva «Crear» de la lista).
- Tocar la línea en el mapa mueve el extremo más cercano **sin tocar
  `MapaBase`**: el recorrido va en ≤ 300 trozos tocables y cada uno lleva su
  distancia.
- El perfil de la actividad (`Perfil` de `detalle-del-recorrido.tsx`) NO se
  extrajo: el de aquí es otro dibujo (ventana, tiradores) y vive en
  `lib/segmentos/perfil.ts`.
- Entraron ya, porque lo pedía el encargo: la tendencia y «Buscar otra vez».
- `MenuDeAcciones` ganó `abre="abajo"` y `tono="cielo"` (la ficha lo lleva en
  la cabecera, sobre el cielo).
- La fecha de las tablas es «12-oct-26» (sin el año, si es el de ahora, en la
  lista y en «Último»).

### 9.6 Medido sobre salidas reales (19-nov, lo ejecutó el dueño; ANTES del arreglo de arriba)

8 segmentos de prueba, 19 series leídas. La migración quedó aplicada ese día.

| | Pasos | Error medio | Mediana | p90 | Máximo | A ≤ 1 s | `gps_dudoso` | `con_pausa` |
|---|---|---|---|---|---|---|---|---|
| Propios (contra la serie a 1 s, por distancia) | 5 | 0,4 s | 0,1 s | 0,9 s | 0,9 s | 100 % | 0 % | 20 % |
| Cruzados (contra el detector sobre la serie a 1 s) | 20 | 0,2 s | 0,1 s | 0,2 s | 1,4 s | 95 % | 25 % | 10 % |

- La traza resumida y la serie a 1 s dieron el mismo número de pasos en todas.
- 3 de 8 segmentos no dieron exactamente un paso en su propia salida: uno, 0
  (el fallo arreglado arriba) y dos, 2.
- **`gps_dudoso` 25 % en cruzados, por encima del 20 % de §4.5.** Con el
  diagnóstico (19-nov): el dudoso mirado era UN vértice de 59 a 27,7 m. De ahí
  la regla nueva de §9.2 (algo material). **Falta repetir la medida con ella.**

Con el diagnóstico sobre esas salidas (`--diagnostico`, 19-nov): el 0 pasos era
el circuito más corto que el segmento (la traza volvía a la puerta de inicio a
los 565 m; con el arreglo, 1 paso de 390,7 s frente a 388,4 s de la serie); los
dos «2 pasos» eran dos pasadas de verdad.

### 9.5 No hecho, o sin verificar

- **Medir sobre salidas reales (§4.5)**: no se ha ejecutado (pide la clave de
  servicio). `npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/medir-segmentos.ts`
  (solo lee). Hasta entonces, `PARAMETROS_DE_DETECCION` y el ± 1 s están
  probados solo con salidas inventadas.
- **La migración**, solo en PGlite; la RLS, los triggers y las cuatro
  funciones no se han visto contra la base. El tope de 300 del entrenador no
  tiene prueba (el de 100 sí).
- **En un teléfono real**: los tiradores con el pulgar, los dos dedos del mapa.
  Las capturas (`entrenos-atleta/.qa-shots/segmentos/`) son de Chromium sin
  pantalla, con datos INVENTADOS y ganchos temporales ya retirados.
- **El alto del mapa de `/rutas/mapa`** con la cabecera nueva (el selector la
  hace 65 px más alta; 25 desde 1024): ajustado por cuenta en
  `mapa-de-rutas.module.css`, no visto con un mapa (el atleta de prueba no
  tiene salidas con GPS).
- **`w_kg`** queda vacío (ninguna pantalla lo enseña; falta decidir de dónde
  sale el peso de cada día). *(Mirado en el paso 2 y dejado, con el porqué: §9.7.)*
- **Crear desde una actividad que solo tiene la línea de TrainingPeaks**
  (§3.1): no. El botón sale solo en las de intervals.icu con traza guardada.
  *(Con la traza de su .FIT reimportado, sí: `REIMPORTAR-FIT-TP.md` §6.4 y,
  lo que faltaba para que funcionara, §9.9.)*
- **«Archivar»**: la columna está y la lista los manda al final; no hay botón. *(Hecho en el paso 2: §9.7.)*
- **La política de privacidad** («recorridos y segmentos», §2.3): no se ha
  tocado el texto (subir su versión vuelve a pedir el consentimiento: lo decide
  el responsable). *(El texto, en el paso 2: §9.7; la versión sigue sin subir.)*
- **`cortar.ts` no es ESPEJO**: usa `lib/rutas/forma-de-la-ruta.ts`, que la app
  del entrenador no tiene. Para el paso 3 (el entrenador crea) hay que llevar
  las dos allí. *(Hecho en el paso 3a: §9.8.)*
- Sin la migración, la descarga de «Mis datos» marca con error las dos
  secciones nuevas (como pasó con `athlete_routes`): aplicar antes de desplegar.
- «Traer actividades» del entrenador (con sesión) no mide al momento: lo
  recoge el cron siguiente.

### 9.7 Lo construido el 19-nov (paso 2, solo el lado del atleta)

En el árbol de trabajo de Nexo, **sin commit**. Sin migración: la del paso 1 ya
traía `origen = 'ruta' | 'subida_detectada'` y `archivado_at`. La app del
entrenador no cambia (salvo un test del detector, igual en las dos).

| Pieza | Dónde (Nexo) |
|---|---|
| Las subidas de una salida, pura | `lib/segmentos/subidas.ts` (`detectarSubidas`, `UMBRALES_DE_SUBIDA`) + test. NO es ESPEJO todavía: en la app del entrenador no la usa nadie hasta el paso 3 |
| Las dos tablas del detalle, puras | `lib/segmentos/en-la-actividad.ts` (`pasosEnLaActividad`: tiempo, Δ, puesto; `subidasPropuestas`: las que aún no son un segmento, con lo de ese día) + test |
| La lectura | `leerSegmentosDeLaActividad` y `leerOrigenDeRuta` en `segmentos-queries.ts` (solo `select`; sustituye a `tieneRecorridoParaSegmento`) + test |
| La escritura | `segmentos-escritura.ts`: UNA inserción para los tres orígenes (`actividad`, `ruta`, `subida_detectada`), `insertarSegmentoDeRuta`, `archivarSegmento`; `cortar.ts` gana `lineaDeLaRuta` y el tipo dicho. La action `crearSegmento` es la única creación (actividad o ruta, y `subidaDetectada`) |
| Pantallas | `components/segmentos/segmentos-de-la-actividad.tsx` («Segmentos» y «Subidas», en la pestaña «Recorrido» del detalle de una actividad) y `guardar-subida.tsx`; `crear-segmento.tsx` es la MISMA pieza de los dos tiradores para una actividad o una ruta (`/rutas/segmentos/nuevo?ruta=…`, con «La ruta entera»); «Crear segmento» bajo el mapa de `/rutas/[id]` y en el ⋯ de cada ruta; «Archivar» / «Recuperar» en el ⋯ de la ficha y los archivados plegados tras un chip en la lista |
| Guía y privacidad | `lib/ayuda/guia.ts`; `app/privacidad/page.tsx` gana el dato «Tus segmentos» (**sin subir `VERSION_PRIVACIDAD`**: lo decide el responsable) |

**Las subidas (§3.3), como quedaron.** `UMBRALES_DE_SUBIDA`, con nombre,
configurables; **MEDIDOS el 20-nov-2026 sobre 154 salidas reales y sin
cambiar** (las cifras, en §9.9; al escribirse esto eran «NO VERIFICADOS»):

| Parámetro | Bici | Carrera | De dónde |
|---|---|---|---|
| `largoMinM` | 500 | 200 | `tramos-propios` §5 / nuestro |
| `pendienteMinPct` | 3 | 4 | ídem |
| `subidaMinM` | 20 | 15 | ídem |
| `cierreM` / `cierrePct` | 10 / 0,10 | 10 / 0,10 | ídem |
| `maximasPorActividad` | 20 | 20 | nuestro |

- **`puntosMin` se quitó**: largo (m) × pendiente (%) = 100 × el desnivel neto,
  así que 1.500 puntos eran «≥ 15 m» y 800, «≥ 8 m»: el mismo umbral que
  `subidaMinM` (20 / 15), que siempre mandaba.
- **Regla nueva, sin parámetro propio — el recorte**: del pie a la cima, la
  subida es la parte que MÁS GANA POR ENCIMA de la recta de `pendienteMinPct`
  (lo que sobra a cada lado se vuelve a mirar). Sin ella, cinco kilómetros de
  falso llano delante de un puerto lo dejaban en un 2 % de media y se perdía
  (test). Un primer intento con «donde 100 m ya suben al x %» fallaba con ±1 m
  de temblor en la altitud.
- La altitud es la de la **traza resumida** (un vértice cada ≤ 10 s), llevada a
  10 m y suavizada a 100 m con `perfilDeAltitud` de `altitud.ts` (no hay otro
  suavizado). El detalle no lee la serie para esto.
- **«Guardar» es un toque**: guarda ya, con un nombre de partida («Subida de
  1,8 km al 6,4 %»), busca en sus salidas y ENTONCES pide el nombre en una hoja
  (cerrarla lo deja como está). Nace con `tipo = 'subida'` aunque sus medidas no
  lleguen al umbral de `segmento.ts` (el de carrera es más bajo).
- **Una subida que ya es un segmento no se propone** (el diseño ponía su nombre
  en vez del botón). «Ya lo es» = un paso de ESA salida por un segmento suyo
  comparte con ella ≥ `SUBIDA_YA_GUARDADA.solapeMin` (0,6) del más largo de
  los dos. *(Medido el 20-nov y cambiado ese día, §9.9: ahora es «el paso
  cubre ≥ 0,6 DE LA SUBIDA».)* Se compara con lo que midió el detector, no las dos
  puertas a < 50 m: el pie de una subida detectada se mueve más que eso de una
  salida a otra. Consecuencias: si el detector no da paso en la propia salida
  (raro, §9.6) o el segmento está archivado y la salida es posterior, la subida
  se vuelve a proponer.
- Lo que la tabla enseña de cada subida (largo, %, m+) es lo de la forma que se
  guardaría (`formaDelSegmento`), no lo del perfil suavizado.

**Las tablas del detalle (§5.4).** A 375 px, el puesto («2 de 7») y las medidas
de la subida van bajo la primera celda; desde 768 son columnas. El puesto y el
«Mejor» solo cuentan los pasos `ok`; un paso dudoso o con parada no tiene
puesto. El atleta no ve aún los segmentos de su entrenador: sus pasos por ellos
no salen aquí (paso 3).

**Desde una ruta (§3.2).** Una ruta EN LÍNEA RECTA entre pueblos no deja crear
(no es un camino). La forma se corta de los puntos guardados de la ruta; sin
tiempo.

**Lo que se dejó, y por qué:**

- **`w_kg` sigue vacío.** El peso existe (`athletes.body_weight_kg`), pero es UN
  valor, sin fecha: no hay «el peso vigente ese día» que pide §4.1, y la
  búsqueda en el histórico pondría el de hoy a pasos de hace meses. Además el
  camino que más pasos escribe (la traída sin sesión) no ve el peso sin cambiar
  `icu_traida_segmentos` (migración a pegar), y `segmento_pasos_reemplazar` no
  reescribe un paso igual para añadírselo: quedaría a trozos. Ninguna pantalla
  del atleta lo enseña; donde hace falta es en «Por atleta» del entrenador
  (paso 3), que ya trae migración. *(Resuelto en el paso 3a de otra forma: el
  peso de cada día SÍ estaba, en la actividad, y los W/kg se derivan al leer:
  §9.8.)*
- **Un segmento de varias vueltas al mismo circuito: sin cambio en el
  detector.** Funciona (test nuevo, en las dos apps: tres vueltas a una pista,
  diez vueltas → 8 pasos), pero los pasos SE PISAN (vueltas 1-3, 2-4…): «Veces»
  y el puesto cuentan de más. Que no se pisen no es un cambio pequeño: hay que
  elegir cuáles se quedan, y cualquier elección puede dejar fuera el trozo del
  que se cortó (rompe «la salida de origen da siempre el paso que enseñaba la
  pantalla de crear»). Decisión del dueño. *(Decidida el 20-nov, «Sí, uno por
  vuelta», y hecha: §9.9.)*
- **`PARAMETROS_DE_DETECCION` no se han tocado**: no hay que repetir la medida
  de §9.6 por este paso.
- Del paso 2 del diseño quedan: las dos tablas en la app del entrenador, los
  atajos de subidas y vueltas dentro de la pantalla de crear (§3.1.5), la capa
  de segmentos en la pestaña Mapa, «Crear el de vuelta» y «Ancho».

**Arreglo de paso:** el ⋯ de cada ruta en `/rutas` se abría hacia arriba dentro
de una lista que recorta lo que se sale: en la primera fila el menú no se veía
(con 0 rutas en producción nadie lo había visto). `mis-rutas.module.css`,
`.listaConMenu`.

**Sin verificar:** nada contra la base (las lecturas nuevas y el archivado,
solo con la base de mentira de los tests); en un teléfono real; las subidas,
con salidas reales. Capturas en `entrenos-atleta/.qa-shots/segmentos-2/`
(Chromium sin pantalla a 375×812, 1024×1366 y 1366×1024, datos INVENTADOS,
ganchos temporales retirados).

### 9.8 Lo construido el 19-nov (paso 3a: el entrenador, y el atleta ve los de su entrenador)

En el árbol de trabajo de las dos apps, **sin commit**. La migración 22
(`20261119110000_segmentos_del_entrenador.sql`), **sin aplicar**. Fuera de este
paso: el histórico de TrainingPeaks (D4, lo estudia `REIMPORTAR-FIT-TP.md`), qué
hacer con los pasos que se pisan en un circuito y las clasificaciones.

| Pieza | Dónde |
|---|---|
| Migración 22 (solo crea: una función y UNA policy de lectura) | `supabase/migrations/20261119110000_segmentos_del_entrenador.sql`; copia `docs/entregables/aplicar-en-supabase/22-segmentos-del-entrenador.sql`; prueba en PGlite `lib/segmentos/migracion-segmentos-del-entrenador.test.ts` (8 pruebas). Ni un `drop` ni un `delete`: vale por el MCP |
| Lo que pasó a ser ESPEJO idéntico en las dos apps | `lib/segmentos/`: `cortar.ts` (+ `columnasDeLaForma` y `motivoDeLaForma`: la forma → las columnas de `segmentos`, una vez), `subidas.ts`, `en-la-actividad.ts`, `resumen.ts`, `perfil.ts`, `historico.ts` (la búsqueda por tandas, ahora por DUEÑO: `{ athleteId }` o `{ coachId }`), con sus tests. Y `lib/rutas/forma-de-la-ruta.ts` (ver «lo movido») |
| Solo en la app del entrenador | `lib/segmentos/por-atleta.ts` (puro: la tabla por atleta, los W/kg, el resumen de la lista), `del-entrenador-queries.ts` (solo lee), `del-entrenador-escritura.ts`, `fronteras.test.ts`; actions `app/(app)/athletes/segmentos/actions.ts` |
| Pantallas del entrenador | `/athletes/segmentos` (la lista), `/athletes/segmentos/nuevo` (elegir salida → los dos tiradores), `/athletes/segmentos/[id]` (la ficha: mapa, perfil y «Tiempos» de TODOS sus atletas, con filtro por atleta), la pestaña «Segmentos» de la ficha del atleta (`/athletes/[id]/segmentos`) y, en el detalle de una actividad, «Crear segmento» bajo el mapa y las tablas «Segmentos» y «Subidas». `components/segmentos/` |
| Nexo | `segmentos-queries.ts` lee también los del entrenador; «De tu entrenador» en la lista, en la ficha (sin ⋯) y en la tabla del detalle de una actividad; una línea en la guía |

**Dónde vive en la app del entrenador.** Cuelga de Atletas, como los grupos
(`/athletes/segmentos`): es trabajo con las mismas personas y la entrada
«Atletas» del lateral sigue marcada. Se entra por el botón «Segmentos» de la
cabecera de `/athletes`, por «Crear segmento» bajo el mapa de una actividad y
por la pestaña nueva de la ficha (la octava). No hay entrada nueva en el
lateral.

**Lo movido de `lib/rutas/` (un concepto, un sitio).** `cortar.ts` necesitaba
`forma-de-la-ruta.ts`, y esta dependía del horario de una ruta
(`paso-por-la-ruta.ts`, el modelo de velocidad con viento) solo para medir el
largo y el desnivel, y del lector de GPX solo por el tipo `PuntoDeRuta`. En vez
de llevar los tres ficheros a la app del entrenador, se dio la vuelta a la
dependencia: el punto (`PuntoDeRuta`), el remuestreo (`remuestrearRuta`) y sus
dos números (`REMUESTREO_DE_RUTA`: 25 m y 150 m) viven ahora en
`forma-de-la-ruta.ts`; el horario y el GPX (que se quedan solo en Nexo) los
toman de ahí. La misma cuenta y los mismos tests. En la app del entrenador
entra UN fichero de `lib/rutas/`. De paso, `resumen.ts` escribe el reloj con
`formatReloj` de `@/lib/format` en las dos apps (en Nexo es un alias de
`formatTimePrecise`: una sola cuenta).

**Cambios respecto al diseño, y por qué:**

- **`w_kg` NO se guarda: se deriva al leer.** El peso «de ese día» SÍ existe:
  intervals.icu lo manda en cada actividad y ya está guardado
  (`intervals_activities.datos->icu_weight`; medido en la base el 19-nov: 181
  de 184 actividades lo traen, 151 de las 153 de bici y carrera).
  `athletes.body_weight_kg` es un valor sin fecha y habría dado el peso de hoy
  a un paso de hace meses. Así que la tabla «Tiempos» del entrenador calcula
  W/kg = potencia del paso ÷ el peso de SU actividad (`wKgDe`, con un peso
  creíble de 30 a 200 kg), en una lectura aparte que, si falla, deja la tabla
  sin esa columna. Sin migración, sin tocar `icu_traida_segmentos` ni
  `segmento_pasos_reemplazar`, y sin el problema del paso «igual» que no se
  reescribe. **La columna `segmento_pasos.w_kg` se queda vacía a propósito**
  (nadie la lee ni la escribe); quitarla es un `drop` que tendría que pegar el
  dueño. En Nexo no se enseña.
- **El atleta ve un segmento de su entrenador solo si ya tiene algún tiempo en
  él.** D2 pide «sus tiempos en los segmentos de su entrenador»: uno por el
  que aún no ha pasado no tiene tiempos que enseñar, enseñarlo sería decirle
  adónde ir (§6.3) y además es la forma de una carretera cortada de la salida
  de OTRO atleta. La policy deja leer todos los de su entrenador; el filtro
  está en `segmentos-queries.ts` (lista y ficha).
- **Un segmento del entrenador se guarda SIN `origen_ref`.** Con la policy
  nueva sus atletas leen esa fila, y la actividad de la que se cortó es de uno
  de ellos. En la fila queda el trozo de terreno y el nombre que le pone el
  entrenador (test: ni el id del atleta ni el de la actividad están en lo
  guardado).
- **Las subidas SÍ se enseñan al entrenador** (`subidas.ts` pasa a ESPEJO): en
  el detalle de una actividad, «Subidas» con «Crear segmento»; y en la pantalla
  de crear, como atajos que ponen los dos tiradores (el §3.1.5 del diseño, que
  en Nexo sigue sin hacer). El enlace lleva `?subida=n` (su n.º en esa salida),
  no distancias. No hay «Guardar» de un toque: un segmento del entrenador mide
  a todos, y se le pone nombre antes.
- **La ficha vale para dos dueños.** `/athletes/segmentos/[id]` abre también
  el segmento de un ATLETA (la RLS ya se lo dejaba leer): los mismos dibujos,
  sus tiempos, sin ⋯. Es donde el entrenador ve «los suyos, solo lectura».
- **Sin clasificación.** La tabla por atleta se ordena por cualquier columna,
  pero la diferencia de cada paso es contra el mejor de ESE atleta y no hay
  puestos entre atletas. Solo la ve el entrenador.
- **`buscarEnHistorico` es UNA función para los dos dueños.** Con
  `{ coachId }` no filtra por atleta: la RLS ya deja ver al entrenador solo las
  trazas de los suyos, y cada paso se guarda con el atleta de su traza.
- **El deporte y el comienzo de una actividad se leen en UN sitio**
  (`leerActividadesParaMedir`, `al-llegar.ts`): cuando haya trazas de
  TrainingPeaks (`tp-…`), se añaden ahí. La parte de TP no está hecha.
  *(Hecha el 19-nov, con la reimportación de los .FIT: `REIMPORTAR-FIT-TP.md` §6.)*

**Sin verificar:**

- **Nada contra la base**: la migración 22, solo en PGlite; las lecturas y
  escrituras nuevas, con la base de mentira de los tests. En producción hay 0
  segmentos y 0 pasos (19-nov), así que ninguna pantalla se ha visto con datos
  de verdad.
- **Crear de verdad desde la pantalla** (guardar → buscar en las salidas →
  abrir la ficha): no se ha pulsado «Guardar» (escribe en la base). Los
  tiradores, las flechas y los atajos sí, en Chromium con pantalla táctil.
- **En un iPad real.** Las capturas (`docs/qa/capturas/segmentos-entrenador/`,
  1366×1024 y 1024×1366; `entrenos-atleta/.qa-shots/segmentos-3/`) son de
  Chromium sin pantalla, con datos INVENTADOS y ganchos temporales ya
  retirados. La cuenta de prueba no tiene actividades de intervals.icu: las
  tablas del detalle de una actividad se capturaron en una página temporal, no
  dentro de la página de verdad.
- **`lib/database.types.ts` no se regeneró**: `segmentos` y `segmento_pasos`
  no están en él y el código nuevo usa el cliente sin tipos de tabla (como
  `al-llegar.ts`).
- **«Traer actividades» con sesión** sigue sin medir al momento (lo recoge el
  cron), y el tope de 300 por entrenador sigue sin prueba en PGlite.
- Los W/kg dependen de que la actividad siga trayendo `icu_weight`; si
  intervals.icu deja de mandarlo, la columna no sale (no es un error).

### 9.9 Lo construido el 20-nov (dos cabos: las salidas de TrainingPeaks al elegir, y medir las subidas)

En el árbol de trabajo de las dos apps, **sin commit**. Sin migración. En
producción ese día: 175 trazas, todas de intervals.icu (4 atletas, desde el
27-jul-2026), **0 de TrainingPeaks** (la reimportación aún no se ha lanzado),
0 segmentos y 0 pasos.

| Pieza | Dónde |
|---|---|
| LA lista de «elegir una salida», para las dos fuentes | `leerSalidasConRecorrido` (`lib/segmentos/al-llegar.ts`, ESPEJO): las últimas actividades de CADA fuente → las que tienen traza → lo de cada una por `leerActividadesParaMedir` (que gana `distanciaM`). Una `tp-…` eclipsada no sale: sale su gemela de icu, aunque no estuviera entre las últimas de icu que se miraron. Solo lee |
| Quién la usa | Nexo: `leerActividadesConRecorrido` (`segmentos-queries.ts`; mira 200 de cada fuente, enseña 60). Entrenador: `leerSalidasParaCrear` (`del-entrenador-queries.ts`; 400 y 100). Ninguna de las dos lee ya `intervals_activities` |
| El id de una salida con traza | `esIdConTraza` (`lib/actividades/fusion.ts`, en las dos apps): `i…` o `tp-…`. Lo validan las dos pantallas de crear y sus dos actions |
| Medir las subidas | `lib/segmentos/subidas-medida.ts` (puro, con test; solo en la app del entrenador) y `scripts/medir-subidas.ts` (solo lee; solo imprime números) |
| «Subidas» con muchas filas | `subidasALaVista` y `SUBIDAS_A_LA_VISTA` = 5 (`lib/segmentos/en-la-actividad.ts`, ESPEJO) y `components/segmentos/filas-plegadas.tsx` en cada app (no es ESPEJO: cada una con sus estilos, la misma conducta) |

**Lo que estaba roto y nadie había visto (0 trazas `tp-…` en producción).** El
detalle de una salida que solo está en TrainingPeaks ofrecía «Crear segmento»
(y, en Nexo, «Guardar» de cada subida) con su id `tp-…`, pero la pantalla de
crear respondía 404 y la action lo rechazaba: las dos seguían validando con
`esIdIntervals`. La lectura del origen y la escritura ya aceptaban las dos
fuentes (`REIMPORTAR-FIT-TP.md` §6.4); faltaba la puerta. Ahora las cuatro
validan con `esIdConTraza`, y hay un test por action con un id `tp-…`.

**Las listas.** Sin columna nueva ni marca de fuente: una salida es una salida.
Dos del mismo día van por su hora (la de TrainingPeaks, la de su fichero). La
ventana es por fuente y por fecha: en un atleta con las dos, las de
TrainingPeaks anteriores a su alta en icu salen detrás de las de icu y solo
mientras quepan en el tope (60 en Nexo, 100 en la del entrenador); una más
antigua se sigue eligiendo desde su detalle. Coste: 2 consultas de ids, la de
trazas en trozos de 100 y la lectura única (antes, 2 consultas en Nexo y de 2
a 5 en la del entrenador).

**Los W/kg de un paso de TrainingPeaks se quedan vacíos, a propósito.** Mirado
en la base (20-nov): el único peso con fecha es `icu_weight` de cada actividad
de icu (183 de 186), y TrainingPeaks no trae ninguno —ni en las 45 claves de
`trainingpeaks_activities.datos` ni en `trainingpeaks_detalle`; no hay otra
columna de peso que `athletes.body_weight_kg`, sin fecha—. Un paso `tp-…` solo
existe cuando la sesión NO tiene gemela de icu con traza (si la tiene, el paso
es el de icu y ya lleva su peso), así que casi todos son de antes del
27-jul-2026: ponerles el peso de hoy sería lo que §9.8 descartó. Queda fuera,
dicho: una sesión con gemela de icu SIN traza tendría peso en la gemela y no se
usa (caso de paso: la traza de icu llega con la traída siguiente y el paso
cambia de fuente). `pesosDe` ya no pregunta a icu por ids `tp-…`. Si algún día
se quiere, el dato tendría que entrar por la importación (TrainingPeaks
exporta aparte sus métricas diarias; la importación no las lee, y no se ha
mirado si ese fichero trae el peso de estos atletas).

**Medir las subidas (lo que §9.7 dejó sin verificar).** El script recorre
TODAS las trazas guardadas (las dos fuentes, cada salida una vez) y, por
deporte, imprime: (1) subidas por salida —reparto, salidas con 0, máximo,
cuántas chocan con el tope—; (2) largo, pendiente, desnivel y duración en
percentiles; (3) qué parte queda pegada a los mínimos (corta < 1,5 × el largo
mínimo, tendida a < 1 punto de la pendiente mínima, poco desnivel < 1,5 × el
mínimo: `CERCA_DEL_UMBRAL`); (4) cuántas se enseñan con una pendiente o un
largo por debajo del mínimo (la tabla pinta las medidas de la forma, no las del
perfil suavizado) y cuántas detectadas no se pueden proponer; (5) cuántas
saldrían cambiando UN umbral cada vez; (6) la misma subida otro día; (7) los ms
por traza de lo que hace la pantalla.

El punto 6 es la medida de `solapeMin`: cada subida de unas salidas de
referencia se convierte en segmento en memoria y se busca con el detector de
PASOS en las demás salidas de ese atleta y deporte (la geometría decide que es
el mismo sitio, nunca el parecido de dos perfiles). Por cada paso de otro día:
la subida que el detector ve ESE día ahí TAPA la guardada (solape ≥ 0,6: no se
vuelve a proponer), coincide menos (SE VOLVERÍA A PROPONER, el fallo que
importa) o no hay ninguna; cuánto se mueven su pie y su cima (m); qué parte
tendría las dos puertas a < 50 m (la regla del diseño que se cambió por el
solape, §9.7); y qué parte quedaría tapada con cada `solapeMin` de 0,3 a 0,9.
El solape del script es LA cuenta de `subidasPropuestas` (hay un test que lo
ata).

```
npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/medir-subidas.ts
```

Solo lee; con las 175 trazas de hoy tarda segundos. `--athlete=<uuid>`,
`--referencias=N` (60) y `--minutos=N` (4, por deporte) lo acotan cuando
entren las ~3.600 de TrainingPeaks.

**RESULTADO (20-nov-2026, lo lanzó el dueño).** 175 trazas, 154 de bici o
carrera al aire libre, 4 atletas, del 27-jul al 19-nov; todas de intervals.icu.

| | Bici (76 salidas) | Carrera (78 salidas) |
|---|---|---|
| Subidas | 238 · 5,7 por cada 100 km | 15 · 1,9 por cada 100 km |
| Por salida | p50 2 · p75 4 · p90 7 · máx 12 · 10,5 % sin ninguna · ninguna llega al tope de 20 | el 84,6 % sin ninguna · máx 4 |
| Largo | p50 830 m · p90 2,39 km · máx 11,4 km | p50 610 m · máx 850 m |
| Pendiente | p50 4,9 % · p90 6,8 % | p50 6,0 % |
| Desnivel | p50 41 m · p90 154 m · máx 912 m | p50 38 m · máx 50 m |
| Pegadas al umbral | cortas (< 750 m) 40,8 % · tendidas (< 4 %) 13,4 % · poco desnivel (< 30 m) 18,1 % · alguna de las tres 51,7 % | 20,0 % · 13,3 % · 13,3 % · 33,3 % |
| Enseñadas por debajo del mínimo | pendiente 0 · largo 1 de 238 | 0 |
| Lo que tarda la pantalla | 1,0 ms de mediana por traza · máx 9,6 | 0,2 ms |

Con otro umbral (bici, uno cambiado cada vez; subidas y salidas sin ninguna):
`subidaMinM` 30 → 192 y 18,4 % · 40 → 129 y 31,6 %; `largoMinM` 800 → 125 y
31,6 % · 1.000 → 79 y 51,3 %; `pendienteMinPct` 4 → 165 y 22,4 % · 5 → 89 y
40,8 %; `cierreM` y `cierrePct` no mueven nada (238 → 238 / 237).

**`UMBRALES_DE_SUBIDA` no se cambian**: están medidos, no recalibrados. Con
esas cifras se le pregunta al entrenador (la mitad de las propuestas de bici va
pegada a algún mínimo, pero subir cualquiera deja sin ninguna a entre el 18 y
el 51 % de las salidas). Carrera se queda como está.

**La misma subida otro día (bici, 491 pasos de otros días por 77 subidas).**
Con la regla de la app (0,6 sobre el más largo): la subida de ese día TAPA la
guardada en el 80,7 %, **se volvería a proponer en el 15,3 %** y ese día no
sale ninguna en el 4,1 %; nunca sale partida en dos. El pie se mueve poco (p50
17 m, p90 68 m); la cima, mucho algunos días (p50 25 m, p75 74 m, **p90
1.542 m**, máx 6,8 km). Bajar `solapeMin` casi no arregla nada (0,3 → 87,6 %):
no es el valor, es sobre qué se mide. La regla de las dos puertas a < 50 m que
proponía el diseño habría tapado solo el 65,2 %. En carrera (40 pasos, 5
subidas) el 70 % de los días el detector no ve subida ahí y nunca se vuelve a
proponer (solape mínimo 0,92). En 7 de 111 subidas de bici (y 1 de 15 de
carrera) la propia salida no da UN paso tapado por ella (la versión siguiente
del script dice si es por dos pasadas, ninguna o una sin tapar).

**La regla de «ya es un segmento» cambió el 20-nov (decisión tras la segunda
medida).** Antes una subida no se proponía si compartía ≥ 0,6 del MÁS LARGO de
los dos (ella y el paso): exigía que fueran casi el mismo trozo. Ahora, si un
paso ya medido **cubre ≥ 0,6 DE LA SUBIDA** (`subidasPropuestas`: una línea, la
duración del paso sale del `Math.max`; ESPEJO, igual en las dos apps). Lo
medido sobre los mismos 491 pasos de bici, con las tres reglas que el script
sigue imprimiendo (`REGLAS_DE_YA_GUARDADA`; `REGLA_DE_LA_APP` dice cuál es):

| Regla | Tapada / se propone / sin subida ese día (solapeMin 0,6) | De 0,5 a 0,8, tapada |
|---|---|---|
| `elMasLargo` (la de antes) | 80,7 % / 15,3 % / 4,1 % | 84,1 → 76,2 % |
| **`laPropuesta` (la de la app)** | **81,5 % / 14,5 % / 4,1 %** | 84,9 → 77,6 % |
| `elMasCorto` (descartada) | 95,9 % / 0,0 % / 4,1 % | 95,9 % siempre |

- Con la de antes se proponían 75 subidas: **4 eran un trozo de una ya
  guardada** (duraban de 0,04 a 0,48 veces el paso) y **71 CONTENÍAN la
  guardada** (de 1,67 a 15 veces el paso; p50 3,37). Ninguna desplazada ni
  vecina.
- El «15 % que se vuelve a proponer» no era un fallo: casi todo es el puerto
  entero cuando lo guardado es una rampa suya, otro segmento que es correcto
  ofrecer. Los únicos duplicados de verdad eran los 4 trozos, y `laPropuesta`
  quita exactamente esos: con ella quedan las 71, el 100 % conteniendo la
  guardada. El 14,5 % que queda es eso.
- `elMasCorto` taparía también esos 71 puertos (0 % propuestos): con una rampa
  guardada, su puerto no se ofrecería nunca. Descartada.
- A cambio de la regla nueva: una rampa suelta dentro de un puerto ya guardado
  deja de proponerse (se puede crear a mano).
- Las 7 subidas de bici (y 1 de carrera) cuya propia salida no daba «un paso
  tapado por ella» son, todas, salidas que pasaron dos o más veces por la
  subida; ninguna sin paso.
- Tests de la regla adoptada (`en-la-actividad.test.ts`, en las dos apps): un
  trozo de una subida ya guardada no se propone; una subida larga que contiene
  una rampa guardada sí. Y uno que ata lo que mide el script con lo que hace
  la pantalla (`subidas-medida.test.ts`).

`SUBIDA_YA_GUARDADA.solapeMin` sigue en 0,6 (configurable; moverlo de 0,5 a 0,8
cambia lo tapado del 84,9 al 77,6 %). En carrera nada cambia: nunca se volvía a
proponer.

**Uno por vuelta (decisión del dueño, 20-nov-2026: «Sí, uno por vuelta»).** En
un circuito recorrido varias veces, los pasos de UNA salida por un segmento ya
no se pisan. El detector (`detectar.ts`, ESPEJO, el 8 de su cabecera) saca los
mismos candidatos que antes y se queda, en orden de tiempo, con cada uno que
empieza donde acabó el anterior o después (holgura: la tolerancia del
segmento, porque en un circuito el fin de una vuelta y el inicio de la
siguiente son el mismo cruce). Diez vueltas a una pista y un segmento de tres:
**3 pasos (1-3, 4-6, 7-9), antes 8**. Se eligió así porque es determinista, no
depende de ningún umbral nuevo y es el que más pasos deja.

- **El trozo del que se cortó se queda siempre.** Sin más, esa regla lo perdía
  (cortado de las vueltas 3-5, la regla da 1-3, 4-6…). Así que el segmento
  guarda DE DÓNDE se cortó: `origen_ref` pasa de «i123» a «i123@1000» (el metro
  de la salida en el que empieza el trozo; `referenciaDelCorte` y
  `corteDeLaReferencia` en `segmento.ts`, ESPEJO). Sin migración: la columna
  ya existía, nadie la leía y admite 64 letras. Al medir ESA salida
  (`pasosDeLaActividad`), el detector recibe el metro (`anclaM`): el candidato
  que empieza ahí se queda y los demás se eligen alrededor sin pisarlo (en la
  pista: 3-5 y 6-8). Los que se quedan fuera llevan `se_pisa` en
  `explicarPasos`.
- **Sin corte conocido, la regla sola**: los segmentos de una ruta (no hay
  salida de origen), los del entrenador (guardan `origen_ref` vacío a
  propósito: la salida es de un atleta) y los guardados antes de esto. En un
  segmento del entrenador de varias vueltas, el paso exacto que enseñaba la
  pantalla de crear puede no salir (sale el de las mismas vueltas empezando
  por la primera).
- **Lo guardado se pone al día solo**: `segmento_pasos_reemplazar` sustituye
  TODOS los pasos de (segmento, actividad) cada vez que se mide, así que los
  pasos que se pisaban desaparecen en la siguiente medida de esa salida
  («Buscar otra vez», o la llegada de la actividad). En producción hay 0
  segmentos (20-nov): no hay filas que tocar.
- **Los scripts** (`medir-segmentos.ts`, `medir-reimportacion-fit.ts`,
  `medir-subidas.ts`) pasan el ancla al medir el trozo en su propia salida,
  como la app. `PARAMETROS_DE_DETECCION` no cambian; la selección sí: las
  cifras de §9.6 y de §9.9 (punto 6) se sacaron con la de antes.
- Tests (las dos apps): diez vueltas → 3 pasos sin pisarse; con el ancla el
  corte se queda; un ancla que no casa o que cae en la primera vuelta no
  cambia nada; `explicarPasos` marca 5 `se_pisa`; `origen_ref` se escribe y se
  lee; solo la salida de origen recibe el ancla.

**«Subidas» con muchas filas (decisión del 20-nov).** Hasta 12 propuestas en
una salida es ruido: la tabla enseña las 5 que más suben (en el orden en que se
subieron) y pliega el resto tras UN control, «Ver las N» (abierta, «Ver
menos»), sin más texto. El título sigue diciendo cuántas son. Con 6 se ven las
6: plegar una sola fila tras un control no ahorra nada. Igual en Nexo y en la
app del entrenador.

**Sin verificar:**

- **Las listas con trazas `tp-…` de verdad**: no hay ninguna en producción;
  solo con la base de mentira de los tests. Tampoco en un navegador (no han
  cambiado de aspecto: mismas columnas).
- **Crear de verdad desde una salida de TrainingPeaks** (la pantalla y
  «Guardar»): los tests cubren las dos actions y las lecturas; nadie lo ha
  pulsado.
- **La regla nueva de «ya es un segmento»** está medida sobre las trazas
  reales con el script (segmentos en memoria), no vista en la app: en
  producción hay 0 segmentos guardados.
- **«Ver las N»** se ha visto en Chromium con datos INVENTADOS en una página
  temporal ya retirada (Nexo a 375×812 y 1024×1366; entrenador a 1366×1024 y
  1024×1366), no dentro del detalle de una actividad de verdad ni en un
  teléfono o un iPad.
- El tiempo del script con ~3.600 trazas es una estimación (con 175, segundos).
- El coste de las listas con las dos fuentes (más consultas que antes) no se
  ha medido contra la base.
