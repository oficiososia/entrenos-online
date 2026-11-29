# El tiempo, gratis y con uso comercial: qué fuente para cada uso

29-nov-2026 · las dos apps (`entrenos-online` y Nexo, `entrenos-atleta`) · investigación, **sin código**.

**Por qué.** El plan gratuito de Open-Meteo es solo para uso no comercial, y el nuestro lo es. Lo dice `docs/legal/preparar-carrera/VALIDACION-SALUD-CONSUMO.md` en el **§6.1** (punto M-6). El §7 de ese documento trata otra cosa: los datos de las carreras (AB-08). Este documento busca una fuente **gratis** que **permita el uso comercial** para cada uso.

**Relación con `ALTERNATIVA-OPEN-METEO.md` (28-nov).** Aquel documento sigue valiendo: tiene el inventario fila a fila, los precios de las opciones de pago y la fórmula del WBGT con la radiación estimada. Este lo **pone al día** (§0), **comprueba otra vez las condiciones** en la fuente oficial y **cierra lo que aquel dejaba abierto**: el pasado y el clima típico, con ERA5. Cuando se decida, conviene **fundir los dos en uno**: es el mismo concepto.

**En una línea.** La previsión pasa a **MET Norway**, el pasado y el clima típico a **ERA5 (Copernicus)**, y la búsqueda de lugares a **CartoCiudad** en España y **Nominatim** fuera. **AEMET** entra en una segunda fase, solo en España. Todo queda detrás de **un módulo de proveedor** (§5).

---

## 0. Qué ha cambiado desde el 28-nov

