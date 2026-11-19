# Reimportar los .FIT de TrainingPeaks para medir segmentos en el histórico

> 19-nov-2026. Estudio en solo lectura (código de las dos apps, base de
> producción con `SELECT` de esquema y recuentos, índice de los ZIP del disco
> del dueño sin abrir su contenido, ayuda y términos de TrainingPeaks en la
> web). **No se ha tocado código ni base.** Es la decisión D4 de
> [`MIS-SEGMENTOS.md`](MIS-SEGMENTOS.md) («empezar con icu y reimportar los
> .FIT en el último paso») bajada a tierra. Ningún dato personal aquí: solo
> recuentos; los atletas van numerados.
>
> **Lo que cambia el encargo:** no hay que construir un importador de .FIT.
> **Ya existe** (F5 del importador, 15/25-oct), lee los ZIP en el navegador con
> `fit-file-parser` y ya construye, por cada fichero, la MISMA serie de la que
> sale la traza resumida. Y **los ZIP originales siguen en el disco** (15 ZIP,
> 4.637 `.fit.gz`, 403 MB). «Reimportar» es volver a soltar esos ZIP en la
> pantalla que ya hay, con un paso accesorio más.

---

## 1. Cómo entró lo de TrainingPeaks (medido)

### 1.1 El camino

| Pieza | Dónde | Qué hace |
|---|---|---|
| Origen | TrainingPeaks → cuenta del atleta → *Settings* → *Export Data* (el entrenador entra atleta por atleta) | Dos ZIP por atleta y temporada: `WorkoutExport-…zip` (el `workouts.csv`, 25-40 KB) y `WorkoutFileExport-…zip` (un `.fit.gz` por sesión). Sin API, sin scraping, sin captura del navegador |
| Guía del entrenador | [`docs/importar-trainingpeaks.md`](../../importar-trainingpeaks.md) | Fechas (1-nov → 31-oct), no renombrar el ZIP |
| Diseño | [`docs/specs/importador-tp-atletas/propuesta.md`](../importador-tp-atletas/propuesta.md) (§F5 los .FIT); legal en [`trainingpeaks-export/importacion.md`](../trainingpeaks-export/importacion.md) §5 | — |
| Pantalla | `/athletes/importar` (`components/athletes/importar-tp/importar-tp.tsx`, acciones en `app/(app)/athletes/importar/importar-actions.ts`) | Tres pasos: atletas · ficheros · pasada en seco → importar. Deshacer por sello |
| Abrir el ZIP | `lib/workouts/tp-zip.ts` + `lib/importacion-tp/leer-fichero.ts` | En el NAVEGADOR, por trozos (`File.slice`), fichero a fichero. **El ZIP no viaja** (una server action admite 1 MB) |
| Leer cada .FIT | `lib/importacion-tp/fichero-de-entreno.ts` (`leerEntreno`) | `fit-file-parser` 6.2.2 (MIT) con CRC comprobado. Saca día local, deporte, duración, MMP, NP, ritmo y el **detalle reconstruido** |
| La serie | `lib/actividades/serie.ts` (`serieDeRegistrosFit`) | Los `record` del FIT → `compactarStreams` (cubos de 1 s) → `SerieActividad`: `t`, `distancia`, `lat`, `lng`, `altitud`, `fc`, `vatios`, `cadencia`. **Es la entrada exacta de `trazaResumidaDeLaSerie`** |
| Casar fichero ↔ sesión | `lib/importacion-tp/casar-entrenos.ts` → `emparejarTp` (`lib/actividades/fusion.ts`) | Mismo día local + misma familia de deporte + duración ±10 % o ±180 s; la más cercana; uno a uno. El servidor vuelve a casar contra lo guardado |
| Guardar | `entrenos-core.ts` (MMP/NP/ritmo), `detalles-core.ts` (detalle) | Por llamadas de días enteros; lo ya guardado no se pisa |

### 1.2 Tablas (migraciones)

| Tabla | Migración | Qué guarda | Filas hoy |
|---|---|---|---|
| `tp_importaciones` | `20261014130100` | El sello de cada importación (consentimiento, deshacer) | 11 (3 deshechas) |
| `trainingpeaks_activities` | `20261014140000` | Una fila por sesión hecha del CSV. Id `tp-<uuid>` (6.560 de 6.560 con ese formato). **Sin hora**: `start_date_local` es una columna generada = medianoche UTC de `workout_day` (0 filas con otra hora) | **6.560**, 11 atletas, 2024-07-01 → 2026-10-23 |
| `trainingpeaks_mmp` | `20261015150000` (+ NP `20261021100000`, ritmo) | Del .FIT: MMP, NP y ritmo | 3.470 (6 atletas; 2.201 con MMP, 1.889 con ritmo) |
| `trainingpeaks_detalle` | `20261025100000` | Del .FIT: `detalle jsonb` (ver 1.4) | **479** (1 atleta, 1 importación, toda del 26-oct) |
| `actividad_trazas` | `20261118110000` | La traza resumida. Su CHECK de id ya admite `tp-<uuid>` y su RLS ya deja al entrenador insertar la de una sesión de TP de su atleta | 174, **0 de TP** |

