# Alternativa a Open-Meteo: gratis, legal y para uso comercial

28-nov-2026 · las dos apps (`entrenos-online` y Nexo, `entrenos-atleta`) · sin código: es una propuesta.

**El problema.** El plan gratuito de Open-Meteo es **solo para uso no comercial**: *«You may only use the free API services for non-commercial purposes»*, y pone como ejemplo de uso comercial una app con suscripciones ([terms](https://open-meteo.com/en/terms), 28-nov-2026). Hoy el código usa la API de pago si existe `OPEN_METEO_API_KEY` y, si no, la gratuita. **No he podido comprobar si esa clave está puesta en Vercel**: la sesión del CLI pertenece a otro equipo de Vercel. Es el punto T-02 de `docs/legal/AUDITORIA-CUMPLIMIENTO-2026-11-10.md`. Si la clave no está, producción usa hoy el plan no comercial.

**El resumen.**

- La **previsión** pasa a **MET Norway**: gratis, comercial, mundial y sin clave.
- La **búsqueda de municipios** pasa a **CartoCiudad (IGN)** en España y a **Nominatim** fuera.
- El **clima de una actividad pasada** no tiene un sustituto gratis igual de bueno; ahí hay que decidir.
- **AEMET** se suma después, cuando llegue su clave, para la probabilidad de lluvia y las rachas en España.

---

## 1. Inventario de Open-Meteo

Lo encontrado con `git grep -n -i "open-meteo\|openmeteo\|claveOpenMeteo\|OPEN_METEO"` en los dos repos. Todo está en `main`, que es lo que despliega Vercel. Los ficheros `lib/meteo/open-meteo.ts`, `historico.ts`, `tipos.ts` y `wbgt.ts` son **espejos idénticos** en las dos apps (lo he comprobado con `diff`; solo cambia la línea 1).

### 1.1 Las llamadas

| # | App | Fichero (quién llama) | Para qué | API de Open-Meteo | Variables | Horizonte | Caché hoy | ¿Producción? |
|---|---|---|---|---|---|---|---|---|
| 1 | las dos | `lib/meteo/open-meteo.ts` `obtenerPrevisionHoraria` | Previsión por horas desde ahora | `/v1/forecast` (`customer-api` si hay clave) | 14 horarias: `temperature_2m, relative_humidity_2m, dew_point_2m, wind_speed_10m, wind_direction_10m, wind_gusts_10m, shortwave_radiation, direct_radiation, diffuse_radiation, surface_pressure, cloud_cover, precipitation, precipitation_probability, weather_code`; `models=best_match`; UTC | 24 h por defecto, tope 16 días | `revalidate` 1 h | sí |
| 2 | las dos | `open-meteo.ts` `obtenerCondicionEn` | La condición en UN instante (calor de la sesión, viento de los bucles) | `/v1/forecast` con `past_hours`/`forecast_hours` | las 14 | −92 días … +16 días | 1 h (la URL cambia cada hora) | sí |
| 3 | entrenador | `app/api/cron/grupo` (06:00) y `grupo-vispera` (18:00) → `lib/grupo-chat/cron-chat.ts` | Aviso de tiempo adverso en las citas al aire libre | #1 | las 14 | **54 h** | 1 h | sí (crons en `vercel.json`) |
| 4 | entrenador | `lib/preparacion-carrera/prevision-de-la-sede.ts` ← `regenerar-d7.ts` ← cron `preparar-carrera` (05:15) | Previsión de la sede en la **D-7**: temperatura máxima y mínima, humedad, viento y **WBGT máximo** de la ventana de carrera | #1 | las 14 | hasta 16 días (la D-7 pide unas 7 × 24 + 6 h) | 1 h | sí (el cron corre; el formulario público está apagado) |
| 5 | entrenador | `scripts/guia-carrera/generar.ts` + `lib/preparacion-carrera/guia-carrera.ts` (`DIAS_DE_PREVISION = 16`) | Guía de carrera en PDF: previsión si faltan ≤16 días | #4 | las 14 | 16 días | — | script local. Sin clave pone «Prueba interna · no repartir» |
| 6 | Nexo | `lib/meteo/prevision-del-dia.ts` (`urlDeVariosSitios`, `pedir`) ← `tiempo-del-dia.ts` ← cabecera, Hoy, «El tiempo», semana, sesión, comparativa (≤4 sitios), hoja de la cita del grupo | **Previsión de 7 días por horas** (lluvia por horas, icono, curva, mejor hora, cielo) | `/v1/forecast` con **varias coordenadas en una llamada** y `daily=sunrise,sunset` | las 14 + `is_day`; diaria `sunrise, sunset` | **7 días** (de ayer a hoy + 6) | `revalidate` 30 min, por coordenada a 2 decimales y día | sí |
| 7 | Nexo | `lib/meteo/prevision-de-la-ruta.ts` + `rejilla-de-la-ruta.ts` ← `/rutas/[id]`, `/rutas/comparar` | El tiempo a lo largo de una ruta (viento de cara, lluvia por tramo, hora de salida) | #6 con **hasta 40 puntos** (`REJILLA.maxPuntos`) en una llamada | igual que #6 | 7 días | 30 min | sí |
| 8 | Nexo | `components/hoy/ajuste-calor-actions.ts` | WBGT de la sesión de hoy → ajuste de ritmo | #2 | las 14 | hoy | 1 h | sí |
| 9 | Nexo | `app/(app)/donde-entrenar/acciones-rutas.ts` | Viento de ahora para elegir el sentido de los bucles | #2 | viento | ahora | 1 h | sí |
| 10 | las dos | `lib/meteo/historico.ts` ← `lib/actividades/clima-queries.ts` ← detalle de la actividad | **Clima de una actividad pasada** (temperatura, humedad, viento, nubes y WBGT), **guardado** en `actividad_clima` | ≤90 días: `/v1/forecast` con `start_date/end_date`; >90 días: `archive-api /v1/archive` (**plan Professional**) | 11 (las de #1 sin las tres de lluvia) | cualquier fecha pasada | se guarda en la base | sí |
| 11 | entrenador | `lib/meteo/geocoding.ts` ← `buscarMunicipioAction` ← `components/grupos/chat/editor-de-cita.tsx` | Buscar el **municipio** de una cita (España) | `geocoding-api /v1/search` | `name, count=8, language=es, countryCode=ES` | — | 24 h | sí |
| 12 | Nexo | `lib/meteo/localidad.ts` `buscarLocalidades` ← `components/meteo/sitios-actions.ts` ← `buscador-de-sitios.tsx` (Ajustes y «El tiempo») | Buscar los **sitios del tiempo** del atleta (España) | geocoding, como #11 (el mismo contrato duplicado: deuda ya anotada en la cabecera de `geocoding.ts`) | igual que #11 | — | 24 h | sí |
| 13 | entrenador | `lib/preparacion-carrera/coordenadas.ts` + `scripts/importar-catalogo-carreras.ts` | Coordenadas de las sedes del catálogo (mundo) | geocoding **solo con la clave**; sin ella, **Nominatim** (lo de por defecto) | — | — | carga puntual | script |
| 14 | las dos | ~12 pantallas (`ATRIBUCION_OPEN_METEO_ENLACE`, más `href="https://open-meteo.com/"` escrito a mano en `detalle-del-recorrido.tsx`) | Atribución CC BY 4.0 | — | — | — | — | sí |

**Lo que NO es Open-Meteo y se queda como está:**

- El **clima típico** de las carreras: el `clima_tipico` del catálogo sale de las webs oficiales de cada carrera (`docs/specs/preparar-carrera/datos/*.json`).
- La **luz de la carrera**: `lib/preparacion-carrera/luz.ts` la calcula con la NOAA, sin API.
- El **municipio desde el GPS**: `municipioDe` lo saca de Overpass.
- Las migraciones de agosto que nombran Open-Meteo son historia: Strava ya no está.

**Los búsquedas de sitios y municipios no autocompletan**: buscan al pulsar Enter o el botón, con un mínimo de 2 letras. Eso importa para la política de Nominatim (§2.3).

### 1.2 Volumen estimado (la base de los costes)

Supuestos de hoy («1×»): unas pocas decenas de atletas, que redondeo a **40 activos al día**. Les supongo unos **30 sitios distintos** en uso (1–2 sitios por atleta, compartidos por pueblo), **10 vistas de ruta al día**, unas **10 citas al aire libre** en los crons, **≤5 D-7** y **~40 actividades nuevas al día**. La caché que propongo es la del §4.3: 3 h por coordenada, y la condición de un instante se saca de la serie ya cacheada.

| Uso | Proveedor de un punto por petición (MET, WeatherAPI, OpenWeather) | Open-Meteo (cuenta 1 llamada por punto; ×1,6 por pedir 16 variables) |
|---|---|---|
| Previsión de 7 días por sitio (#6): 30 coordenadas × 8 refrescos de 3 h | 240 | 384 |
| Rutas (#7): 10 vistas × 40 puntos, la mitad ya en caché | 200 | 640 (hoy no se aprovecha la caché entre rutas) |
| Ajuste de calor y bucles (#8, #9) | 0–10 (salen de la misma serie) | 90 |
| Crons del grupo y D-7 (#3, #4, #5) | 16 | 16 |
| Clima de actividades (#10) | 40 | 40 |
| Geocoding (#11–13) | 5 | 5 |
| **Total al día** | **≈ 500** | **≈ 1.180** |
| **Total al mes (1×)** | **≈ 15.000** | **≈ 35.000** |
| **10× (≈ 400 atletas)** | **≈ 5.000/día ≈ 150.000/mes** | **≈ 350.000/mes** |

Son órdenes de magnitud, no una medición: no hay registro de las llamadas. Si se elige una opción de pago con cupo, primero habría que instrumentarlas una semana.

---

## 2. Las alternativas, con sus condiciones de hoy

Todas comprobadas el **28-nov-2026** en las URL que se citan.

### 2.1 Previsión: la comparativa

| Proveedor | ¿Comercial gratis? | Licencia y atribución | Cobertura | Horizonte · paso | Variables para el WBGT | Lluvia | Límites | Clave | Estabilidad |
|---|---|---|---|---|---|---|---|---|---|
| **MET Norway** Locationforecast 2.0 | **Sí.** *«Data produced by us is free to use»*; la única excepción son las entregas a medida o los datos de socios ([licensing](https://www.met.no/en/free-meteorological-data/Licensing-and-crediting)) | NLOD 2.0 + **CC BY 4.0**. Atribución: *«Data from MET Norway»* + enlace ([License](https://api.met.no/doc/License)). No se puede aparentar ser Yr ni MET | **Mundial** (más fina en los países nórdicos) | **9,5 días.** Lo medí con una petición real a Madrid (40,42, −3,70) a las 11:56 UTC: **61 pasos horarios (~60 h) y después 28 pasos de 6 h** hasta el 8-dic 00:00 ([doc](https://api.met.no/weatherapi/locationforecast/2.0/documentation)) | Temperatura, humedad relativa, punto de rocío, viento a 10 m (m/s) y dirección, nubosidad total, baja, media y alta, presión a nivel del mar, niebla, UV con cielo despejado y la **altitud del punto** en `geometry`. **Sin radiación solar**. En Madrid **no vienen las rachas**: según el [modelo de datos](https://docs.api.met.no/doc/locationforecast/datamodel), fuera de los países nórdicos no hay rachas | `precipitation_amount` por hora (60 h) y por 6 h. **Sin probabilidad** fuera de los países nórdicos (en Madrid no venía). Icono con `symbol_code` | **≤20 peticiones/s** por aplicación; más pide acuerdo; 429 si se pasa ([TOS](https://api.met.no/doc/TermsOfService)) | **No.** Pide un **User-Agent identificable con contacto** (web o correo) y como mucho 4 decimales | Sin SLA; las versiones viejas avisan con un 203. Es una agencia pública con la API estable desde 2020 |
| **AEMET OpenData** | **Sí.** *«para fines comerciales y no comerciales»*, *«cesión gratuita y no exclusiva»* ([nota legal](https://www.aemet.es/es/nota_legal)) | Ley 37/2007 (modificada por la 18/2015) y RD 1495/2011. Atribución: con datos tal cual, *«© AEMET»*; con valor añadido, *«Fuente: AEMET»*. No se puede insinuar que AEMET patrocina | **Solo España**, **por municipio** (código INE), no por coordenada | Por horas hasta **48 h** desde la pasada del modelo (00, 06, 12, 18 UTC) y diaria a **7 días** en tramos de 6, 12 o 24 h ([ayuda de la predicción por municipios](https://www.aemet.es/es/eltiempo/prediccion/municipios/ayuda)) | Temperatura, sensación térmica, humedad, viento y **racha**, estado del cielo e índice UV máximo (diario). **Sin radiación ni presión ni punto de rocío** (este se calcula) | Precipitación y nieve por hora, **probabilidad de precipitación y de tormenta** | **40 peticiones/min por clave**, más un límite global ([FAQ v1.4 §3.5](https://opendata.aemet.es/centrodedescargas/docs/FAQs220424.pdf)) | **Sí, gratis** (se pide con un correo; [info](https://opendata.aemet.es/centrodedescargas/info)) | Acceso en dos pasos (la respuesta trae una URL `datos`); terceros anotan cortes intermitentes y 429. Las salidas del modelo HARMONIE **no son datos abiertos** (FAQ §4.3) |
| **ECMWF Open Data** | **Sí**, CC BY 4.0 + sus condiciones ([open data](https://www.ecmwf.int/en/forecasts/datasets/open-data)) | CC BY 4.0 | Mundial, 0,25° (y 0,1° del IFS desde el 20-oct-2026) | IFS: **de 3 en 3 h** hasta 144 h y de 6 en 6 h hasta 360 h. **Nada horario** | Todo, incluida la **radiación de onda corta** (`ssrd`), rachas, punto de rocío y presión | Precipitación total; la probabilidad requiere el ensemble | 500–2.000 conexiones simultáneas | No | **Ficheros GRIB2** de las últimas ~12 pasadas (2–3 días). Habría que construir la ingesta, el decodificado y el servicio: es **rehacer Open-Meteo**. Si se quiere ECMWF, el camino es el servidor propio de Open-Meteo |
| **DWD / Bright Sky** | Sí: Bright Sky es *«free-to-use for all purposes»* y el DWD publica en CC BY 4.0 ([brightsky.dev](https://brightsky.dev/); [condiciones del DWD](https://opendata.dwd.de/climate_environment/CDC/Terms_of_use.pdf)) | CC BY 4.0, *«Quelle: Deutscher Wetterdienst»* | Alemania. MOSMIX tiene ~5.000 estaciones en el mundo (dato de terceros), pero **por estación, no por punto** | ~10 días, por horas | Incluye radiación | Probabilidad incluida | Sin cifra publicada | No | **No sirve para España**: descartado |
| **OpenWeather** | **Sí**: *«Can I use OpenWeather's APIs commercially? Yes»* ([FAQ](https://openweathermap.org/faq)) | **ODbL** y atribución visible obligatoria del plan Free al Professional: *«Weather data © OpenWeather»* + enlace ([full-price](https://openweathermap.org/full-price)) | Mundial | **Free**: solo la previsión **de 3 en 3 h a 5 días**. **One Call**: 48 h por horas y 8 días por días ([one-call-3](https://openweathermap.org/api/one-call-3)) | Temperatura, humedad, punto de rocío (One Call), viento, **racha**, nubes, presión y UV. **Sin radiación** | `pop` (probabilidad) y `rain` | Free: 60/min y 1 M/mes. One Call: **1.000/día gratis** y después 0,0014 €/llamada | Sí | Comercial y estable. La ODbL obliga a **compartir con la misma licencia** una base derivada pública (cuidado con guardar el clima de cada actividad) |
| **WeatherAPI.com** | **Sí**: *«free for commercial use»* ([pricing](https://www.weatherapi.com/pricing.aspx)) | Privativa. Hay que nombrar a WeatherAPI.com con su nombre o su logo ([terms](https://www.weatherapi.com/terms.aspx)) | Mundial | **Free: 3 días** por horas | Todo menos la radiación: `short_rad`, `diff_rad` y `dni` son **solo de pago** ([forecast-api](https://www.weatherapi.com/docs/forecast-api/)) | `chance_of_rain` y `precip_mm` por hora | **100.000/mes** en Free | Sí | Previsiones en caché como mucho 24 h. **Prohíbe guardar los datos más allá de la suscripción**, lo que choca con `actividad_clima`. Una clave por aplicación |
| **Tomorrow.io** | **No**: *«If you're building a commercial solution… contact sales»* ([límites del plan Free](https://support.tomorrow.io/hc/en-us/articles/20273728362644-Free-API-Plan-Rate-Limits)) | Privativa | Mundial | 14 días | Completas | Sí | 500/día, 25/h, 3/s | Sí | Descartado: el plan gratis no es comercial |
| **Meteosource** | **No**: *«The Free/Trial subscriptions are only available for non-commercial use»* ([FAQ](https://www.meteosource.com/faq)) | Privativa, con crédito visible | Mundial | Free: ~7 días por días y ~1 día por horas (la tabla de [pricing](https://www.meteosource.com/pricing) no rotula las columnas) | — | — | 400/día | Sí | Descartado como gratis |
| **Open-Meteo en un servidor propio** | **Sí**: *«Self-hosting is available for non-commercial and commercial use»* ([getting-started](https://github.com/open-meteo/open-meteo/blob/main/docs/getting-started.md)) | Código **AGPL-3.0**: si no se modifica, no obliga a nada más. Datos CC BY 4.0, la misma atribución de hoy | Mundial: los modelos que se sincronicen (ECMWF IFS, DWD ICON, Météo-France…) del bucket `s3://openmeteo` ([open-data](https://github.com/open-meteo/open-data)) | **El mismo de hoy**: por horas, 16 días | **Las mismas 14 variables**, radiación incluida | Cantidad sí. **La probabilidad no**: sale de los *ensembles* (*«always derived from ensemble models»*, [docs](https://open-meteo.com/en/docs)), y estos **no se publican en AWS** | Los que ponga el propio servidor | No | **No cabe en Vercel**: pide ≥8 GB de RAM (mejor 16), ≥100 GB de NVMe y un proceso permanente que sincroniza cada ~2 min. Además da **ERA5** (histórico desde 1940, con 5–7 días de retraso) |

### 2.2 El coste de cada opción de pago

Lo ha pedido el dueño para comparar; la prioridad sigue siendo lo gratis. Precios del **28-nov-2026**. El volumen es el del §1.2.

| Proveedor | Plan comercial más barato | Precio al mes | Qué incluye | Coste con nuestro uso (1×) | Coste con 10× |
|---|---|---|---|---|---|
| MET Norway | — (gratis) | **0 €** | ≤20 peticiones/s | **0 €** | **0 €** |
| AEMET OpenData | — (gratis, con clave) | **0 €** | 40 peticiones/min por clave | **0 €** | **0 €** (2–3 claves si hiciera falta) |
| **Open-Meteo API Standard** | Standard | **29 €** (visto en la tabla de Stripe de [pricing](https://open-meteo.com/en/pricing)) | 1 M llamadas al mes; previsión y geocoding; **sin histórico** | **29 €** | **29 €** (350 k < 1 M) |
| Open-Meteo API Professional | Professional (hace falta para `archive-api`: el clima de actividades de hace más de 92 días) | **99 €** | 5 M llamadas; histórico, clima y *ensembles* | 99 € | 99 € |
| Open-Meteo propio en **Oracle Always Free** | Ampere A1: 2 OCPU, 12 GB, 200 GB, 10 TB de salida ([Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)) | **0 €** | Lo que aguante la máquina | **0 €** | **0 €** (no depende del volumen) |
| Open-Meteo propio en **Hetzner** | CPX32: 4 vCPU, 8 GB, 160 GB NVMe, 20 TB. CPX42 (16 GB, lo recomendado): 8 vCPU, 320 GB ([regular-performance](https://www.hetzner.com/cloud/regular-performance/)) | CPX32: **30,49 €** (Helsinki) o 35,99 € (Alemania), **sin IVA** → ≈ 37–44 € con IVA. CPX42: 59,49–69,99 € sin IVA | Ilimitado dentro de la máquina | ≈ 37–44 € | ≈ 37–44 € (o CPX42, ≈ 72–85 €) |
| OpenWeather | Free (comercial con atribución) · One Call de pago por llamada · **Developer** si se quiere la previsión de 4 días por horas | Free 0 € · One Call 1.000/día gratis y luego 0,0014 €/llamada · Startup 35 € (**sin** la de 4 días por horas) · Developer **160 €** | Free: 1 M/mes, de 3 en 3 h, 5 días | **0 €** (≈500/día cabe en las 1.000 de One Call) | One Call: ≈ 5.000/día → 4.000 × 0,0014 € ≈ **168 €/mes**. Con Free (3 h, 5 días): 0 € |
| WeatherAPI | Free (comercial) · **Starter** | Free 0 $ · **Starter 7 $** (3 M/mes, 7 días; la radiación es de pago) · Pro+ 25 $ (histórico de 365 días) | — | 0 $ con 3 días; **7 $** para tener 7 días | **7 $** (150 k > 100 k gratis) |
| Tomorrow.io | Solo bajo presupuesto de ventas | **Sin precio público** (*«contact sales»*, [pricing overview](https://support.tomorrow.io/hc/en-us/articles/23554984091156-Tomorrow-io-Pricing-Overview)) | — | ? | ? |
| Meteosource | Startup | **9 $** (cupo de 10.000/día, el más bajo); Standard 29 $ ([pricing](https://www.meteosource.com/pricing)) | Horizonte por horas por confirmar | 9 $ | 9 $ (5.000/día < 10.000) |

Notas sobre el coste:

- Los precios de Hetzner son sin IVA. El de Open-Meteo es el que muestra su tabla de Stripe, que no dice si lleva IVA.
- **El servidor propio cuesta además horas de mantenimiento**: el sistema, la sincronización, las copias y vigilar que siga vivo. Oracle Always Free es gratis, pero:
  - Oracle puede **reclamar instancias inactivas**, aunque esta no lo estaría porque sincroniza sin parar;
  - no tiene SLA;
  - el alta la hace el dueño, y Oracle suele pedir una tarjeta para verificar la identidad (no lo he comprobado y no me he registrado).

### 2.3 Búsqueda de localidades (geocoding)

| Servicio | ¿Comercial gratis? | Licencia y atribución | Cobertura | ¿Vale para la búsqueda del Perfil de Nexo? | Límites |
|---|---|---|---|---|---|
| Open-Meteo geocoding | No (el gratuito es no comercial) | CC BY 4.0 | Mundo | — | — |
| **Nominatim (OSM)**, ya en `coordenadas.ts` | Sí, con condiciones. Avisa: *«Commercial applications should keep that in mind»*: pueden retirar el acceso si se considera uso intensivo ([política](https://operations.osmfoundation.org/policies/nominatim/)) | ODbL; *«Clearly display attribution»* («© OpenStreetMap contributors») | Mundo | **Sí, tal como está hecha.** La política prohíbe el **autocompletar** (*«Auto-complete search… must not implement»*), y nuestras búsquedas son explícitas (Enter o botón, ≥2 letras), desde el servidor y en caché. Si mañana se quisiera autocompletar, **no valdría** | **≤1 petición/s en total** sumando todos los usuarios, User-Agent propio y caché |
| **Photon (Komoot)** | No lo dice. *«please be fair - extensive usage will be throttled»* ([photon.komoot.io](https://photon.komoot.io/)) | Datos OSM (ODbL) | Mundo | Sí técnicamente (está hecho para teclear y sugerir), pero **sin condiciones escritas** para un uso comercial: una dependencia frágil. Se podría alojar uno propio | Sin cifra; ralentizan a quien abusa |
| **CartoCiudad (IGN/CNIG)** | **Sí**: *«libre y gratuito para cualquier uso, sea comercial o no comercial»* (Servicios web de CartoCiudad, 26-11-2026, §4, [PDF](https://www.idee.es/resources/documentos/Cartociudad/CartoCiudad_ServiciosWeb.pdf)) | **CC BY 4.0 SCNE**: *«mencionar procedencia y autoría»* (la fórmula exacta está en las condiciones de licencia del IGN, que hay que leer al aplicarlo) | **Solo España**, con los nombres oficiales | **Sí, y es la mejor opción en España.** `candidates?q=…&no_process=callejero,portal,carretera,…` devuelve poblaciones y municipios con su provincia (`muni`, `province`, `muniCode`). OJO: en entidades de superficie (municipio, población) **no da `lat`/`lng`**; hay que pedirlas con `find` (2 peticiones al elegir). También tiene `reverseGeocode`, que podría sustituir a Overpass para el nombre desde el GPS | No publica límite |

---

## 3. Recomendación por uso

| Uso | Recomendación | Por qué | Qué se pierde |
|---|---|---|---|
| **Previsión de la carrera y D-7** (#4, #5) | **MET Norway** | Mundial (hay carreras en Europa), gratis y comercial. La D-7 cae dentro de sus 9,5 días | La D-7 cae en **pasos de 6 h** (00, 06, 12 y 18 UTC), que es un dato grueso para la ventana de 9 a 13 h. La guía baja de **16 a 9 días** con previsión; más allá, lo típico. El WBGT, con radiación **estimada** (§5) |
| **Avisos del grupo** (#3, 54 h) | **MET Norway** | Las 54 h caen en su tramo horario | Sin probabilidad ni rachas: «tiempo adverso» se decide con la cantidad de lluvia, el viento medio y el icono. Hay que repasar los umbrales de `tiempo-adverso.ts` |
| **Previsión en Nexo** (#6–#9) | **MET Norway ya**. **AEMET como 2.ª fase en España** cuando llegue su clave; ya estaba previsto en `nexo-documento-entrenador.html` | Un solo proveedor mundial y sin clave cubre todas las pantallas. AEMET añade en España la **probabilidad de lluvia** y las **rachas**, que son el corazón de «lluvia por horas» | Días 3 a 7 en tramos de 6 h, no por horas. Hoy no hay % de lluvia. La ruta pasa de **1 petición a hasta 40** (en caché, ≤20/s: cabe) |
| **Clima de actividades pasadas** (#10) | **No hay sustituto gratis equivalente.** Lo práctico es la **observación de AEMET** (`/observacion/convencional/todas`: todas las estaciones, últimas 24 h, por horas), **calculada al importar la actividad**. Fuera de España o pasadas 24 h, «sin clima» | MET no da el pasado. ERA5 (Copernicus) es gratis y comercial, pero es un trabajo por lotes (cuenta en el CDS, cola, NetCDF o GRIB) y llega con 5 días de retraso | El clima de lo **antiguo** y de lo **extranjero**, y la radiación medida (WBGT de confianza baja). Lo ya guardado en `actividad_clima` **no se pierde** |
| **Clima típico** | **Sin cambios** (no usa Open-Meteo) | — | Opción futura: los valores normales 1991–2020 de AEMET para las sedes españolas, gratis |
| **Geocoding** (#11–#13) | **CartoCiudad en España** (Perfil de Nexo, cita del grupo) y **Nominatim fuera** (importador, que ya lo usa) | Los dos comerciales y gratis. Las búsquedas son explícitas, así que Nominatim cumple; aun así, CartoCiudad es oficial y no tiene la advertencia comercial | El orden de relevancia de Open-Meteo, y 2 peticiones al elegir con CartoCiudad |

**Si el dueño prefiere no perder nada a cambio de dinero**, lo más barato que mantiene todo es Open-Meteo Standard, a **29 €/mes**. Solo el clima de actividades de hace más de 92 días necesita Professional (99 €). La alternativa con dinero cero que conserva casi todo, salvo la probabilidad de lluvia, es **Open-Meteo propio en Oracle Always Free**, a cambio de mantener un servidor fuera de Vercel.

---

## 4. Cómo cambiarlo con UN solo módulo de proveedor

### 4.1 La interfaz

Un fichero, **espejo idéntico en las dos apps** y vigilado por `espejo:check`: `lib/meteo/proveedor.ts`. Es el **único** que sabe qué servicio hay detrás. Nadie más construye URL ni lee JSON de un servicio meteorológico.

```ts
// lib/meteo/proveedor.ts (espejo). Boceto, no código final.
export interface PuntoMeteo { lat: number; lon: number }           // ya redondeado a 2 decimales
export interface HoraMeteo { instante: string; pasoH: 1 | 3 | 6; condicion: CondicionMeteo }
export interface SerieMeteo { horas: HoraMeteo[]; capturadoEn: string; caducaEn: string }
export type Resultado<T> = { ok: true; valor: T } | { ok: false; error: string };

export interface ProveedorMeteo {
  id: "met-norway" | "open-meteo" | "aemet";
  atribucion: { texto: string; url: string };       // sustituye a ATRIBUCION_OPEN_METEO(_ENLACE)
  horizonteHorarioH: number;                         // MET ≈ 60, Open-Meteo 384
  horizonteDias: number;                             // MET 9, Open-Meteo 16 → DIAS_DE_PREVISION de la guía
  previsionDe(p: PuntoMeteo): Promise<Resultado<SerieMeteo>>;           // desde ahora; la caché vive aquí
  previsionDeVarios(ps: readonly PuntoMeteo[]): Promise<Resultado<SerieMeteo[]>>; // MET: N peticiones, ≤5 a la vez
}
export function proveedorMeteo(): ProveedorMeteo;    // UNA elección para toda la app
export function condicionEn(s: SerieMeteo, instanteIso: string): CondicionMeteo | null; // sustituye a obtenerCondicionEn
```

Cambios en el modelo (`tipos.ts`, espejo):

- **`pasoH`**: a partir de las ~60 h, MET da pasos de 6 h.
- **`radiacionEstimada: boolean`**.
- `rachaKmh` y `probPrecipitacionPct` siguen pudiendo ser `null` (ya lo son).
- `modelo` pasa a ser la fuente (`"met-norway"`).

**La trampa que hay que deshacer**: `climaDeLasHoras` (`prevision-de-la-sede.ts`) y `horasDeLaCita` (`cron-chat.ts`) cuentan las horas **por posición** (el elemento `[i]` es «ahora + i h»). Con pasos de 6 h eso deja de ser verdad, así que hay que buscar **por instante**.

### 4.2 Qué ficheros cambian

| Fichero | Cambio |
|---|---|
| **Nuevo** `lib/meteo/proveedor.ts` (espejo) | La interfaz, la elección del proveedor, la atribución y la caché |
| **Nuevo** `lib/meteo/met-norway.ts` (espejo) | URL `…/locationforecast/2.0/complete?lat&lon` (y `altitude` si se sabe), User-Agent con contacto, `symbol_code` → icono (`cielo.ts` y `tiempo-de-la-sesion.ts`), m/s → km/h, presión a nivel del mar → presión en superficie con la `geometry` |
| **Nuevo** `lib/meteo/radiacion-estimada.ts` (espejo, puro, con su test) | La radiación global desde el sol y la nubosidad (§5) |
| `lib/meteo/open-meteo.ts` (espejo) | **Se retira**, o se queda como **segundo adaptador** detrás de la interfaz si se elige el servidor propio o el pago (con el host configurable). Todas sus importaciones salen de las pantallas |
| `lib/meteo/tipos.ts` (espejo) | `pasoH`, `radiacionEstimada`, fuente |
| `lib/meteo/wbgt.ts` (espejo) | Nada en lo físico. Se exporta la geometría solar para `radiacion-estimada.ts`, se añade el motivo «radiación estimada desde la nubosidad» y el comentario de la decisión 3 pasa a decir «el proveedor» |
| Nexo `lib/meteo/prevision-del-dia.ts` | `pedir` y `urlDeVariosSitios` → `proveedor.previsionDeVarios`. Amanecer y atardecer **calculados** (la NOAA ya está en `lib/preparacion-carrera/luz.ts`, que es espejo): se quita `daily=sunrise,sunset` e `is_day`. Las franjas de 6 h se pintan como tramos |
| Nexo `prevision-de-la-ruta.ts`, `rejilla-de-la-ruta.ts` | La rejilla baja de 40 puntos a **~12** con MET (su modelo global no distingue cada kilómetro) |
| Nexo `components/hoy/ajuste-calor-actions.ts`, `donde-entrenar/acciones-rutas.ts` | `obtenerCondicionEn` → `condicionEn(serie)`: sin petición propia |
| `lib/meteo/historico.ts` (espejo) + `lib/actividades/clima-queries.ts` | Su propio proveedor de **pasado** (la observación de AEMET o nada), llamado **al importar** la actividad y no al abrirla |
| `lib/meteo/geocoding.ts` (entrenador) + Nexo `lib/meteo/localidad.ts` | **Se funden en un espejo** (la deuda anotada el 11-nov) con CartoCiudad (`candidates` + `find`). `municipioDe` (Overpass) puede pasar a `reverseGeocode` |
| `lib/preparacion-carrera/coordenadas.ts`, `scripts/importar-catalogo-carreras.ts` | Se quita la rama de Open-Meteo: Nominatim siempre |
| `lib/preparacion-carrera/prevision-de-la-sede.ts`, `lib/grupo-chat/cron-chat.ts` | Buscar por instante (§4.1). `fuente` sale de `proveedor.atribucion` |
| `lib/preparacion-carrera/guia-carrera.ts`, `scripts/guia-carrera/generar.ts` | `DIAS_DE_PREVISION` ← `proveedor.horizonteDias`. Desaparecen `claveOpenMeteo` y la marca «Prueba interna» |
| ~12 pantallas con `ATRIBUCION_OPEN_METEO_ENLACE` y `detalle-del-recorrido.tsx` (con el `href` escrito a mano) | `proveedor.atribucion` |
| Legal: `docs/legal/proveedores.md`, `registro-de-actividades.md`, EIPD (también la de `preparar-carrera`), `app/aviso-legal` y `app/privacidad` de Nexo, `lib/ayuda/glosario.ts` | MET Norway (Noruega, EEE: sin transferencia internacional), AEMET, CartoCiudad y Nominatim, con la coordenada a 2 decimales. Se quita el pendiente `OPEN_METEO_API_KEY` |
| Tests | Los de `open-meteo.test.ts` pasan a `met-norway.test.ts` con una respuesta real grabada. La respuesta de Madrid del 28-nov sirve de muestra |

### 4.3 Caché y límites

| Regla | Valor | Fuente |
|---|---|---|
| No repetir la misma petición antes de `Expires` | Madrid traía `Expires` a 31 min | cabeceras medidas |
| Fuera de los países nórdicos, no repetir la misma petición antes de **3 h** | `revalidate: 10800` | [documentation](https://api.met.no/weatherapi/locationforecast/2.0/documentation) |
| Clave de caché | `lat`/`lon` a 2 decimales; **sin** «hoy» en la URL (la serie empieza siempre en ahora). Así la cabecera, Hoy, la sesión, el calor, los bucles, la cita y la comparativa comparten entrada | — |
| Mecanismo | El que ya se usa (`fetch` GET con `next: { revalidate }`). **Opcional**: una tabla `meteo_cache` en Supabase, compartida por las dos apps, que guarde `Last-Modified` para usar `If-Modified-Since` | [TOS](https://api.met.no/doc/TermsOfService) |
| Concurrencia | Varios puntos: ≤5 a la vez. Total muy por debajo de 20/s | TOS |
| User-Agent | `entrenos/1.0 <web o correo de contacto>`. El de hoy (*«contacto vía github»*) **no vale**: ya lo marcó la auditoría legal | TOS |
| AEMET (fase 2) | Caché por **municipio** y pasada del modelo (6 h). 40 peticiones/min, y cada consulta gasta 2 | FAQ AEMET |
| Nominatim y CartoCiudad | 24 h (como hoy). Nominatim, cola de ≤1/s en el servidor | política OSM |

---

## 5. El WBGT con las variables del proveedor elegido

Hoy `wbgt.ts` porta Liljegren (2008):

- Recibe la radiación **global**, y la **directa** y la **difusa** si vienen. Si faltan las dos últimas, usa la fracción directa empírica del propio C (`elegirFraccionDirecta` → `fdirEstimado`).
- Pasa el viento de 10 a 2 m con el factor de FAO-56.
- Usa la presión **en superficie**.
- **Sin radiación**, cae al respaldo **BoM** con confianza «baja».
- Con humedad por debajo del 30 %, marca «baja».

| Entrada de `calcularWbgt` | Open-Meteo (hoy) | **MET Norway** | AEMET (fase 2) |
|---|---|---|---|
| Temperatura | `temperature_2m` | `air_temperature` | `temperatura` |
| Humedad | `relative_humidity_2m` | `relative_humidity` | `humedadRelativa` |
| Punto de rocío | `dew_point_2m` | `dew_point_temperature` | calculado (Magnus) |
| Viento a 10 m | `wind_speed_10m` km/h | `wind_speed` m/s × 3,6 | `vientoAndRachaMax.velocidad` km/h |
| Presión en superficie | `surface_pressure` | `air_pressure_at_sea_level` × (1 − 2,25577·10⁻⁵·h)^5,25588, con la `h` de `geometry` (Madrid: 655 m) | estándar por la altitud del municipio |
| **Radiación global** | `shortwave_radiation` (del modelo) | **Estimada**: cielo despejado de Haurwitz (1945), `1098·cosZ·e^(−0,057/cosZ)`, con el `cosZ` de la geometría solar que **ya está** en `wbgt.ts`; atenuada por nubes con Kasten y Czeplak (1980), `·(1 − 0,75·N^3,4)`, con `N = cloud_area_fraction/100` | Igual, con `N` del código de `estadoCielo` (despejado, poco nuboso…) |
| Directa y difusa | `direct_radiation`, `diffuse_radiation` | `null` → `fdirEstimado` de Liljegren (ya existe) | `null` |

**Sin medir todavía:** cuánto se desvía el WBGT con la radiación estimada. Hay que validarlo antes de decidir la confianza que se le da. Propuesta: comparar durante 2 semanas en 4–5 sedes el WBGT de MET (con radiación estimada) con el de las estaciones de AEMET que miden radiación, o con ERA5. Mientras tanto se marca con su motivo (*«radiación estimada desde la nubosidad»*). No he hecho la comparación con Open-Meteo gratis porque sería uso comercial.

---

## 6. Lo que se pierde respecto a Open-Meteo (con MET Norway)

| Hoy con Open-Meteo | Con MET Norway | Dónde se nota |
|---|---|---|
| Por horas **16 días** | Por horas **~60 h**, después de 6 en 6 h hasta ~9,5 días (medido) | Nexo días 3–7 (tira por horas, mejor hora); la D-7 y la guía (de 16 a 9 días) |
| `precipitation_probability` | **No hay** fuera de los países nórdicos | El % de lluvia de Nexo (lo devuelve AEMET en la fase 2, solo en España) |
| `wind_gusts_10m` | **No hay** (en Madrid no venía) | Viento en ruta y tiempo adverso (AEMET lo da en España) |
| Radiación directa y difusa del modelo | Estimada desde la nubosidad | Precisión del WBGT (§5) |
| Varios puntos en 1 llamada | 1 petición por punto | Rutas (40 → ~12 puntos y caché) |
| `past_hours` y el pasado hasta 92 días; `archive-api` con Professional | **Nada del pasado** | Clima de actividades (§3) |
| `best_match` con modelos regionales | El modelo de MET (no he verificado cuál usa para España) | Matices locales |
| Geocoding mundial en el mismo proveedor | CartoCiudad (España) + Nominatim (fuera) | Dos servicios en vez de uno |
| Amanecer, atardecer e `is_day` del proveedor | Calculados (NOAA, `luz.ts`) | Nada, si se usa el cálculo que ya existe |

Ojo a un concepto duplicado que ya existe: **dos algoritmos solares**, el de Michalsky en `wbgt.ts` y el de la NOAA en `luz.ts`. Al tocar esto, conviene dejar uno.

---

## 7. Decisiones del dueño (encuesta)

Recomendada primero en cada pregunta. Los precios son del 28-nov-2026.

**P1 · ¿De dónde sale la previsión (Nexo, D-7, guía y avisos del grupo)?**

1. **MET Norway: 0 €.** Gratis, comercial y mundial. Por horas solo ~60 h; sin % de lluvia ni rachas fuera de los países nórdicos. *(recomendada)*
2. Open-Meteo en un servidor propio en Oracle Always Free: **0 €.** Todo igual que hoy menos el % de lluvia. Un servidor fuera de Vercel que mantener, sin SLA; el alta en Oracle la hace él.
3. Open-Meteo API Standard: **29 €/mes.** Nada cambia ni se pierde; cero trabajo. Es de pago.
4. WeatherAPI Starter: **7 $/mes.** 7 días por horas con % de lluvia y rachas. Privativa, y prohíbe guardar datos tras la suscripción.

**P2 · ¿Añadimos AEMET para España (% de lluvia, tormenta y rachas)?**

1. **Sí, como 2.ª fase cuando llegue la clave gratuita** (la pide él, con un correo, en opendata.aemet.es). *(recomendada)*
2. Sí, desde el principio como fuente principal en España. Hay que tener la clave ya.
3. No: solo MET Norway.

**P3 · Con MET, ¿cómo mostramos en Nexo los días 3 a 7?**

1. **En tramos de 6 h (madrugada, mañana, tarde y noche).** *(recomendada)*
2. Recortar la previsión de Nexo a 2,5 días.
3. Pagar para conservar las horas (vuelve a P1, opciones 3 y 4).

**P4 · El clima de una actividad pasada**

1. **La observación de AEMET al importar** (España, ≤24 h); el resto queda «sin clima». **0 €.** *(recomendada)*
2. ERA5 de Copernicus por cron: **0 €**, con cuenta CDS, mucho trabajo y 5 días de retraso.
3. Open-Meteo API Professional: **99 €/mes** (todo, hasta 1940).
4. Dejar de calcular el clima de las actividades nuevas.

**P5 · Búsqueda de municipios y sitios**

1. **CartoCiudad (IGN) en España + Nominatim fuera.** **0 €.** *(recomendada)*
2. Nominatim para todo: **0 €**, con el aviso comercial de OSM.
3. Open-Meteo geocoding dentro del plan de 29 €/mes (solo si en P1 se elige la opción 3).

**P6 · Caché**

1. **La caché de Next por app, 3 h por coordenada.** *(recomendada)*
2. Además, una tabla `meteo_cache` en Supabase compartida por las dos apps.

**P7 · El contacto del User-Agent** (obligatorio para MET Norway y Nominatim)

1. **Una web de la app.** *(recomendada)*
2. Un correo de contacto genérico.

**Pendiente inmediato, sea cual sea la elección:** comprobar hoy si `OPEN_METEO_API_KEY` está puesta en Vercel en las dos apps. Si no lo está, producción está usando ahora mismo el plan no comercial.

---

## Fuentes (consultadas el 28-nov-2026)

- Open-Meteo: [terms](https://open-meteo.com/en/terms) · [pricing](https://open-meteo.com/en/pricing) (Standard 29 € y Professional 99 €, vistos en su tabla de Stripe) · [docs](https://open-meteo.com/en/docs) · [self-hosting](https://github.com/open-meteo/open-meteo/blob/main/docs/getting-started.md) · [open-data en S3](https://github.com/open-meteo/open-data)
- MET Norway: [TOS](https://api.met.no/doc/TermsOfService) · [License](https://api.met.no/doc/License) · [Licensing and crediting](https://www.met.no/en/free-meteorological-data/Licensing-and-crediting) · [Locationforecast](https://api.met.no/weatherapi/locationforecast/2.0/documentation) · [modelo de datos](https://docs.api.met.no/doc/locationforecast/datamodel) · petición real a Madrid, 11:56 UTC
- AEMET: [nota legal](https://www.aemet.es/es/nota_legal) · [OpenData info](https://opendata.aemet.es/centrodedescargas/info) · [FAQ v1.4, 28-jul-2025](https://opendata.aemet.es/centrodedescargas/docs/FAQs220424.pdf) · [ayuda de la predicción por municipios](https://www.aemet.es/es/eltiempo/prediccion/municipios/ayuda)
- ECMWF: [open data](https://www.ecmwf.int/en/forecasts/datasets/open-data) · DWD: [terms](https://opendata.dwd.de/climate_environment/CDC/Terms_of_use.pdf) · Bright Sky: [brightsky.dev](https://brightsky.dev/)
- OpenWeather: [FAQ](https://openweathermap.org/faq) · [full-price](https://openweathermap.org/full-price) · [One Call 3.0](https://openweathermap.org/api/one-call-3)
- WeatherAPI: [pricing](https://www.weatherapi.com/pricing.aspx) · [terms](https://www.weatherapi.com/terms.aspx) · [forecast-api](https://www.weatherapi.com/docs/forecast-api/)
- Tomorrow.io: [límites del plan Free](https://support.tomorrow.io/hc/en-us/articles/20273728362644-Free-API-Plan-Rate-Limits) · [pricing overview](https://support.tomorrow.io/hc/en-us/articles/23554984091156-Tomorrow-io-Pricing-Overview)
- Meteosource: [FAQ](https://www.meteosource.com/faq) · [pricing](https://www.meteosource.com/pricing)
- Hosting: [Hetzner Regular Performance](https://www.hetzner.com/cloud/regular-performance/) · [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)
- Geocoding: [política de Nominatim](https://operations.osmfoundation.org/policies/nominatim/) · [Photon](https://photon.komoot.io/) · [CartoCiudad, servicios web (26-11-2026)](https://www.idee.es/resources/documentos/Cartociudad/CartoCiudad_ServiciosWeb.pdf) · [ficha en datos.gob.es](https://datos.gob.es/es/catalogo/e0dat0002-servicio-rest-de-geocodificacion-de-espana-cartociudad)
- Fórmulas: Haurwitz, B. (1945), *Insolation in relation to cloudiness and cloud density*, J. Meteorol. 2 · Kasten, F. y Czeplak, G. (1980), *Solar and terrestrial radiation dependent on the amount and type of cloud*, Solar Energy 24 · Liljegren et al. (2008), ya citado en `wbgt.ts`

## Lo que decidió el dueño (28-nov-2026)

| Tema | Decisión |
|---|---|
| Hoy | Ninguna de las dos apps tiene `OPEN_METEO_API_KEY`: producción usa el plan gratuito (no comercial). **Riesgo asumido por el dueño.** |
| Previsión | **Se mantiene Open-Meteo.** Si el servicio funciona, se contrata **Open-Meteo Standard (29 €/mes)** y basta con poner `OPEN_METEO_API_KEY` en Vercel (las dos apps) y en `.env.local`: todo el código que llama a Open-Meteo ya usa la clave cuando existe (comprobado: `lib/meteo/*` y `prevision-de-la-sede.ts`; los componentes solo enlazan la atribución). Sin cambio de proveedor ahora. |
| Actividades pasadas | **AEMET al importar** (cuando haya su clave gratuita), para lo que el plan Standard no cubra. |
| Contacto del User-Agent | Sin decidir; con Open-Meteo de pago, MET Norway no hace falta. |
| Guía en PDF | Hasta tener la clave, la previsión sale marcada «prueba interna, no repartir». |
