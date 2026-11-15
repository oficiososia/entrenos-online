# Insignias: la escalera de dificultad (15-nov-2026)

Las insignias eran demasiado fáciles (nado de 1 km, una «semana cumplida» cada
semana) y poco graduadas (tres escalones en casi todas). Ahora **cada familia es
una escalera de cinco niveles**, del más fácil al más difícil:

| Nivel | Metal | Para quién |
|---|---|---|
| 1 | **Cobre** | Lo consigue en semanas un atleta constante |
| 2 | **Plata** | Un par de meses de trabajo |
| 3 | **Oro** | La temporada de un atleta comprometido |
| 4 | **Platino** | Pocos del grupo en una temporada |
| 5 | **Aurora** | Muy pocos en una temporada (o varias temporadas) |

La **aurora** es el metal de arriba y el propio de Nexo: un metal irisado que va
del rosa del alba al violeta de la última hora de la noche (estilo «Amanecer»).
El platino es una plata fría y más pulida (azulada, con más contraste) para que
no se confunda con la plata. El peldaño k de cada escalera es siempre el nivel k:
se ve en qué peldaño está una insignia sin leerla.

Dónde vive cada cosa (un concepto, un sitio):

- Los umbrales: `lib/grupo-social/parametros.ts` (son variables, no constantes
  enterradas; espejo idéntico en Nexo).
- Quién gana qué: `insignias.ts` y `logros.ts` (espejos), que otorga el cron del
  entrenador (`cron-insignias.ts`).
- El nivel de una insignia: `escaleraDeInsignia` / `nivelDeInsignia` en
  `insignias.ts`, el ÚNICO sitio que lo decide. Lo leen el dibujo (su metal,
  `components/insignias/catalogo.ts` → `metalDeInsignia`), la hoja de detalle de
  Nexo (los cinco peldaños) y este censo.
- La base: solo cambia el CHECK de claves (`racha_16`, `racha_52`), migración
  `20261115120000_insignias_dificultad.sql` (copia
  `docs/entregables/aplicar-en-supabase/18-insignias-dificultad.sql`), SIN aplicar.

## 1. Lo medido (solo lectura, 15-nov-2026)

Consultas agregadas sobre la base de producción, sin datos personales:
actividades de intervals.icu **sin Strava** y de TrainingPeaks (histórico desde
jul-2024), sumadas como las suma la base (`private.grupo_estadisticas`).

- **11 fichas de atleta; 7 con histórico real** (≥ 100 actividades en 12 meses).
  Las otras 4 tienen menos de 20 actividades (cuentas nuevas o de prueba) y no
  se usan para calibrar. Los porcentajes de abajo son **sobre esos 7**.
- Son triatletas de volumen alto: 214-773 actividades al año, de 4 a 15 por
  semana de media.
- **Plan dentro de la app**: casi no hay historia todavía (cada atleta tiene de
  1 a 10 semanas con plan y como mucho 3 cumplidas seguidas). Las familias de
  constancia se calibran con la actividad (semanas seguidas con ≥ 4 actividades:
  17, 18, 25, 27, 28, 47 y 51 en los últimos 12 meses) y con lo que publican
  otras apps.
- **Desnivel**: solo lo trae intervals.icu (TrainingPeaks no lo tiene), y
  intervals.icu empieza en jul-2026: datos escasos; se calibra con referencias de
  pruebas conocidas.
- **Hora**: TrainingPeaks no la trae; alba/noche no se pueden medir aún.
- **Lo ya ganado en producción**: 9 insignias en total (semana cumplida ×2, meta
  del grupo ×2, días seguidos ×3 —7 y 14 días—, desnivel del mes ×2 —2.500 m en
  bici—).
- **El hallazgo que manda**: **3 de 7 atletas encadenaron 73, 128 y 153 días
  seguidos con actividad**, y los 7 pasan de 7. «Días seguidos» premiaba no
  descansar: se retira (ver §3).

Otras referencias (para la forma, sin copiar textos): Strava premia sobre todo
retos MENSUALES de volumen y una racha SEMANAL (una actividad por semana, que no
castiga los días de descanso); Garmin Connect usa niveles por puntos y
insignias repetibles con contador; Apple Fitness, «premios» de racha diaria que
sí empujan a no parar (lo que aquí se evita). De ahí: rachas por semanas (no por
días), insignias repetibles con su número de veces, y escaleras con un primer
peldaño asequible.

## 2. La escalera por familia

«Primero» y «último» = qué parte de los 7 atletas con histórico ya alcanza ese
peldaño con su historia (todo el histórico salvo donde se dice). Recuerda que
**nada se reparte con efecto retroactivo**: lo cruzado antes del 2-nov-2026
(`inicioInsignias`) no se otorga; estos porcentajes dicen lo DIFÍCIL que es cada
peldaño, no cuántas insignias saldrán mañana.

### Constancia (sobre el plan: descansar lo planificado no rompe nada)