Las 4.379 «bici y carrera» del encargo son correctas (Run 2.209 + Ride 2.161 +
MTB 9); el total con nado (1.783), fuerza (338) y otros es 6.560.

### 1.3 Por año y deporte (`trainingpeaks_activities`)

| Año | Deporte | Sesiones | Con fila de .FIT (`trainingpeaks_mmp`) | Con detalle | Con `traza` |
|---|---|---|---|---|---|
| 2024 | bici | 239 | 132 | 24 | 24 |
| 2024 | carrera | 251 | 177 | 26 | 26 |
| 2024 | nado / otro | 203 / 54 | 0 | 0 | 0 |
| 2025 | bici | 1.099 | 815 | 111 | 111 |
| 2025 | carrera | 1.144 | 1.001 | 128 | 127 |
| 2025 | nado / otro | 903 / 181 | 0 | 0 | 0 |
| 2026 | bici | 832 | 634 | 83 | 78 |
| 2026 | carrera | 814 | 711 | 107 | 105 |
| 2026 | nado / otro | 677 / 163 | 0 | 0 | 0 |
| **Total bici + carrera** | | **4.379** | **3.470** | **479** | **471** |

La fila de `trainingpeaks_mmp` solo existe si el fichero traía vatios o ritmo:
cuenta por lo bajo los ficheros casados (en el atleta 7: 323 filas de MMP y 479
detalles).

### 1.4 Por atleta (numerados por volumen; sin nombres)

| Atleta | Sesiones TP | Bici + carrera | Con fila de .FIT | Con detalle | Con traza | Rango TP | icu (actividades / trazas) | icu desde |
|---|---|---|---|---|---|---|---|---|
| 1 | 1.388 | 817 | 780 | 0 | 0 | nov-24 → oct-26 | 140 / 139 | 27-jul-26 |
| 2 | 1.155 | 685 | 654 | 0 | 0 | nov-24 → oct-26 | 17 / 12 | 27-oct-26 |
| 3 | 1.078 | 740 | 681 | 0 | 0 | nov-24 → oct-26 | 24 / 21 | 26-oct-26 |
| 4 | 1.006 | 602 | 547 | 0 | 0 | nov-24 → oct-26 | 0 | — |
| 5 | 757 | 558 | 485 | 0 | 0 | nov-24 → oct-26 | 0 | — |
| 6 | 634 | 460 | **0** | 0 | 0 | **jul-24 → jun-26** | 0 | — |
| 7 | 486 | 480 | 323 | **479** | **471** | nov-24 → oct-26 | 0 | — |
| 8-11 | 11-16 cada uno | 8-10 | 0 | 0 | 0 | oct-26 | 0-3 | — |

**Por qué solo un atleta tiene detalle:** los .FIT de los atletas 1-5 se
leyeron entre el 20 y el 24 de octubre (sus filas de MMP son de esas fechas);
`trainingpeaks_detalle` nació el 25 y solo el atleta 7 se importó después (26-oct).
No es un fallo de lectura: volver a soltar los mismos ZIP les pondría el detalle
(el guardado no pisa lo que hay y añade lo que falta).

**Qué lleva `detalle`** (versión `v` = 1 en las 479): `salida`
(`instante`, `lat`, `lng`), `traza`, `altitud`, `parciales`, `vueltas`,
`largos`, `piscina_m`.

| Clave | Con dato | Nota |
|---|---|---|
| `salida.instante` | 479 | **La hora real del comienzo** (la sesión de TP no la tiene). En las 479 su día en hora de Madrid es el `workout_day` de la sesión: 0 descuadres |
| `traza` | 471 (Ride 213 de 218, Run 258 de 261) | Polilínea sola, ≤ 500 puntos, 1.057 caracteres de media (máx. 1.899). **Sin tiempo por vértice** |
| `altitud`, `parciales` | 471 | — |
| `vueltas` | 253 | — |
| `largos` | 0 | Ese atleta no tiene nado importado con fichero |
| Tamaño | 3,6 KB de media | Tabla entera: 2,2 MB |

### 1.5 Los ficheros originales: SIGUEN en el disco

Buscado en los dos repos y en Escritorio, Descargas, Documentos y OneDrive del
equipo del dueño (por patrón de nombre y extensión; de los ZIP solo se leyó el
índice):

| Dónde | Qué | Cuántos | Tamaño |
|---|---|---|---|
| Carpeta **Descargas** | `WorkoutFileExport-*.zip` (los .FIT) | **15 ZIP, 4.637 entradas, todas `.fit.gz`**, sin subcarpetas, 0 TCX/PWX/GPX | **403 MB** |
| Carpeta Descargas | `WorkoutExport-*.zip` (los CSV) | 23 | 0,5 MB |
| `tests/fixtures/` (y una copia de trabajo vieja) | 2 ZIP de muestra inventados + `fit-sintetico.ts` | 2 | KB |
| Documentos / OneDrive › Zwift | `.fit` de rodillo, no vienen de TP | 22 | 3 MB |
| Repos (`entrenos-online`, `entrenos-atleta`) | Ningún .FIT real | 0 | — |
| Supabase Storage | 4 cubos, 42 objetos, 2,5 MB: nada de esto | 0 | — |

Los 15 ZIP de ficheros, por persona (letras; no se han cruzado con nombres):