| # | Cambio | Dónde | Consecuencia |
|---|---|---|---|
| 1 | **El cerrojo M-6 está escrito, pero sin commit.** En producción y sin `OPEN_METEO_API_KEY`, no se llama a Open-Meteo (`sinClaveComercial`, `SIN_CLAVE_COMERCIAL`) | Las dos apps: `lib/meteo/open-meteo.ts` (`pedirPrevision`) y `historico.ts`. Además `geocoding.ts` en el entrenador y `localidad.ts` en Nexo. Test: `lib/meteo/sin-clave-comercial.test.ts` (entrenador) | Sin la clave, producción se queda **sin previsión** en la D-7 y los avisos del grupo, **sin el clima** de las actividades y **sin el buscador** |
| 2 | **Hueco del cerrojo.** La previsión principal de Nexo **no pasa por él**. `prevision-del-dia.ts:258` (`pedir`) llama a `urlDeVariosSitios(…, claveOpenMeteo())` directamente | Nexo: cabecera, Hoy, «El tiempo», la semana, la sesión, la comparativa, la hoja de la cita y las rutas (`prevision-de-la-ruta.ts`, que usa ese `pedir`) | **Sin la clave, Nexo sigue usando el plan no comercial en producción.** Es lo que más tráfico hace (unas 1.000 llamadas al día de las ~1.180 estimadas). Arreglo inmediato: el mismo `if (sinClaveComercial())` en `pedir` |
| 3 | La guía de carrera ya **no pide 16 días**: lo típico a más de 7 días (decisión D8, `guia-carrera.test.ts:101`) | `lib/preparacion-carrera/guia-carrera.ts` | Los 9 días de MET alcanzan para todo lo de la carrera |
| 4 | Hay **un llamador nuevo** de la previsión de la sede: el motor único | `lib/preparacion-carrera/motor/servidor.ts:257` (`prevision: () => previsionDeLaSede(new Date())`) | Entra en el plan del §5 |
| 5 | **Condiciones de MET revisadas el 5-nov-2026** ([TOS](https://api.met.no/doc/TermsOfService)) | — | Lo de fondo no cambia. Lo nuevo: en los productos nuevos, una coordenada con 5 decimales o más devuelve **403**. Y aparece `apparent_air_temperature` |

---

## 1. Qué usamos hoy (sacado del código)

Hay cuatro usos, y conviene separarlos porque **(3) son dos cosas distintas**.

| Uso | Quién llama | API de Open-Meteo | Variables | Horizonte | Caché |
|---|---|---|---|---|---|
| **(1) Previsión de la carrera** | `lib/preparacion-carrera/prevision-de-la-sede.ts` (`climaDeLasHoras`, `previsionDeLaSede`). La llaman el cron `preparar-carrera` (05:15) → `regenerar-d7.ts`, y el motor (`motor/servidor.ts`) | `obtenerPrevisionHoraria` → `/v1/forecast`, `models=best_match`, en UTC | 14 horarias: `temperature_2m, relative_humidity_2m, dew_point_2m, wind_speed_10m, wind_direction_10m, wind_gusts_10m, shortwave_radiation, direct_radiation, diffuse_radiation, surface_pressure, cloud_cover, precipitation, precipitation_probability, weather_code`. De la ventana de carrera saca la temperatura máxima y mínima, la humedad, el viento máximo y el **WBGT máximo** (Liljegren, `wbgt.ts`) | D-7: unas 7 × 24 + la duración de la carrera | `revalidate` 1 h |
| (1b) Avisos de tiempo adverso del grupo | `app/api/cron/grupo` (06:00) y `grupo-vispera` (18:00) → `lib/grupo-chat/cron-chat.ts` + `lib/meteo/tiempo-adverso.ts` | La misma | Las 14 | **54 h** | 1 h |
| **(2) La previsión de la sesión en Nexo** | `lib/meteo/prevision-del-dia.ts` (`urlDeVariosSitios`, `pedir`) ← `tiempo-del-dia.ts` ← las pantallas. Además `prevision-de-la-ruta.ts` y `rejilla-de-la-ruta.ts`, con **hasta 40 puntos** en una llamada. Y `components/hoy/ajuste-calor-actions.ts` y `donde-entrenar/acciones-rutas.ts` (`obtenerCondicionEn`: el calor de la sesión y el viento de los bucles) | `/v1/forecast` con **varias coordenadas en una llamada** y `daily=sunrise,sunset` | Las 14 + `is_day`. Diarias: `sunrise` y `sunset` | **7 días** por horas | `revalidate` 30 min |
| **(3a) El clima de una actividad pasada** | `lib/meteo/historico.ts` (`obtenerClimaHistorico`) ← `lib/actividades/clima-queries.ts`, al abrir el detalle. Se **guarda** en `actividad_clima` | ≤ 90 días: `/v1/forecast` con `start_date`/`end_date`. Más atrás: `archive-api /v1/archive` (**plan Professional**) | 11 (las 14 sin las tres de lluvia) + su WBGT | Cualquier fecha pasada | En la base de datos |
| **(3b) El clima típico de la fecha de la carrera** | `informe.ts` (`climaTipicoDelInforme`) y `catalogo-desde-json.ts` | **Ninguna.** El `clima_tipico` del catálogo sale de las **webs oficiales** de cada carrera, a mano (`docs/specs/preparar-carrera/datos/*.json`), y muchas lo tienen a `null` | `mes`, temperatura mínima y máxima del aire, agua y humedad. **No hay WBGT típico** | — | — |
| **(4) Buscar pueblos** | Entrenador: `lib/meteo/geocoding.ts` (`buscarMunicipios`) ← la cita del grupo. Nexo: `lib/meteo/localidad.ts` (`buscarLocalidades`) ← los sitios del tiempo. Es **el mismo contrato duplicado**. El catálogo: `lib/preparacion-carrera/coordenadas.ts` (Nominatim por defecto; Open-Meteo solo con la clave) | `geocoding-api /v1/search`, `countryCode=ES`, `count=8` | — | — | 24 h |
| Atribución | Entrenador: `ATRIBUCION_OPEN_METEO(_ENLACE)` en `competiciones/[id]`, `imprimir`, `informe-impreso.tsx`, `informe-carrera.tsx` y `prevision-de-la-sede.ts`. Nexo: unas 10 pantallas. **Enlaces escritos a mano:** `detalle-del-recorrido.tsx` (en las dos apps), `pie-del-tiempo.tsx`, `pie-de-la-ruta.tsx` y el texto fijo de `hoja-de-la-cita.tsx` | — | — | — | — |

**Lo que no es Open-Meteo y no cambia:** el municipio desde el GPS (`municipioDe`, con Overpass) y la luz del día (`lib/preparacion-carrera/luz.ts`, NOAA, sin API).

**Cobertura que hace falta:** España y Europa. Las carreras de fuera son en Austria, Alemania, Francia, Italia, Polonia, los países nórdicos, Reino Unido, Croacia y Turquía.

---

## 2. Las candidatas, con sus condiciones de hoy

Todo comprobado el **29-nov-2026** en la URL citada, salvo lo marcado con †, que viene del documento del 28-nov porque hoy la web no respondió.

### 2.1 La tabla

| Fuente | ¿Comercial gratis? Cláusula literal | Atribución obligatoria | Límites | Variables frente a las nuestras | Horizonte | Coste | Esfuerzo |
|---|---|---|---|---|---|---|---|
| **MET Norway** Locationforecast 2.0 | **Sí.** *«Data produced by us is free to use.»* Excepciones: entregas a medida, datos de socios y garantías de servicio ([licensing](https://www.met.no/en/free-meteorological-data/Licensing-and-crediting), modificada el 1-2-2021). Licencias NLOD 2.0 y CC BY 4.0 ([License](https://api.met.no/doc/License)) | *«Data from MET Norway»*, o *«Based on data from MET Norway»* si se transforma (nuestro caso, por el WBGT), más el enlace | **< 20 peticiones/s** por aplicación (más exige acuerdo). User-Agent que identifique la app (sin él, 403). No repetir antes de `Expires`. `If-Modified-Since`. **≤ 4 decimales** ([TOS](https://api.met.no/doc/TermsOfService), rev. 5-nov-2026). Fuera de los países nórdicos, no repetir la misma petición en **3 h** ([doc](https://api.met.no/weatherapi/locationforecast/2.0/documentation)) | **Medido hoy** en Madrid y Klagenfurt: temperatura, humedad, punto de rocío, viento y dirección, nubosidad (total y por capas), niebla, presión a nivel del mar, UV con cielo despejado, sensación térmica, lluvia por hora y por 6 h, icono `symbol_code` y la altitud del punto. **Sin radiación solar** en ningún sitio. **Rachas, % de lluvia y % de tormenta solo en el dominio nórdico** (medido: sí en Kalmar y Tallin; no en Madrid ni en Klagenfurt) ([datamodel](https://docs.api.met.no/doc/locationforecast/datamodel)) | **Medido hoy:** Madrid y Klagenfurt, **60 pasos de 1 h** y después de 6 h, hasta **9,2 días**. Kalmar y Tallin: 54 pasos de 1 h, hasta 9,8 días. `Expires` a ~30 min | **0 €** | Bajo: JSON por punto, sin clave. Una petición por punto (no admite varios) |
| **AEMET OpenData** | **Sí.** *«para fines comerciales y no comerciales»*, con cesión gratuita y no exclusiva ([nota legal](https://www.aemet.es/es/nota_legal); Ley 37/2007 modificada por la 18/2015 y RD 1495/2011) | Con los datos tal cual, *«© AEMET»*. Con valor añadido (nuestro caso), *«Fuente: AEMET»*. **Fecha de la última actualización.** No insinuar que AEMET patrocina. Respetar los metadatos | Clave gratuita pedida con un correo ([info](https://opendata.aemet.es/centrodedescargas/info)). **40 peticiones/min por clave**† (FAQ v1.4 §3.5). Acceso en dos pasos (la respuesta trae una URL `datos`) | Predicción por municipio **horaria** y diaria: temperatura, sensación térmica, humedad, viento y **racha**, cielo, lluvia, **% de lluvia y de tormenta**. **Sin radiación.** También observación por horas de todas las estaciones (24 h), **valores diarios** por estación y **normales** por estación (lo he visto en la [especificación](https://opendata.aemet.es/AEMET_OpenData_specification.json)) | Por horas **48 h**; diaria **7 días**† | **0 €** | Medio: va por **código INE** de municipio, no por coordenada (hay que buscar el municipio más cercano). **Solo España** |
| **DWD / Bright Sky** | Los datos del DWD son abiertos (CC BY 4.0†). Bright Sky se presenta como una instancia pública gratuita y el código es MIT ([GitHub](https://github.com/jdemaeyer/brightsky)). brightsky.dev no respondió hoy | *«Quelle: Deutscher Wetterdienst»*† | Sin cifra publicada | MOSMIX **por estación**, no por punto. Radiación incluida† | ~10 días† | 0 € | **Descartado:** centrado en Alemania; no da un punto cualquiera de España |
| **ECMWF Open Data** (IFS / AIFS) | **Sí.** CC BY 4.0 + condiciones del ECMWF: se permiten la redistribución y el uso comercial ([open data](https://www.ecmwf.int/en/forecasts/datasets/open-data)) | © ECMWF, licencia CC BY 4.0 e **indicar si se ha modificado**. Para un servicio: «basado en datos y productos del ECMWF» ([terms](https://apps.ecmwf.int/datasets/licences/general/)) | 500–2.000 conexiones simultáneas. Solo guarda las **últimas 12 pasadas** (2–3 días) | **Todas**, radiación incluida (`ssrd`), rachas (`10fg`), punto de rocío, presión y lluvia. **Probabilidades** con el ensemble | IFS: **de 3 en 3 h** hasta 144 h y de 6 en 6 h hasta 360 h. Rejilla de 0,25° y, desde el 20-oct-2026, de 0,1° | 0 € | **Muy alto:** son **GRIB2 en rejilla**. Habría que descargar, decodificar y servir por punto: es rehacer Open-Meteo. Si se quiere ECMWF, el camino es el Open-Meteo propio |
| **Copernicus ERA5** (CDS) | **Sí.** El CDS pasó de la «Licence to use Copernicus Products» a **CC BY 4.0** el **2-jul-2025** ([foro ECMWF](https://forum.ecmwf.int/t/cc-by-licence-to-replace-licence-to-use-copernicus-products-on-02-july-2025/13464); [CC-BY rev. 1](https://ewds.climate.copernicus.eu/licences/cc-by)) | Crédito tipo *«ERA5, © ECMWF, obtenido del Copernicus Climate Data Store, CC BY 4.0»*, más «modificado» (calculamos el WBGT). El DOI del conjunto: 10.24381/1cf1ad76. Comprobar la fórmula exacta en la ficha al aplicarlo | **Cuenta gratuita en el CDS** y token personal. Peticiones **en cola** (asíncronas). El límite de la cola no lo he encontrado publicado | **Reanálisis horario 1940–hoy**, rejilla de 0,25°. El conjunto **`reanalysis-era5-single-levels-timeseries`** da la **serie de un punto** en **CSV o NetCDF** ([CDS](https://cds.climate.copernicus.eu/datasets/reanalysis-era5-single-levels-timeseries)). ERA5 completo tiene `ssrd` (radiación), punto de rocío, viento, presión, nubes y lluvia. **Por comprobar:** qué variables trae el subconjunto *timeseries* (la ficha no las lista) | **El pasado:** ERA5T llega con **~5 días** de retraso ([documentación de ERA5](https://confluence.ecmwf.int/display/CKB/ERA5%3A+data+documentation)) | 0 € | Medio: cron con «pedir y recoger en la siguiente pasada» (la cola no cabe en una función de Vercel). Hay un aviso en el foro de que el *timeseries* aún es **experimental** |
| **Météo-France** (AROME / ARPEGE) | **Sí.** Licence Ouverte 2.0: *«à des fins commerciales ou non»* ([texto de Etalab](https://static.data.gouv.fr/resources/licence-ouverte-2-0/20260909-072646/etalab-licence-ouverte-v2.0.pdf)). Los datos públicos son gratis desde el 1-ene-2024 ([ministerio](https://www.ecologie.gouv.fr/ouverture-des-donnees-publiques-du-ministere-au-1er-janvier-2024-toutes-donnees-publiques-meteo)) | Fuente (como poco, «Météo-France») y **fecha de la última actualización**. No insinuar aval | Cuenta y token en portail-api.meteofrance.fr. **Cupo no verificado** | Modelos completos en GRIB2: AROME (Francia, muy fino) y ARPEGE (Europa y mundo) | AROME ~2 días; ARPEGE ~4 días | 0 € | **Alto:** rejillas, no un JSON por punto. No vale como API directa; solo detrás de un Open-Meteo propio |
| **Open-Meteo en un servidor propio** | **Sí.** *«Self-hosting is available for non-commercial and commercial use.»* ([getting-started](https://github.com/open-meteo/open-meteo/blob/main/docs/getting-started.md)) | Código **AGPL-3.0** (sin modificarlo no obliga a más). Datos CC BY 4.0 del modelo que se use (ECMWF, DWD, Météo-France, Copernicus) | Los de la propia máquina. **≥ 8 GB de RAM (16 recomendados) y ≥ 100 GB de disco**. Sincroniza del S3 cada ~2 min | **Las mismas 14 variables y la misma API de hoy.** El bucket ([open-data](https://github.com/open-meteo/open-data)) tiene `ecmwf_ifs025`, `dwd_icon_eu`/`d2`, `meteofrance_arpege`/`arome` y **`copernicus_era5` desde 1940** (y `era5_land`). **Los ensembles no se publican**, así que **no hay % de lluvia** | El de hoy: 16 días por horas. Y el **archivo ERA5** | 0 € en Oracle Always Free (con alta y tarjeta del dueño). ≈ 37–44 €/mes en Hetzner† | **Alto de operación:** un servidor fuera de Vercel, sin SLA, que hay que mantener. **Cero cambios en el código**: solo el host |
| Open-Meteo, API gratuita (la de hoy) | **No.** *«You may only use the free API services for non-commercial purposes.»* Una app con suscripciones es su ejemplo de uso comercial ([terms](https://open-meteo.com/en/terms)) | CC BY 4.0 | 600/min, 5.000/h, 10.000/día | — | — | — | Hay que salir de ella |
| **Nominatim** (OSM) | **Sí, con aviso.** No lo prohíbe, pero advierte a las apps comerciales de que el servicio puede limitarse ([política](https://operations.osmfoundation.org/policies/nominatim/)) | *«© OpenStreetMap contributors»* (ODbL), bien visible | **1 petición/s como máximo en total.** User-Agent o Referer propio. **Caché obligatoria.** **Prohibido el autocompletar.** Los scripts periódicos, 4/min | Nombre, coordenadas y país. Mundial | — | 0 € | Bajo: ya está en `coordenadas.ts` |
| **CartoCiudad** (IGN/CNIG) | **Sí.** *«libre y gratuito para cualquier uso, sea comercial o no comercial»* ([Servicios web de CartoCiudad](https://www.idee.es/resources/documentos/Cartociudad/CartoCiudad_ServiciosWeb.pdf), 26-11-2026, §4) | Procedencia y autoría, **CC BY 4.0 SCNE** ([condiciones del IGN](http://www.ign.es/resources/licencia/Condiciones_licenciaUso_IGN.pdf)) | Sin límite publicado | Municipios y poblaciones oficiales con provincia (`candidates`), coordenadas con `find`, y `reverseGeocode`. **Solo España** | — | 0 € | Bajo: 2 peticiones al elegir (`candidates` y después `find`) |

### 2.2 Lo que no he evaluado

**Met Office DataHub** (Reino Unido) y **GeoSphere** (Austria) también publican datos abiertos. No hacen falta: MET Norway ya cubre esos países con una sola API.

---

## 3. Recomendación por uso

| Uso | Recomendación | Por qué | Qué se pierde frente a Open-Meteo |
|---|---|---|---|
| **(1) Previsión de la carrera (D-7)** y avisos del grupo | **MET Norway** | Gratis, comercial, mundial y sin clave. Lo de la carrera cabe en 9 días (la guía ya no pasa de 7) y los avisos (54 h) caen en su tramo horario | **La D-7 cae en pasos de 6 h** (00, 06, 12 y 18 UTC): la ventana de 9 a 13 h sale de dos puntos. Arreglo: **refrescar el clima a D-2**, ya por horas. Sin rachas ni % de lluvia fuera del dominio nórdico. **WBGT con la radiación estimada** (§4) |
| **(2) Previsión en Nexo** | **MET Norway ya.** **AEMET en una 2.ª fase, solo España**, cuando el dueño tenga la clave | Un solo proveedor para todas las pantallas. AEMET devuelve en España el **% de lluvia**, la **racha** y la **tormenta**, que son el centro de la «lluvia por horas» | Por horas hasta ~2,5 días. Los días 3 a 7, en tramos de 6 h. Sin % de lluvia hasta AEMET. Las rutas pasan de 1 petición a N (bajar la rejilla de 40 a ~12 puntos y usar la caché) |
| **(3a) Clima de una actividad pasada** | **ERA5 (CDS, `…-timeseries`)** desde un **cron diario**, para las actividades de **hace 6 días o más**. Hasta entonces, «clima pendiente» | Gratis, comercial (CC BY), **mundial**, por horas y **con radiación medida del reanálisis**. El WBGT sale **mejor** que hoy en el pasado. Además cubre lo antiguo (desde 1940) **sin el plan Professional de 99 €** | La **inmediatez**: hoy se ve al abrir la actividad; con ERA5, a los 6 días. Si eso molesta, opción B (§7, P3): la observación de AEMET a menos de 24 h en España, aunque son **dos fuentes** para un concepto |
| **(3b) Clima típico de la fecha de la carrera** | **ERA5 una vez al año por carrera**, con un **script** (no en vivo): ±7 días alrededor de la fecha, 2006–2025, en las horas de la carrera → aire p50 y p90, humedad, viento y **WBGT típico (p50 y p90)**. Se guarda en el `clima_tipico` del catálogo con su fuente. Lo de la web oficial **se queda** cuando lo hay (el agua sobre todo: ERA5 no da la del lago) | El retraso de ERA5 aquí no importa. Rellena las carreras con `clima_tipico: null` y añade el **WBGT típico**, que hoy no existe | Nada: hoy no se usa Open-Meteo aquí. Es una **mejora**, no una sustitución. Las normales de AEMET por estación son una alternativa para España |
| **(4) Buscar pueblos** | **CartoCiudad en España** (los sitios de Nexo y la cita del grupo) y **Nominatim fuera** (el catálogo, como hoy) | Los dos son comerciales y gratis. Nuestras búsquedas son explícitas (Enter o botón, ≥ 2 letras), así que Nominatim cumple. CartoCiudad es oficial y no lleva la advertencia comercial | El orden de relevancia de Open-Meteo, y 2 peticiones al elegir con CartoCiudad |

**El plan B, a dinero cero y perdiendo solo el % de lluvia: Open-Meteo en un servidor propio** (Oracle Always Free). Cubre (1), (2) y (3a) con **la misma API de hoy**, ERA5 incluido. El precio es un servidor fuera de Vercel que hay que mantener, sin SLA. **Pagar Open-Meteo Standard (29 €/mes†)** es lo único que no pierde nada, pero no es gratis.

---

## 4. Lo que se pierde (con MET + ERA5 + CartoCiudad/Nominatim)

| Hoy (Open-Meteo) | Con la propuesta | Dónde se nota | Mitigación |
|---|---|---|---|
| Por horas **16 días** | Por horas **~60 h**; después, de 6 en 6 h hasta ~9 días (medido) | Nexo días 3–7. La D-7 | Tramos de 6 h en Nexo. Refresco de la carrera a D-2 |
| `shortwave_radiation`, `direct_radiation`, `diffuse_radiation` | **Nada en la previsión.** ERA5 sí la tiene (el pasado) | **El WBGT de la previsión**: el de la carrera y el ajuste de calor | **Radiación estimada:** Haurwitz (1945) con cielo despejado, atenuada por las nubes con Kasten y Czeplak (1980). El `cosZ` ya está en `wbgt.ts`. El reparto directa/difusa con `fdirEstimado` (ya existe). Se marca con el motivo «radiación estimada desde la nubosidad». **Validarlo con ERA5**, que ya es gratis y comercial: 2 semanas, 5 sedes, comparando el WBGT estimado con el de ERA5 |
| `precipitation_probability` | Solo en el dominio nórdico (Kalmar y Tallin sí; Madrid y Klagenfurt no) | El % de lluvia de Nexo. «Tiempo adverso» | AEMET en España (fase 2). Fuera, la cantidad y el icono. Repasar los umbrales de `tiempo-adverso.ts` |
| `wind_gusts_10m` | Solo en el dominio nórdico | El viento en ruta. Tiempo adverso | AEMET (racha) en España |
| `surface_pressure` | `air_pressure_at_sea_level` + la altitud de `geometry` | El WBGT (mínimo) | Fórmula barométrica |
| Varios puntos en 1 llamada | 1 petición por punto | Rutas y comparativa | ≤ 5 a la vez; caché por coordenada |
| El pasado al momento (`past_hours`, forecast de 92 días) | ERA5 a los **~5–6 días** | El clima de una actividad recién subida | «Clima pendiente», o AEMET a menos de 24 h en España (opción) |
| `sunrise`, `sunset`, `is_day` | Calculados (NOAA, `luz.ts`) | Nada | Y de paso dejar **un** algoritmo solar: hoy hay dos, Michalsky en `wbgt.ts` y NOAA en `luz.ts` |
| `best_match` (modelos regionales) | El modelo de MET (no he comprobado cuál usa en el sur de Europa) | Matices locales | — |
| Geocoding mundial en un proveedor | CartoCiudad + Nominatim | Dos servicios | Un solo módulo `lugares.ts` (§5) |

---

## 5. Plan de integración

### 5.1 Un concepto, un sitio: el proveedor

Hoy `open-meteo.ts` es a la vez «el tiempo» y «Open-Meteo». La propuesta separa **qué** se pide de **a quién** se le pide. Las pantallas y los crons **no saben qué servicio hay detrás**.

```
lib/meteo/proveedor.ts         (ESPEJO) La ÚNICA puerta al tiempo. Tipos, elección de la fuente, caché, condicionEn
lib/meteo/atribucion.ts        (ESPEJO) Tabla fuente → {texto, url, licencia, modificado}. La ÚNICA de las atribuciones
lib/meteo/fuentes/met-norway.ts   (ESPEJO) Adaptador de la previsión
lib/meteo/fuentes/era5.ts         (ESPEJO) Adaptador del pasado: pedir / recoger (cola del CDS)
lib/meteo/fuentes/aemet.ts        (ESPEJO, fase 2) Adaptador de España
lib/meteo/fuentes/open-meteo.ts   (ESPEJO) El open-meteo.ts de hoy, que se queda como adaptador y solo se usa con OPEN_METEO_HOST o la clave (plan B)
lib/meteo/radiacion-estimada.ts   (ESPEJO, puro, con test)
lib/meteo/lugares.ts           (ESPEJO) Buscar pueblos: CartoCiudad (ES) + Nominatim (fuera). Sustituye a geocoding.ts y localidad.ts
```

Boceto de la interfaz (no es código final):

```ts
export type FuenteMeteo = "met-norway" | "aemet" | "era5" | "open-meteo";
export interface HoraMeteo { instante: string; pasoH: 1 | 3 | 6; condicion: CondicionMeteo }
export interface SerieMeteo { fuente: FuenteMeteo; horas: HoraMeteo[]; capturadoEn: string; caducaEn: string }

export function previsionDe(puntos: readonly PuntoMeteo[]): Promise<Resultado<SerieMeteo[]>>;  // (1) y (2)
export function condicionEn(serie: SerieMeteo, instanteIso: string): CondicionMeteo | null;    // sustituye a obtenerCondicionEn
export function horizonte(): { horarioH: number; dias: number };                               // MET: 60 h / 9 días
export function pedirPasado(p: PuntoMeteo, desde: string, hasta: string): Promise<Resultado<{ ticket: string }>>; // (3a) y (3b), ERA5
export function recogerPasado(ticket: string): Promise<Resultado<SerieMeteo | "en-cola">>;
```

Cambios en `tipos.ts`: `pasoH`, `fuente` y `radiacionEstimada: boolean`. `rachaKmh` y `probPrecipitacionPct` ya admiten `null`.

**La trampa que hay que deshacer:** `climaDeLasHoras` (`prevision-de-la-sede.ts`) y `horasDeLaCita` (`cron-chat.ts`) cuentan las horas **por posición** (el elemento `[i]` es «ahora + i h»). Con pasos de 6 h eso ya no vale: hay que buscar **por instante** (`condicionEn`).

**La elección**, en un solo sitio: `METEO_FUENTE=met-norway` por defecto. Con `OPEN_METEO_HOST` (servidor propio) o la clave de pago, `open-meteo`. El cerrojo M-6 (`sinClaveComercial`) se mueve aquí y cubre **todas** las llamadas, también la de Nexo que hoy se escapa (§0, punto 2).

### 5.2 Ficheros que cambian

| Repo | Fichero | Cambio |
|---|---|---|
| los dos | `lib/meteo/open-meteo.ts` | Pasa a `fuentes/open-meteo.ts`. Fuera de ella no se importa. `ATRIBUCION_OPEN_METEO*` pasa a `atribucion.ts` |
| los dos | `lib/meteo/tipos.ts`, `wbgt.ts` | Lo de §5.1. `wbgt.ts` exporta la geometría solar y añade el motivo «radiación estimada» |
| los dos | `lib/meteo/historico.ts` + `lib/actividades/clima-queries.ts` | El clima se **rellena con un cron** (ERA5, actividades de ≥ 6 días sin clima), no al abrir. `actividad_clima` gana `fuente`. **Migración:** `estado` (pendiente / en cola con el ticket / hecho / sin datos) |
| entrenador | `lib/preparacion-carrera/prevision-de-la-sede.ts`, `motor/servidor.ts`, `regenerar-d7.ts` | `previsionDe` + búsqueda por instante. `fuente` desde `atribucion.ts`. Valorar el refresco a D-2 |
| entrenador | `lib/grupo-chat/cron-chat.ts`, `lib/meteo/tiempo-adverso.ts`, `app/api/cron/grupo*/route.ts` | Por instante. Umbrales sin racha ni % de lluvia |
| entrenador | **Nuevo** `scripts/clima-tipico-era5.ts` | (3b) Una vez al año por carrera → `clima_tipico` con WBGT p50/p90 y su fuente. Sin tocar el agua oficial |
| entrenador | `lib/meteo/geocoding.ts` | **Se borra** en el mismo paso: `lugares.ts` |
| entrenador | `lib/preparacion-carrera/coordenadas.ts`, `scripts/importar-catalogo-carreras.ts` | Fuera la rama de Open-Meteo: Nominatim siempre, con el User-Agent de contacto (el de hoy, *«contacto vía github»*, no vale) |
| entrenador | `components/preparacion-carrera/informe-carrera.tsx`, `informe-impreso.tsx`, `guia-carrera.tsx`, `competiciones/[id]/page.tsx`, `imprimir/page.tsx`, `components/competiciones/revision.tsx`, `components/actividades/detalle-del-recorrido.tsx` | La atribución sale de `atribucion.ts` según la `fuente` del dato. **Desaparece el `href` escrito a mano** |
| Nexo | `lib/meteo/prevision-del-dia.ts` | `pedir` y `urlDeVariosSitios` → `previsionDe`. Fuera `daily=sunrise,sunset` e `is_day` (se calculan). Los tramos de 6 h se pintan como tramos (`tira-de-horas.ts`, `mejor-hora.ts`, `ventanas-secas.ts`) |
| Nexo | `prevision-de-la-ruta.ts`, `rejilla-de-la-ruta.ts` | `REJILLA.maxPuntos` de 40 a ~12 |
| Nexo | `components/hoy/ajuste-calor-actions.ts`, `app/(app)/donde-entrenar/acciones-rutas.ts` | `condicionEn(serie)`: sin petición propia |
| Nexo | `lib/meteo/localidad.ts`, `components/meteo/sitios-actions.ts` | `buscarLocalidades` → `lugares.ts` (se borra el duplicado) |
| Nexo | `components/meteo/pie-del-tiempo.tsx`, `components/rutas/pie-de-la-ruta.tsx`, `components/grupo-chat/hoja-de-la-cita.tsx`, `components/actividades/detalle-del-recorrido.tsx` y las ~10 pantallas con `ATRIBUCION_OPEN_METEO_ENLACE` | Un solo pie, alimentado por `atribucion.ts` |
| Nexo | `.env.example`, `app/privacidad/page.tsx`, `app/aviso-legal/page.tsx`, `lib/ayuda/glosario.ts` | Open-Meteo (Suiza) pasa a MET Norway (Noruega, EEE), Copernicus/ECMWF (UE), AEMET, CartoCiudad y OSM. Coordenadas a 2 decimales |
| entrenador | `docs/legal/proveedores.md`, `docs/legal/preparar-carrera/EIPD.md`, `REGISTRO.md`, `VALIDACION-SALUD-CONSUMO.md` §6.1 | Proveedores nuevos. **M-6 se cierra** porque ya no se depende de la clave |
| los dos | Tests | `met-norway.test.ts` con respuestas reales grabadas (Madrid y Kalmar: dominio global y nórdico). `era5.test.ts` con un CSV grabado. Se re-graban al aplicar. `espejo:check` (Nexo) verifica los espejos por la cabecera `// ESPEJO de …` |

**Orden** (cada paso retira lo viejo en el mismo commit, con `git grep`):

- **F0 (hoy, 1 línea):** cerrojo M-6 en el `pedir` de Nexo.
- **F1:** `proveedor` + MET + búsqueda por instante + radiación estimada.
- **F2:** `lugares.ts`.
- **F3:** ERA5: el cron de actividades y el script del clima típico.
- **F4:** validar el WBGT estimado con ERA5.
- **F5:** AEMET, cuando haya clave.
- **F6:** legal y atribuciones.

### 5.3 Caché y límites

| Fuente | Regla | Cómo |
|---|---|---|
| MET Norway | Fuera del dominio nórdico, la misma petición **no antes de 3 h** y nunca antes de `Expires` (medido: ~30 min). Dentro del nórdico, 30 min | `fetch` GET con `next: { revalidate: 10800 }` y la cabecera `User-Agent`. La clave de caché es **lat/lon a 2 decimales, sin «hoy»** en la URL, así la comparten la cabecera, Hoy, la sesión, el calor, los bucles y la cita. ≤ 5 peticiones a la vez. Con nuestro volumen (~500 al día), lejísimos de 20/s |
| MET, **opcional** | Una caché **compartida por las dos apps** | Tabla `meteo_cache` en Supabase (`fuente`, `lat2`, `lon2`, `serie`, `last_modified`, `caduca_en`) con `If-Modified-Since`. Solo si el tráfico crece: hoy la caché de Next por app basta |
| ERA5 | **Pedir una vez y guardar para siempre**: el pasado no cambia (salvo ERA5T → ERA5 final, sin importancia para nosotros) | `actividad_clima` y `clima_tipico`. El cron pide en una pasada y recoge en la siguiente |
| AEMET (F5) | Por municipio y por pasada del modelo | 6 h. 40/min por clave†; cada consulta gasta 2 peticiones |
| CartoCiudad y Nominatim | 24 h, como hoy | Nominatim: ≤ 1/s y nunca autocompletar (hoy no lo hacemos). El importador ya pausa 1,1 s |
| User-Agent (MET y Nominatim) | Debe **identificar la app con un contacto** | `entrenos/1.0 (+<web de la app>)`. Lo decide el dueño (P5) |

### 5.4 Atribución en el PDF y en la app

Una tabla en `atribucion.ts`. Cada dato lleva su `fuente` y el pie se pinta desde ahí: nada escrito a mano.

| Fuente | Texto (app y PDF) | Enlace | Cuándo |
|---|---|---|---|
| MET Norway | «Previsión: basada en datos de MET Norway (CC BY 4.0). WBGT y ritmos calculados por nosotros.» | api.met.no | Toda la previsión |
| ERA5 | «Clima: ERA5 de Copernicus/ECMWF (CC BY 4.0), modificado: WBGT calculado por nosotros.» + año | DOI 10.24381/1cf1ad76 | El clima de las actividades y el clima típico calculado |
| AEMET (F5) | «Fuente: AEMET» + fecha de la última actualización del dato | aemet.es | Lo que venga de AEMET |
| CartoCiudad | «CartoCiudad © IGN/CNIG (CC BY 4.0)» | cartociudad.es | Junto al buscador |
| OSM / Nominatim | «© OpenStreetMap contributors» | osm.org/copyright | El buscador fuera de España y el catálogo (ya existe el pie OSM) |
| Clima típico de la web oficial | La URL de la fuente, como hoy | — | El catálogo |

**En el PDF**, la sección «Fuentes» del informe A4 (`informe-impreso.tsx`) y la de la guía llevan **la URL visible**, porque en papel no hay enlace. La regla de CC BY es la misma que ya aplica `informe-carrera.tsx`: crédito, licencia e indicación del cambio.

---

## 6. Riesgos y huecos

- **ERA5 *timeseries* es experimental** (foro del ECMWF) y la ficha no lista sus variables. Antes de F3 hay que hacer una petición de prueba con la cuenta del dueño: comprobar que trae `ssrd`, el punto de rocío, el viento y la presión. Si no los trae, se usa el ERA5 completo (`reanalysis-era5-single-levels`, con un área mínima), que es más lento, o el plan B.
- **La cuenta del CDS y la clave de AEMET las crea el dueño.** Yo no he creado ninguna.
- **El WBGT con radiación estimada no está medido.** Hasta F4 va con su motivo y con la confianza que decida el dueño.
- **Sin SLA en nada gratis.** Ya hoy, un fallo deja la pantalla «sin previsión» y no la tumba; eso se conserva.
- † Sin comprobar hoy: el cupo de AEMET (FAQ en PDF), las condiciones de Bright Sky y los precios de Hetzner y de Open-Meteo de pago (son del 28-nov).

---

## 7. Decisiones del dueño (encuesta)

La recomendada va primero en cada pregunta.

**P1 · ¿De dónde sale la previsión (carrera, grupo y Nexo)?**

1. **MET Norway, 0 €** *(recomendada)*
2. Open-Meteo en un servidor propio, 0 € (Oracle): todo igual que hoy menos el % de lluvia, con un servidor que mantener.
3. Open-Meteo Standard, 29 €/mes†: nada cambia.

**P2 · ¿AEMET para España (% de lluvia, racha y tormenta)?**

1. **Sí, en la fase 2, cuando tenga la clave** *(recomendada)*
2. Desde el principio.
3. No.

**P3 · El clima de una actividad pasada**

1. **ERA5 a los 6 días, global y con radiación; hasta entonces, «pendiente»** *(recomendada)*
2. ERA5 + la observación de AEMET a menos de 24 h en España (dos fuentes).
3. Dejar de calcularlo.

**P4 · ¿El clima típico de la carrera con ERA5 (con WBGT típico)?**

1. **Sí, con un script anual; la web oficial manda cuando la hay** *(recomendada)*
2. No: solo la web oficial, como hoy.

**P5 · El contacto del User-Agent** (obligatorio para MET y Nominatim)

1. **La web de la app** *(recomendada)*
2. Un correo genérico.

**P6 · ¿Refrescar el clima de la carrera a D-2 (ya por horas con MET)?**

1. **Sí, como dato a la vista del entrenador, sin versión nueva** *(recomendada)*
2. No.

**Ahora mismo, se decida lo que se decida:**

- F0: el cerrojo en el `pedir` de Nexo.
- Comprobar si `OPEN_METEO_API_KEY` está en Vercel en las dos apps.

---

## Fuentes (consultadas el 29-nov-2026)

- MET Norway: [TermsOfService](https://api.met.no/doc/TermsOfService) (rev. 5-nov-2026) · [License](https://api.met.no/doc/License) · [Licensing and crediting](https://www.met.no/en/free-meteorological-data/Licensing-and-crediting) · [Locationforecast](https://api.met.no/weatherapi/locationforecast/2.0/documentation) · [datamodel](https://docs.api.met.no/doc/locationforecast/datamodel). Peticiones reales a `…/complete` en Madrid, Klagenfurt, Kalmar y Tallin, hacia las 18:20 UTC.
- AEMET: [nota legal](https://www.aemet.es/es/nota_legal) · [OpenData info](https://opendata.aemet.es/centrodedescargas/info) · [especificación de la API](https://opendata.aemet.es/AEMET_OpenData_specification.json).
- ECMWF: [open data](https://www.ecmwf.int/en/forecasts/datasets/open-data) · [terms](https://apps.ecmwf.int/datasets/licences/general/).
- Copernicus: [ERA5 timeseries (CDS)](https://cds.climate.copernicus.eu/datasets/reanalysis-era5-single-levels-timeseries) · [ERA5 documentation](https://confluence.ecmwf.int/display/CKB/ERA5%3A+data+documentation) · [CC-BY rev. 1](https://ewds.climate.copernicus.eu/licences/cc-by) · [cambio de licencia, 2-jul-2025](https://forum.ecmwf.int/t/cc-by-licence-to-replace-licence-to-use-copernicus-products-on-02-july-2025/13464).
- Météo-France / Etalab: [Licence Ouverte 2.0](https://static.data.gouv.fr/resources/licence-ouverte-2-0/20260909-072646/etalab-licence-ouverte-v2.0.pdf) · [apertura de datos, 1-ene-2024](https://www.ecologie.gouv.fr/ouverture-des-donnees-publiques-du-ministere-au-1er-janvier-2024-toutes-donnees-publiques-meteo).
- Open-Meteo: [terms](https://open-meteo.com/en/terms) · [getting-started](https://github.com/open-meteo/open-meteo/blob/main/docs/getting-started.md) · [open-data](https://github.com/open-meteo/open-data).
- Bright Sky: [GitHub](https://github.com/jdemaeyer/brightsky) (brightsky.dev no respondió).
- Nominatim: [usage policy](https://operations.osmfoundation.org/policies/nominatim/).
- CartoCiudad: [Servicios web de CartoCiudad, 26-11-2026, §4](https://www.idee.es/resources/documentos/Cartociudad/CartoCiudad_ServiciosWeb.pdf).