| Familia | Cobre | Plata | Oro | Platino | Aurora | Primero / último |
|---|---|---|---|---|---|---|
| Racha: semanas cumplidas seguidas (`racha_N`) | 4 | 8 | 16 | 26 | 52 | 100 % / 0 % (con la actividad: máx. 51) |
| Semana cumplida: semanas cumplidas **del año** | 6 | 13 | 26 | 39 | 48 | s/d (plan nuevo) |
| Mes constante: meses ≥ 85 % **seguidos** | 2 | 3 | 6 | 9 | 12 | s/d (plan nuevo) |
| Agua constante: semanas seguidas con ≥ 3 nados del plan | 4 | 8 | 16 | 26 | 52 | 0 % / 0 % (máx. 3 con plan) |
| La vuelta | sin escalera (una insignia de carácter: volver tras semanas difíciles) | | | | | |

- **«Semana cumplida» ya no se da cada semana** (era la más fácil y llenaba el
  tablón): se dan las semanas cumplidas acumuladas en el año natural; cada año
  vuelve a empezar (como los kilómetros del año). Periodo `«13-2026»`.
- «Mes constante» pasa a meses **seguidos** (los meses sin plan suficiente ni
  rompen ni cuentan, como las semanas). Periodo `«3-2026-09»` (cuántos y desde
  qué mes).
- La racha de **12** sale de la escalera (4 · 8 · 16 · 26 · 52); 16 y 52 son
  claves nuevas de la base.
- El agua se daba en cada múltiplo de 4 semanas (4, 8, 12, … 68: diecisiete
  veces en una racha larga); ahora solo en sus cinco peldaños.

### Del grupo

| Familia | Cobre | Plata | Oro | Platino | Aurora | Primero / último |
|---|---|---|---|---|---|---|
| Meta del grupo: semanas **del año** con la meta del grupo alcanzada y la tuya cumplida | 4 | 10 | 20 | 30 | 40 | s/d (2 ganadas en total) |
| Meta del mes · deporte (veces que la tienes) | 1 | 3 | 6 | 9 | 12 | s/d (fase 2, nov-2026) |
| Récord del grupo · deporte (veces que la tienes) | 1 | 2 | 4 | 6 | 10 | s/d |

- «Meta del grupo» deja de ser semanal (periodo `«10-2026»`).
- «Meta del mes» y «Récord del grupo» se siguen ganando cada mes exactamente
  igual (lo deciden las funciones de metas, que no se tocan); lo que sube con las
  veces es su **nivel** (y su metal).

### Distancia, tiempo y desnivel en UNA sesión

| Familia | Cobre | Plata | Oro | Platino | Aurora | Primero / último |
|---|---|---|---|---|---|---|
| Primera distancia · nado | 1,5 km | 1,9 km | 3,8 km | 6 km | 10 km | 86 % / 0 % |
| Primera distancia · carrera | 10 km | 15 km | 21,1 km | 30 km | 42,2 km | 100 % / 14 % |
| Primera distancia · bici | 60 km | 100 km | 150 km | 200 km | 250 km | 100 % / 0 % |
| Desnivel en una salida · bici | +500 m | +1.000 m | +2.000 m | +3.000 m | +4.500 m | 43 % / 0 % (datos desde jul-2026) |
| Desnivel en una salida · carrera | +250 m | +500 m | +1.000 m | +1.500 m | +2.500 m | 0 % / 0 % (llano y datos desde jul-2026) |
| Salida larga · nado | 1 h | 1,5 h | 2 h | 2,5 h | 3 h | 86 % / 0 % |
| Salida larga · carrera | 1 h | 1,5 h | 2 h | 3 h | 4 h | 100 % / 29 % (0 % en los últimos 12 meses) |
| Salida larga · bici | 2 h | 3 h | 4 h | 6 h | 8 h | 100 % / 0 % |
| Gran fondo · bici (distancia Y desnivel) | 80 km +1.000 m | 100 km +1.500 m | 130 km +2.000 m | 160 km +2.500 m | 200 km +3.500 m | 29 % / 0 % |

- Nado: las distancias del triatlón (olímpico, 70.3, Ironman), 6 km y la maratón
  de aguas abiertas. Antes eran diez escalones de un km (el de 1 km lo tenía
  cualquiera).
- 21,1 y 42,2 km se quedan con los periodos de siempre (`carrera-21100`,
  `carrera-42200`): un mismo título no se duplica.
- El **Everesting** (8.848 m en una salida) sale de la escalera: nadie lo tenía,
  y como último peldaño era inalcanzable. Quien lo ganara antes lo conserva (nivel aurora).
- «Gran fondo» pasa de una insignia a cinco; el de antes (100 km + 1.500 m,
  periodo `«ciclismo»`) es el peldaño de plata. Periodo nuevo `«ciclismo-130»`.

### Acumulado