| Persona | ZIP | Rangos | Ficheros | MB | Bajados |
|---|---|---|---|---|---|
| A | 2 | nov-24 → oct-25 · nov-25 → oct-26 | 315 + 216 | 23 + 15 | 23-oct |
| B | 2 | ídem | 324 + 269 | 24 + 19 | 23-oct |
| C | 2 | ídem | 396 + 376 | 40 + 43 | 20-oct |
| D | 2 | ídem | 361 + 329 | 29 + 22 | 20-oct |
| E | 2 | ídem | 468 + 427 | 53 + 53 | 20-oct |
| F | 2 | ídem | 225 + 255 | 10 + 13 | 24-oct |
| G | 3 | **jul-23 → jul-24 · jul-24 → jul-25** · 3 días de may-26 | 401 + 271 + 4 | 24 + 27 + 0 | 22-jul y 10-may |

- A-F son seis personas con dos temporadas completas: **3.961 ficheros**. Casan
  en número con los seis atletas que tienen filas de .FIT en la base (1-5 y 7).
- G es la única con corte del 1-jul, como el atleta 6 (el único con ese rango en
  la base y con 0 filas de .FIT): **sus ficheros nunca se importaron**, y del
  rango jul-25 → jun-26 **no hay ZIP de ficheros en el disco** (hay que volver a
  pedirlo a TrainingPeaks). El ZIP jul-23 → jul-24 cae antes de su primera
  sesión guardada: no casaría con nada.
- Un `.fit.gz` pesa 87 KB de media; descomprimido, 145 KB (medido en un ZIP de
  315 ficheros: 24,9 MB → 45,7 MB). Los 4.637, ~740 MB descomprimidos.
- **Están en una carpeta de descargas, sin copia conocida.** Es lo primero que
  hay que arreglar (decisión R2).

---

## 2. Qué hace falta para reimportar

### 2.1 De dónde salen los ficheros

| Vía | Qué da | Límites | Estado |
|---|---|---|---|
| **Los ZIP que ya están en Descargas** | 6 atletas × 2 temporadas + 1 atleta parcial | — | Disponible hoy |
| TrainingPeaks › *Export Data* › ficheros de entreno | Los ficheros del rango, cada uno en el formato en que se subió | **12 meses o menos por descarga**; su guía avisa de que pedir más de un año «probablemente» corte el navegador. Lo hace el atleta o su entrenador desde los ajustes de la cuenta de cada atleta. No hay exportación del grupo entero | Para el ZIP que falta (persona G) y para atletas nuevos |
| TrainingPeaks › un entreno › descargar el fichero | El original de UNA sesión | A mano, una a una | Solo para huecos sueltos |
| API de TrainingPeaks | — | Cerrada sin acuerdo comercial (`importacion.md` §2) | Descartada |
| Exportación de la cuenta de Garmin del propio atleta | Sus .FIT originales | NO VERIFICADO (formato y nombres del ZIP) | Reserva, si un atleta ya no tiene TrainingPeaks |

La ayuda de TrainingPeaks no dice en qué formato salen los ficheros más allá de
«el mismo en que se subieron»; lo medido es que los 4.637 son `.fit.gz`. Un
atleta con un reloj que suba TCX o PWX daría ficheros que hoy no se leen (se
cuentan como «no se leen», no se pierden en silencio).

### 2.2 Licencia y términos

Términos de uso de TrainingPeaks, **versión del 28-jul-2026** (leída hoy; las
cláusulas que analizó `importacion.md` §5 sobre la versión de ene-2025 siguen
con el mismo número y el mismo sentido):

| Cláusula | Qué dice (resumido) | Para esto |
|---|---|---|
| §16 Contenido del usuario | El usuario conserva sus derechos sobre lo que sube («You retain all rights in and to your User Content.») | A favor: el fichero del reloj es del atleta |
| §8 Cuenta de atleta entrenado, §7 | Es el entrenador, no TrainingPeaks, quien responde de tener el permiso del atleta para acceder, descargar y compartir sus datos, y de las leyes de privacidad, también cuando la relación termina | El consentimiento es cosa nuestra (2.9) |
| §18 Licencia de contenido | La descarga es para uso personal (o, si eres entrenador, para tus atletas vinculados); sin minería de datos ni medios automáticos | La descarga a mano por *Export Data* cabe; un robot que descargue, no |
| §23 Obligaciones | Prohíbe usar el servicio para desarrollar o dar un producto competidor, y acceder por medios que no sean su interfaz | **La zona gris de siempre** (`importacion.md` §5.2). No cambia con este paso: no se descarga nada nuevo salvo un ZIP, y por la vía oficial |

Resumen: **no añade riesgo al que ya se aceptó** al importar el histórico
(auditoría de cumplimiento del 10-nov, T-06). Esto no es opinión legal.

Otras licencias: `fit-file-parser` es MIT (ya dependencia, `package.json`); el
SDK de Garmin se descartó el 16-oct por su licencia y no vuelve. La licencia de
la API de Garmin (§5.2(o)) no aplica: estos ficheros no llegan por su API, los
exporta el atleta o su entrenador de TrainingPeaks.

### 2.3 El lector

