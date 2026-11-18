# Mis rutas — fase 1: diseño (18-nov-2026)

> Lo construido en Nexo (`entrenos-atleta`). La fase 2 (mapa con todas las
> trazas y «mis segmentos») está en [`FASE2-MAPA-3D.md`](FASE2-MAPA-3D.md).

## Para qué

El atleta guarda sus rutas y, para un día, ve la previsión **por el camino, a
la hora a la que pasa por cada tramo**. Decide tres cosas: **sentido** (viento
de cara o a favor), **qué ruta** le conviene ese día y **a qué hora salir**.

## Decisiones del dueño (fijas)

1. Entrada: **GPX** (Strava, Garmin Connect, Komoot) o **pueblos de paso**. Sin
   conexión con Strava (se retiró el 24-oct por la licencia).
2. Pueblos: geocoding de Open-Meteo (`buscarLocalidades`, España) y ruta por
   carretera con **BRouter**, con altitud. Si BRouter falla, **línea recta**, y
   se dice en la ruta.
3. Rutas **guardadas** («Mis rutas»), con nombre, renombrar, borrar y comparar.
4. Sección `/rutas` sin pestaña: Ajustes (móvil), «Más» (escritorio), botón
   «Mis rutas» en El tiempo y «Tus rutas» en la tarjeta del tiempo de una
   sesión de bici o carrera en Hoy.

## Pantallas

| Ruta | Qué |
|---|---|
| `/rutas` | La lista (deporte · km · m+, «en línea recta»), ⋯ renombrar / borrar, «Añadir una ruta», «Comparar» (con 2+). `?dia=` pasa al detalle. |
| `/rutas/nueva` | GPX o `?con=pueblos`. Deporte. GPX: se lee **en el navegador** (≤ 5 MB), solo viajan los puntos simplificados. Pueblos: el buscador de municipios de El tiempo, en orden, «Volver a …» para cerrar la vuelta. |
| `/rutas/[id]` | Días (chips), salida (hora), km/h en llano, sentido (Ida / Al revés); tira de **hora de salida** de 6 a 21 con la mejor rellena; **Sentido**: los dos lado a lado; la **tabla** tramo a tramo con la fila del total encima. |
| `/rutas/comparar` | 2–4 rutas (`?r=id,id`), mismo día y hora: una fila por ruta (tiempo y llegada, lluvia, de cara, temperaturas) y la mejor marcada. |

En la URL solo van el id de la ruta, el día y los ids: **nunca coordenadas**.
Hueco del mapa (fase 2): entre la cabecera y los controles del detalle; el
componente ya tiene `ruta.puntos`.

## Datos

Tabla nueva **`athlete_routes`** (migración `20261118100000_mis_rutas.sql`,
copia `docs/entregables/aplicar-en-supabase/19-mis-rutas.sql`, probada en PGlite
`lib/athletes/migracion-mis-rutas.test.ts`):

- `puntos`: polilínea de Google (precisión 5) **≤ 2.000 puntos**;
- `alturas smallint[]` a la par (o null). **Cambio sobre el encargo**: la
  polilínea no tiene sitio para la altitud y sin ella el horario no sabe dónde
  se sube; va en su columna;
- `largo_m`, `subida_m` (los mide el servidor), `pueblos jsonb` (solo en las
  de pueblos, CHECK), `en_linea_recta` (solo en las de pueblos, CHECK);
- tope de 50 por atleta (trigger con candado), `updated_at` por trigger;
- RLS: solo el propio atleta, una policy por operación, con el patrón de
  `athlete_weather_places`. El entrenador no las ve. Solo `create`, ni un
  `drop` (vale por el MCP).

**Simplificación** (`lib/rutas/forma-de-la-ruta.ts`): Douglas-Peucker en planta
**y altura** (1 m de desnivel fuera de la recta = 10 m en planta), para no
perder la cima de una carretera recta. Antes se aclara la ruta (puntos a menos
de `largo / 4.000`), así un GPX de 200.000 puntos se simplifica en ~0,2 s.
Medido con un trazado real de 71 km: 1.971 → 1.304 puntos, 71,1 → 70,9 km,
787 → 783 m+.

## La previsión: UNA petición por ruta

`lib/meteo/rejilla-de-la-ruta.ts` + `prevision-de-la-ruta.ts`:

1. La ruta se muestrea en una **rejilla** cada 5 km (como mucho 40 puntos;
   salida y llegada incluidas).
2. **Una** llamada a Open-Meteo con todos los puntos (`obtenerFranjasDeVariosSitios`,
   la de siete días; 30 min de caché por URL: detalle y comparativa comparten).
3. Lo que viaja al navegador se recorta de las 4:00 del día a las 14:00 del
   siguiente (una salida hasta las 21 y una ruta de hasta ~15 h).
4. Cada tramo toma la franja del **punto de la rejilla más cercano** a su punto
   medio, a la hora en que pasa. El viento de cada paso del horario sale igual.
5. Los dos sentidos, el barrido de 16 horas y la comparativa **recalculan en el
   navegador** sobre esa misma respuesta: cero llamadas más.

Hora de Madrid en todo (límite conocido: Canarias y el extranjero salen con la
hora de la península).

## El horario con viento

`lib/rutas/paso-por-la-ruta.ts` (ya existía: pendiente en bici por potencia
constante, a pie por Minetti 2002). Nuevo: `opciones.viento`.

- **Bici**: el mismo modelo de potencia con el aire relativo,
  `|v_aire|·(v + w_frontal)` (la corrección de `viento.ts`): de cara frena, a
  favor empuja, de costado también cuesta.
- **Carrera**: `vientoCaraA20 = 0,05` (5 % más lento con 20 km/h de cara,
  cuadrático; Yamashita 2024, el extremo bajo de una literatura que se separa
  un factor 3) y a favor la mitad (`vientoFavorFraccion = 0,5`, Pugh 1971).
  **NO VERIFICADO**, parámetros con nombre.
- `rumboHacia` pasó de `bucles.ts` (lo de BRouter) a `lib/geo.ts`.

Velocidad en llano por defecto: la **mediana** de sus 10 últimas salidas de
carretera de 90 días (intervals.icu: `Ride`/`GravelRide` ≥ 20 km, `Run` ≥ 5 km;
ni rodillo, ni MTB, ni trail), a medio km/h; sin salidas, 26 (bici) y 11
(carrera), NO VERIFICADO. Siempre editable en pantalla. Es su media con
cuestas y paradas: algo por debajo de su llano real (mejor quedarse corto).

## La regla de la mejor salida (nuestra, no de literatura)

`lib/meteo/salida-en-ruta.ts`, adaptada de `mejor-hora.ts`; manda lo primero
que desempata:

1. previsión en toda la ruta;
2. **luz** en toda la ruta (como «la mejor hora», que solo mira horas con luz);
3. **menos lluvia** (escalones de 10 min);
4. **menos viento de cara** (parte del tiempo, escalones del 10 %);
5. **menos frío** (bajo 8 °C, escalones de 2 °C) y, en carrera, **menos calor**
   (WBGT sobre el umbral del aviso, escalones de 1 °C);
6. **menos tiempo** (escalones de 5 min);
7. la más temprana.

La misma regla elige el sentido y la mejor ruta de la comparativa. Las horas
ya pasadas no cuentan.

## Lo que se cambió del encargo, y por qué

- **Altitud en columna propia** (`alturas`), no dentro de la polilínea.
- **Una sola petición a BRouter** con todos los pueblos como vía-puntos, no una
  por pareja: mismo resultado y la instancia pública corta tras ~20 rutas.
- **Luz** antes que lluvia en la regla: una salida que acaba de noche no es la
  mejor aunque esté seca (coherente con `mejor-hora.ts`).
- Los chips de día y la tira de horas van dentro de tarjetas de papel, no sobre
  el cielo: `DesplazableHorizontal` en su tono por defecto (el `cielo` es para
  las flechas sobre el cielo de El tiempo).
- La comparativa compara cada ruta **en su sentido guardado**; el sentido se
  decide en el detalle.

## Pendiente / no verificado

- Aplicar la migración (sin ella: «Aún no se pueden guardar rutas»).
- Guardar de verdad (GPX y pueblos) contra la base: no se pudo, la tabla no
  existe; el BRouter real sí se probó (tres trazados por pueblos).
- La previsión real de Open-Meteo sobre una ruta: las capturas usan una
  previsión de prueba (la de verdad es una API de pago y no se llamó).
- Parámetros NO VERIFICADOS: viento en carrera, velocidades por defecto,
  escalones de la regla.