| Familia | Cobre | Plata | Oro | Platino | Aurora | Primero / último |
|---|---|---|---|---|---|---|
| Kilómetros del año · nado | 100 | 250 | 500 | 750 | 1.000 | 86 % / 0 % (mejor año) |
| Kilómetros del año · carrera | 250 | 500 | 1.000 | 1.500 | 2.000 | 100 % / 0 % (máx. 1.909) |
| Kilómetros del año · bici | 1.000 | 2.500 | 5.000 | 8.000 | 12.000 | 100 % / 14 % |
| Desnivel del mes · carrera | +1.000 m | +2.000 m | +3.500 m | +5.000 m | +8.000 m | 14 % / 0 % |
| Desnivel del mes · bici | +3.000 m | +6.000 m | +10.000 m | +15.000 m | +20.000 m | 14 % / 0 % |
| Sesiones de tu plan hechas (total) | 50 | 150 | 400 | 800 | 1.500 | s/d (plan nuevo) |
| Brick (bici + carrera ≥ 30 min, días) | 3 | 10 | 25 | 50 | 100 | 100 % / 0 % (máx. 71 en total, 47 en un año) |
| Semana de triatleta (semanas con los tres) | 4 | 12 | 26 | 52 | 100 | 86 % / 0 % (máx. 92 en total, 50 en un año) |
| Alba (antes de las 7:00) / Noche (desde las 21:00), días | 10 | 25 | 50 | 100 | 200 | s/d (TrainingPeaks no trae hora) |
| Animador: aplausos dados | 25 | 100 | 250 | 500 | 1.000 | s/d (desde el 2-nov) |
| Animador: comentarios escritos | 10 | 50 | 100 | 250 | 500 | s/d |
| Aniversario (años desde el alta) | 1 | 2 | 3 | 5 | 10 | por calendario |
| Mes récord | sin escalera (batirse a uno mismo; sigue igual) | | | | | |

## 3. No premiar el sobreentrenamiento

- **«Días seguidos» se retira** (`rachaDiasSeOtorga: false`). Con 3 de 7
  atletas por encima de 70 días sin un día libre, cualquier escalera de días
  empujaba a no descansar. La constancia la miden las semanas: la racha de
  semanas cumplidas respeta los días de descanso **que el entrenador pone en el
  plan**. Las tres ya ganadas se conservan (7 días: cobre; 14: plata; 30: oro).
  El interruptor queda en `parametros.ts` por si el entrenador quiere
  recuperarla.
- Las rachas y el agua cuentan **semanas de plan**, no días: una semana de
  descarga planificada que se cumple suma; una semana sin plan (vacaciones) no
  rompe.
- Los techos de volumen (km del año, desnivel del mes, salida larga) están en
  lo que hace en una temporada el atleta más fuerte del grupo, no más allá: la
  aurora no pide entrenar más que él.
- Las de «primera vez» (distancia, desnivel, salida larga) se ganan una sola vez
  por peldaño: no se repiten ni empujan a repetir el esfuerzo.

## 4. Lo ya ganado se conserva

No se quita ni se reescribe nada en la base: la migración solo amplía el CHECK
de claves. Cada insignia ganada se sigue leyendo con su título (sale de su
periodo, como siempre) y toma su **nivel** así:

- Si su umbral sigue siendo un peldaño, el de ese peldaño.
- Si su umbral **ya no es un peldaño**, el del peldaño más alto que alcanza
  (y cobre si queda por debajo del primero). En su hoja de Nexo se lee «Ganada
  con un umbral de antes: la conservas, y cuenta como este nivel». Ejemplos:
  nado 1 km → cobre; nado 2 km → plata (≥ 1,9); nado 7 km → platino (≥ 6); bici
  160 km → oro (≥ 150); racha de 12 → plata (≥ 8); agua de 12 semanas → plata;
  desnivel del mes de 2.500 m en bici → cobre; Everesting → aurora; 1.000
  sesiones → platino.
- Las de periodo semanal o mensual de antes («Semana cumplida» `2026-W45`,
  «Meta del grupo» `2026-W45`, «Mes constante» `2026-10`) se leen como antes y
  valen cobre.
- «Días seguidos»: como siempre (7 cobre, 14 plata, 30 oro).

Que un atleta tenga un umbral viejo no le impide ganar los peldaños nuevos
(cada peldaño es otro periodo).

## 5. En pantalla (Nexo)

- El **metal** de cada pin es el de su nivel; las rachas tienen dibujo propio
  por escalón (la de 16, con laurel; la de 52, con cinta, 52 remaches y cinco
  estrellas).
- La **hoja de una insignia** enseña su escalera: «Nivel Oro · 3 de 5» y los
  cinco peldaños con su metal (los conseguidos en color, el suyo marcado, los
  que faltan apagados). En una próxima: «Hacia el nivel Plata · 2 de 5».
- **Próximas**: además de las que ya había, las semanas cumplidas del año y los
  meses constantes seguidos, y el agua con su siguiente peldaño.
- Verificado a 390 y 320 px (vitrina, próximas y hoja).