| Opción | Licencia | Veredicto |
|---|---|---|
| **`fit-file-parser` 6.2.2** | MIT | **Ya está, ya lee estos mismos ZIP y tiene tests.** Convierte la posición de semicírculos a grados, da instantes como `Date` (UTC), distancia y altitud en metros, velocidad en m/s; lleva la cuenta de las pausas con los eventos del cronómetro. No se cambia |
| `@garmin/fitsdk` | FIT Protocol License | Descartado (decisión del dueño, 16-oct; `propuesta.md` §F5) |
| `fit-decoder`, `parse-fit` | MIT | No aportan nada sobre el que hay |
| Servicio de pago | — | No hace falta ninguno |

### 2.4 Del registro del FIT al contrato de la traza resumida

`leerEntreno` ya llama a `serieDeRegistrosFit(conTiempo)` para el detalle. La
traza es **una línea más** sobre esa misma serie
(`trazaResumidaDeLaSerie(serie)` → `filaDeLaTraza`), sin volver a leer el
fichero.

| Canal de la traza | Campo del `record` del FIT | Unidad tras el lector | Estado |
|---|---|---|---|
| `polilinea` | `position_lat`, `position_long` | grados (6 decimales en la serie) | Hecho. Las posiciones inválidas las quita `esPosicion` |
| `t_s` | `timestamp` − el del primer registro | s (reloj de pared) | Hecho |
| `d_m` | `distance`; si falta, integra `enhanced_speed`/`speed`; si falta, la del propio GPS | m, acumulada, nunca baja, puesta a 0 al empezar | Hecho |
| `alt_m` | `enhanced_altitude` ?? `altitude` | m | Hecho |
| `trabajo_j`, `np4` | `power` | W | Hecho (la misma ventana de 30 s) |
| `latidos` | `heart_rate` | ppm | Hecho |
| `ciclos` | `cadence` | rpm (bici) / pasos por minuto de UNA pierna (carrera, según reloj) | Hecho; ninguna pantalla enseña la cadencia de un paso en carrera |
| `mov_s` | **huecos entre registros**: un hueco > `PAUSA_S` (10 s) es pausa (`dtEnMarcha`) | s | **A medir** (abajo) |
| ¿Recorrido de verdad? | `session.sub_sport` ∈ rodillo, cinta, virtual → sin traza; y GPS que no se aleja 50 m (`gpsQuietoM`) | — | `enInterior` ya existe en `leerEntreno`; hay que pasárselo a la traza |
| Inicio | `session.start_time` (ya es `inicioMs` y `detalle.salida.instante`) | UTC | Ver «origen del tiempo» |

Tres cosas que NO están resueltas y hay que mirar con ficheros reales:

1. **`mov_s` y los eventos del cronómetro.** El contrato define la pausa por
   hueco (> 10 s sin muestra), igual que con icu. En un reloj a 1 Hz con
   autopausa coincide con el cronómetro. Con «grabación inteligente» (una
   muestra cada 1-8 s, a veces más) un hueco largo EN MARCHA contaría como
   pausa: el tiempo del paso (reloj de pared) no cambia, pero el paso saldría
   marcado `con_pausa` sin serlo y fuera del «Mejor». Se mide comparando el
   `mov_s` final con `session.total_timer_time`. Si no cuadra, el arreglo es que
   `serieDeRegistrosFit` marque las pausas con los eventos `timer`
   (`stop_all`/`start`, que el lector ya entrega) — sin cambiar el contrato.
2. **Origen del tiempo.** `t_s` cuenta desde el PRIMER registro; el instante
   que se guarda es `session.start_time`. Si se llevan unos segundos, la fecha
   de cada paso se desplaza eso (su duración, no). Se mide; si pasa de 1-2 s, el
   origen de la traza de un FIT debe ser el del primer registro.
3. **Multideporte.** Un fichero con varias sesiones de deportes distintos
   (triatlón) da UNA serie con nado, T1, bici, T2 y carrera. Primera versión:
   **sin traza** (se cuentan); partirlo por sesión es otro trabajo.

### 2.5 Casar el fichero con su sesión guardada

No hay regla nueva: `casarEntrenos` (día local + familia + duración, uno a uno).
El día local sale del propio reloj (`activity.local_timestamp`), no del navegador.

Evidencia de que funciona con ficheros reales (atleta 7): 479 de sus 480
salidas de bici y carrera tienen detalle, y en las 479 el día del instante del
fichero es el `workout_day` de la sesión. Lo que no está medido: los días de
doble sesión del mismo deporte y duración parecida (se reparten por la duración
más cercana; un cruce pondría la traza en la sesión hermana del mismo día).

**La hora de un paso.** `segmento_pasos.inicio_at` necesita el instante real y
`trainingpeaks_activities` no lo tiene. Está en
`trainingpeaks_detalle.detalle.salida.instante`, que se escribe del mismo
fichero en el mismo paso de la importación. Regla propuesta: **una traza `tp-…`
solo se guarda si su sesión tiene detalle y el instante del detalle es el del
fichero que se está leyendo** (± 2 s); si no, se cuenta como «no casa con lo
guardado» y no se escribe. Así no hay una segunda copia de la hora (un concepto,
un sitio) y un cruce de ficheros entre dos importaciones no pasa en silencio.

### 2.6 Lo que ya está también en intervals.icu

| | |
|---|---|
| Ventana de solape | icu empieza el 27-jul-2026; TP llega al 23-oct-2026 |
| Bici y carrera de TP en esa ventana | 430 |
| De ellas, con una gemela de icu el mismo día y familia | **93** (aproximado por SQL, sin mirar la duración) |

La regla ya está escrita (`MIS-SEGMENTOS.md` §4.4): la sesión fundida
(`agruparFuentes`) tiene dos trazas y **manda la de icu**. En concreto:

- La traza `tp-…` de una gemela **se guarda igual** (93 × ~12 KB ≈ 1 MB): si
  icu corta lo de Garmin (anunciado, sin fecha) es la que queda.
- **Medir:** no se escriben pasos de una `tp-…` cuyo grupo ya tiene traza de
  icu; y si llega después una de icu para una sesión que solo tenía la de TP, al
  guardar sus pasos se quitan los de la gemela. Test: una sesión con dos fuentes
  da UN paso.
- **Pintar:** el mapa de Nexo (`lib/rutas/trazas-queries.ts`) lee hoy
  `actividad_trazas` y, aparte, `trainingpeaks_detalle.detalle->>'traza'`.
  Cuando existan trazas `tp-…` hay que leer UNA línea por sesión (la de
  `actividad_trazas` si está; la del detalle solo si no), en el mismo paso en
  que se empiecen a escribir. Si no, cada salida de TP se pinta dos veces.

### 2.7 Almacenamiento (regla «gratis»)

Medido sobre las 174 trazas reales de icu que ya hay (215 h de salidas):

| | Valor |
|---|---|
| Traza (polilínea + canales) | **11,8 KB de media**, mediana 8,3, p90 23,6, máx. 45 → **9,5 KB por hora** (el diseño estimaba 8,5) |
| Vértices | ~625 de media |
| Tabla con índices | 13,3 KB por fila |
| Horas de bici y carrera en TP | 5.463 h (4.213 h con fila de .FIT) |
| **Trazas esperadas** | 2.500-3.900 (según cuánto rodillo y cinta haya; en el atleta 7, el 98 % de sus salidas tiene recorrido) |
| **Crece `actividad_trazas`** | **35-60 MB** |
| De regalo: el detalle de los atletas 1-5 (~3.400 sesiones × 3,6 KB) | +12 MB |
| Base hoy / tope del plan gratis | 89 MB / 500 MB → quedaría en **~140-165 MB** |

¿Guardar los ficheros crudos?

| Opción | Coste | Veredicto |
|---|---|---|
| **No subirlos: se quedan en el disco del entrenador** (y TrainingPeaks los sigue teniendo mientras exista la cuenta) | 0 | **Recomendada.** Mover los 15 ZIP de Descargas a una carpeta con copia de seguridad |
| Subirlos a Supabase Storage | 403 MB hoy de 1 GB gratis (el 40 %), +~200 MB por año con estos 7 atletas, 50 MB por fichero (dos ZIP pasan de 50) | No cabe gratis a medio plazo; y es guardar GPS crudo de los atletas sin necesidad (minimización, RGPD 5.1.c) |
| Guardar la serie entera (1 Hz) en la base | ~60-180 KB por salida × ~3.500 ≈ 200-600 MB | No cabe |

Lo que se pierde por no guardar el crudo: si cambia `TRAZA_RESUMIDA.version`
(otra tolerancia, otro canal), las trazas de TP solo se rehacen volviendo a
soltar los ZIP. Por eso la copia de seguridad de los ZIP no es opcional.

Disco de la base: es una escritura grande en una instancia NANO
(`docs/qa/GUIA-presupuesto-disco-supabase.md`): atleta a atleta y fuera de las
horas de uso.

### 2.8 Dónde corre

| | A · La pantalla `/athletes/importar` que ya existe | B · Un script local con una carpeta |
|---|---|---|
| Quién lo lanza | El entrenador, soltando los ZIP | El dueño, en una terminal |
| Lectura del .FIT | Ya hecha, en el navegador | La misma función en Node (los tests ya la corren ahí) |
| Permisos | Sesión del entrenador + RLS (ya permite insertar la traza de una sesión de TP de su atleta) | Clave de servicio: se salta la RLS |
| Sello y deshacer | Los de la importación | No tendría |
| Casado | El del servidor, contra lo guardado | Habría que repetirlo fuera |
| Atletas nuevos mañana | Sale gratis: cada importación nueva ya trae la traza | Otro script cada vez |
| iPad | Sí (ya verificado para los .FIT) | No |

**Recomendada: A para escribir, y un script SOLO para medir antes** (§3, lee
ficheros y base, no escribe nada).

Lo que le falta a la pantalla (trabajo del paso R1):

1. `EntrenoLeido` gana `traza` (la fila sin ids, o `null`), calculada de la
   serie que `leerEntreno` ya tiene, respetando `enInterior` y el multideporte.
2. Un guardado accesorio nuevo, hermano de `detalles-core.ts`
   (`trazas-core.ts`): mismo casado, mismas llamadas por días enteros, escribe
   `actividad_trazas` con id `tp-<uuid>`. Va DESPUÉS del detalle (necesita su
   instante, 2.5).
3. **Tamaño de la llamada.** Una traza son 12 KB de media y hasta 46; con las
   20 por llamada del detalle se roza el MB de una server action en el peor
   caso. Trocear por BYTES (≤ ~400 KB) y por días enteros.
4. **Deshacer.** `actividad_trazas` no tiene sello y no cuelga de la sesión (no
   hay clave foránea a la actividad): al deshacer una importación sus trazas
   quedarían huérfanas. Propuesta: migración que solo añade
   `importacion_id uuid null` (vacío en las de icu) y `deshacer-core.ts` borra
   por sello y, además, las de las sesiones que borra. Al borrarse una traza sus
   pasos se van solos (la clave foránea de `segmento_pasos` ya es en cascada).
5. **La pasada en seco** cuenta las trazas («N recorridos nuevos · M ya
   estaban · K en interior») y el botón deja importar cuando lo único nuevo son
   recorridos. NO VERIFICADO si hoy deja pulsar «Importar» cuando sesiones y
   potencia ya estaban.
6. El texto del consentimiento (2.9).

Lo que le falta a «Mis segmentos» para medir sobre una traza `tp-…` (paso R2):
hoy `al-llegar.ts`, `historico.ts` (Nexo) y las lecturas de
`segmentos-queries.ts` sacan el tipo, el rodillo y el comienzo **solo de
`intervals_activities`**, y la función de la traída sin sesión
(`icu_traida_trazas_recientes`) también. Hace falta UNA pieza (ESPEJO) que dé
`ActividadParaMedir` para cualquier id: `i…` → `intervals_activities`;
`tp-…` → `trainingpeaks_activities.sport_type` +
`trainingpeaks_detalle.detalle.salida.instante`. Con ella, **un segmento creado
después encuentra el histórico de TP él solo** (su búsqueda recorre
`actividad_trazas` del atleta); para los segmentos que ya existan, «Buscar otra
vez». La red diaria (cron) no hace falta tocarla.

### 2.9 Privacidad

- La casilla que el entrenador acepta al importar (`consentimiento.ts`, versión
  `2026-10-14`) habla de «pulso, RPE, sensaciones y comentarios». **No nombra
  los recorridos**, y un recorrido empieza casi siempre en casa del atleta. Ya
  hay 471 trazas y 471 posiciones de salida importadas con ese texto.
- «Descargar mis datos» de Nexo ya incluye `trainingpeaks_detalle`,
  `trainingpeaks_mmp`, `actividad_trazas`, `segmentos` y `segmento_pasos`.
- Nadie del grupo ve trazas ni pasos (no hay policy que lo permita); no cambia.

---

## 3. Riesgos, incógnitas y lo que hay que medir primero

### 3.1 Riesgos

| # | Riesgo | Cuánto | Qué se hace |
|---|---|---|---|
| 1 | **Los ZIP se pierden** (están en Descargas, sin copia) | Alto si pasa: habría que volver a pedir 15 descargas a TP, y solo mientras cada atleta siga allí | Copia hoy (R2). No depende de nada más |
| 2 | TrainingPeaks cambia o quita *Export Data*, o el atleta se da de baja | Medio (`FASE2-MAPA-3D.md` anota un cambio de dueño de TP en jul-2026; sus términos se reeditaron el 28-jul-2026) | Pedir ya el ZIP que falta de la persona G |
| 3 | `mov_s` mal con «grabación inteligente» → pasos marcados `con_pausa` sin serlo | Desconocido | Medida M3 |
| 4 | Un fichero casa con la sesión hermana del mismo día | Bajo; desconocido en dobles sesiones | Regla del instante (2.5) + M1 |
| 5 | Doble recuento con icu (93 sesiones gemelas) | Seguro si no se trata | 2.6, con test |
| 6 | Doble línea en el mapa de Nexo | Seguro si no se trata | 2.6, en el mismo paso |
| 7 | GPS de relojes viejos (más ruido) → más `gps_dudoso` que con icu | Desconocido | M6 |
| 8 | Presupuesto de E/S de la base al escribir ~50 MB | Bajo si va por atletas | Atleta a atleta, de noche |
| 9 | Rehacer las trazas si cambia la versión del contrato | Cierto algún día | Guardar los ZIP; el guardado admite sustituir una traza de versión menor |
| 10 | Sin búsqueda de patentes sobre casar traza y segmento (ya anotado en `MIS-SEGMENTOS.md` §6.6) | No cambia con esto | — |

### 3.2 Lo que no se sabe (ninguna cifra de abajo existe todavía)

- Cuántos de los 3.961 ficheros tienen recorrido (cuánto rodillo y cinta).
- Cuánto tarda y cuánta memoria pide leer un ZIP de 12 meses calculando además
  la traza (sin ella ya se hizo con estos mismos ZIP en octubre).
- Si los relojes de estos atletas graban a 1 Hz o con grabación inteligente.
- Cuántos multideporte hay.
- La precisión de un paso medido sobre una traza de FIT (para icu, medida:
  0,2-0,4 s de error medio, §9.6 de `MIS-SEGMENTOS.md`).

### 3.3 Medir primero: `scripts/medir-reimportacion-fit.ts` (no escribe nada)

Un script local, como `scripts/medir-segmentos.ts`: recibe la carpeta de los
ZIP y un atleta, lee con las MISMAS funciones (`leerFicheroDeTp`,
`serieDeRegistrosFit`, `trazaResumidaDeLaSerie`, `casarEntrenos`), lee la base
en solo lectura y **saca solo recuentos y distribuciones** (ni nombres ni
coordenadas). Muestra mínima: **20 ficheros por atleta de dos atletas** — el 7
(tiene detalle guardado con el que comparar) y el 1 (tiene 139 trazas de icu
gemelas) —, eligiendo bici y carrera, alguna con paradas, alguna de rodillo y
la más larga.

| | Qué se compara | Contra qué | Se da por bueno si (propuesto, NO VERIFICADO) |
|---|---|---|---|
| M1 | Cada fichero casa con una sesión | `trainingpeaks_activities` (día, deporte, duración) | ≥ 95 % casan; 0 con el día distinto |
| M2 | Instante del fichero | `detalle.salida.instante` (atleta 7) | Idéntico (± 2 s) en todos |
| M3 | `mov_s` final de la traza | `session.total_timer_time` y `moving_time_s` de TP | A ± 2 % en ≥ 95 %; contar los huecos > 10 s que NO son un evento de pausa |
| M4 | `d_m` final | `distance_m` de TP | A ± 2 % en ≥ 95 % |
| M5 | Potencia media (`trabajo_j`/`mov_s`), NP y pulso medio de la traza entera | `average_watts`, `trainingpeaks_mmp.np_watts`, `average_heartrate` | A ± 2 % (NP ± 3 %) |
| M6 | En las gemelas del atleta 1: la traza del FIT contra la de icu de la misma salida | `actividad_trazas` (`i…`) | Misma duración ± 2 s; el detector da los mismos pasos y el mismo tiempo ± 1 s sobre un segmento común (`lib/segmentos/precision.ts`); `gps_dudoso` no sube |
| M7 | Tamaño | La media de icu (9,5 KB/h) | Media ≤ 12 KB/h; ninguna toca el tope de 3.000 vértices sin aflojar |
| M8 | Tiempo y memoria por ZIP de 12 meses | — | Se apunta; decide el troceo |
| M9 | Reparto: con recorrido · interior · sin GPS · multideporte · dañados · primer registro − `start_time` | — | Se apunta; dimensiona 2.7 |

Los resultados se escriben en este documento antes de construir R1.

---

## 4. Pasos de entrega

### R0 — Asegurar los ficheros y medir (no escribe en la base)

- Mover los 15 ZIP a una carpeta estable con copia; pedir a TrainingPeaks el ZIP
  de ficheros que falta de la persona G (jul-25 → jun-26, o nov-25 → oct-26).
- `scripts/medir-reimportacion-fit.ts` y sus resultados (§3.3).

Hecho cuando:

- [ ] Los ZIP están fuera de Descargas y con una copia.
- [ ] La tabla M1-M9 está rellenada aquí con dos atletas, y cada umbral dice
      «pasa» o «no pasa».
- [ ] Decidido, con M3 delante, si la pausa de un FIT sale del hueco o de los
      eventos del cronómetro.
- [ ] El script no contiene ni un `insert`, `update`, `upsert`, `delete` ni `rpc`.

### R1 — La importación guarda la traza (app del entrenador)

`traza` en `EntrenoLeido` · `trazas-core.ts` + su action · troceo por bytes ·
migración que solo añade `importacion_id` a `actividad_trazas` (+ su prueba en
PGlite y su copia en `docs/entregables/aplicar-en-supabase/`) · deshacer ·
pasada en seco y resultado · consentimiento (según R3) · en Nexo, el mapa lee
una línea por sesión (2.6) · fila en `docs/importar-trainingpeaks.md`.

Hecho cuando:

- [ ] Tests con `fit-sintetico.ts`: una salida con GPS da una traza cuyas
      medias salen de dos restas; rodillo, cinta, virtual, GPS quieto y
      multideporte no dan traza; un instante que no es el del detalle guardado
      no escribe.
- [ ] Soltar el mismo ZIP dos veces: la segunda, 0 trazas nuevas.
- [ ] Deshacer la importación quita sus trazas y los pasos que colgaban de
      ellas, y no toca ni una traza de icu (prueba en PGlite).
- [ ] Reimportado UN atleta de verdad: `select count(*) from actividad_trazas
      where actividad_id like 'tp-%'` da lo que anunció la pasada en seco; el
      tamaño de la tabla, apuntado aquí.
- [ ] El mapa de Nexo de ese atleta pinta cada salida una vez (contado: líneas
      = sesiones con recorrido), a 375×812, 1024×1366 y 1366×1024.
- [ ] Con la migración sin aplicar, la importación sigue como hoy y lo dice.

### R2 — «Mis segmentos» mide sobre lo reimportado (las dos apps)

La pieza única que da `ActividadParaMedir` para `i…` y `tp-…` (ESPEJO) ·
`historico.ts`, `al-llegar.ts` y las lecturas la usan · la regla de la gemela
de icu (2.6) · «Crear segmento» también desde una salida de TP con traza ·
después de reimportar, el resto de atletas (uno a uno).

Hecho cuando:

- [ ] Un segmento creado sobre una salida de 2026 de icu encuentra pasos en
      salidas de 2025 que solo están en TP, con su fecha y hora reales.
- [ ] Una sesión que está en icu y en TP da UN paso (test y contado en la base).
- [ ] Medido sobre 20 pasos de trazas de TP: error contra la serie a 1 s del
      propio fichero (el script de R0 la tiene en memoria) y porcentaje de
      `gps_dudoso` y `con_pausa`, escritos aquí. Mismos umbrales que §4.5 de
      `MIS-SEGMENTOS.md` (≤ 1 s; `gps_dudoso` ≤ 20 %).
- [ ] Fuera de los tests y de esa pieza única, `git grep "intervals_activities"
      -- lib/segmentos` no encuentra nada en ninguna de las dos apps (hoy sale
      en `al-llegar.ts` de las dos y, en Nexo, en `historico.ts`,
      `segmentos-escritura.ts` y `segmentos-queries.ts`).
- [ ] Abrir lista, ficha y detalle sigue sin escribir nada (`fronteras.test.ts`).

---

## 5. Decisiones del dueño (la recomendada, primero)

**R1 · Dónde se hace la reimportación**
- **A) En la pantalla de importar que ya existe: vuelves a soltar los mismos
  ZIP y, además de lo de siempre, guarda los recorridos. Todo en tu navegador;
  los ficheros no se suben.** *(recomendada: ya lee estos ZIP, lleva sello y
  deshacer, y cada atleta nuevo lo trae de serie)*
- B) Un script que lanzas tú en tu ordenador con la carpeta de ZIP (más rápido
  de hacer, pero sin deshacer, con la clave de servicio y hay que repetirlo
  para cada atleta nuevo).

**R2 · Qué se guarda de los ficheros**
- **A) Solo el recorrido resumido (35-60 MB en total; la base queda en ~150 de
  500 MB gratis). Los ZIP se quedan en tu disco, movidos HOY a una carpeta con
  copia.** *(recomendada)*
- B) Subir también los ZIP a Supabase (403 MB de 1 GB gratis hoy; se llena en
  dos o tres años, y es guardar GPS crudo sin necesidad).
- C) No guardar copia de los ZIP (si un día cambia el formato del recorrido,
  hay que volver a pedírselos a TrainingPeaks).

**R3 · El consentimiento**
- **A) Añadir «y los recorridos de sus salidas (GPS)» a la casilla que aceptas
  al importar, y subir su versión, antes de reimportar.** *(recomendada: hoy no
  los nombra y ya hay 471 guardados)*
- B) Dejar el texto como está.

**R4 · A quién y qué**
- **A) Bici y carrera al aire libre de los seis atletas que ya tienen sus ZIP
  completos; y pedir a TrainingPeaks el ZIP que falta del séptimo.**
  *(recomendada: son los 3.961 ficheros que ya están)*
- B) Lo mismo, y también aguas abiertas y senderismo (no se cronometran; solo
  salen en el mapa).
- C) Empezar solo con el atleta que ya tiene el detalle guardado y decidir el
  resto al ver cómo queda.

---

## Fuentes

- TrainingPeaks, ayuda «Data Export»: <https://help.trainingpeaks.com/hc/en-us/articles/204985370-Data-Export> (leída por el buscador; la página devuelve 403 a una lectura directa).
- TrainingPeaks, guía del atleta (exportar; el aviso de «menos de un año»): <https://www.trainingpeaks.com/learn/trainingpeaks-athlete-user-guide/>
- TrainingPeaks, *Terms of Use*, actualizados el 28-jul-2026: <https://www.trainingpeaks.com/terms-of-use>
- Supabase, precios (plan gratis: 500 MB de base, 1 GB de ficheros, 50 MB por fichero): <https://supabase.com/pricing> — cifras tomadas de resúmenes de 2026; confirmar en la página antes de apoyarse en ellas.
- `fit-file-parser` (MIT): <https://npmjs.com/package/fit-file-parser>; alternativas MIT: <https://github.com/tomazs/fit-decoder>, <https://www.npmjs.com/package/parse-fit>; SDK de Garmin: <https://github.com/garmin/fit-javascript-sdk>
- En el repo: `docs/specs/importador-tp-atletas/propuesta.md` (§0, §F5, §5), `docs/specs/trainingpeaks-export/importacion.md` (§5), `docs/importar-trainingpeaks.md`, `docs/specs/mis-rutas/MIS-SEGMENTOS.md` (§4.4, §9), `docs/specs/mis-rutas/FASE2-MAPA-3D.md`, `docs/qa/GUIA-presupuesto-disco-supabase.md`, `docs/legal/AUDITORIA-CUMPLIMIENTO-2026-11-10.md` (T-06).

---

## Decisiones del dueño (19-nov-2026, encuesta)

- **R1 · Dónde:** la pantalla de importar que ya existe (`/athletes/importar`), volviendo a soltar los ZIP.
- **R2 · Qué se guarda:** solo la traza resumida en la base. Los ZIP los mueve el dueño a una carpeta con copia; no se suben a Supabase.
- **R3 · Consentimiento:** la casilla pasa a nombrar «y los recorridos (GPS)» y sube su versión.
- **R4 · Alcance:** bici y carrera al aire libre de los seis atletas con las dos temporadas completas; pedir el ZIP que falta de la séptima.
