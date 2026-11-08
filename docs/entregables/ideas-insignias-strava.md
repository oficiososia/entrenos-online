# Ideas de insignias nuevas (8-nov-2026)

Solo PROPUESTAS: no se ha implementado ninguna. Las de nado 1-10 km, bici
100/150/200 y desnivel por salida ya están hechas (ver el informe del encargo).

Qué tenemos hoy como dato (intervals.icu, sin Strava por licencia): por actividad,
tipo, distancia, tiempo en movimiento, desnivel, ritmo/velocidad media, pulso,
vatios, calorías, rodillo (`trainer`), dispositivo; más el plan (sesiones
planificadas/hechas), grupos, aplausos y comentarios. NO tenemos segmentos,
KOM/CR ni récords por tramo (son de Strava).

## Qué hace Strava (para situarnos)
- Trofeos de retos (challenges): mensuales de distancia/tiempo, carreras 10k y
  media, Gran Fondo; el Trophy Case guarda los completados. Fuente: soporte de
  Strava, «The Strava Trophy Case» y «Strava Challenges».
- Trofeos de logros anuales (2015): KOM/QOM y Course Record por segmentos.
  Fuente: BikeBiz, «new annual achievements leaderboards».
- Hitos de primera vez / n.ª actividad y rachas, según un análisis no oficial
  (mechanics-playbook, a contrastar).
- Garmin Connect: insignias por distancia, desnivel acumulado (tipo «Climber»,
  umbral por desnivel ganado), tiempo, retos mensuales. Fuentes: foros de Garmin
  Connect y la guía de Wareable.
- Everesting (8.848 m de desnivel en una sola salida): no es un trofeo oficial de
  Strava que haya podido confirmar; es un reto de la comunidad.

## Ideas priorizadas

Esfuerzo: S = horas (parametros + test + dibujo ya hecho), M = un día, L = varios días.

| # | Nombre | Cómo se gana | Dato necesario | ¿Lo tenemos? | Esfuerzo |
|---|--------|--------------|----------------|--------------|----------|
| 1 | Everesting | 8.848 m de D+ en una sola salida (bici o carrera) | `total_elevation_gain` por actividad | Sí; solo añadir un hito 8848 a `hitosDesnivel` (la RPC ya admite hasta 15.000 m) | S |
| 2 | Desnivel del mes | D+ acumulado en el mes natural (p. ej. 5.000 / 10.000 / 20.000 m), bici + carrera | Suma mensual de `total_elevation_gain` | Sí; falta un agregado mensual en la RPC (como `meses`) | M |
| 3 | Kilómetros del año | 500 / 1.000 / 2.500 / 5.000 km acumulados en el año, por deporte | Suma anual de `distance_m` | Sí, hay que añadir el agregado y el periodo «año» | M |
| 4 | Reto del mes (distancia) | Cumplir el reto mensual del grupo (p. ej. 100 km de bici, 40 km corriendo, 10 km nadando) | Suma mensual de distancia + objetivo del grupo | Datos sí; falta el objetivo mensual (el entrenador lo fija, como la meta semanal) | M |
| 5 | Gran Fondo | 100+ km Y 1.500+ m de D+ en una sola salida | Distancia y desnivel de la misma actividad | Sí (misma actividad); regla compuesta nueva | S |
| 6 | Racha de actividad diaria | 7 / 14 / 30 días seguidos con actividad (cualquier deporte) | Fecha de cada actividad | Sí | M (decidir si choca con descanso: no premiar entrenar sin descansar) |
| 7 | Salida más larga en tiempo | 2 h / 3 h / 4 h / 6 h en una sola sesión (nado, bici, carrera) | `moving_time_s` | Sí | S |
| 8 | Brick | Bici + carrera el mismo día, ≥ 30 min cada una | Dos actividades el mismo día | Sí | S |
| 9 | Triatleta de una semana | Nado + bici + carrera en la misma semana | Tipo de actividad | Sí | S |
| 10 | Aniversario | 1 / 2 / 3 años entrenando con el entrenador | Fecha de alta del atleta | Sí (tabla de atletas) | S |
| 11 | N.º de sesiones hechas | 50 / 100 / 250 / 500 / 1.000 sesiones del plan | Conteo de `workout_assignments` completadas | Sí; ojo: el histórico antes de `inicioInsignias` | M |
| 12 | Madrugador / Noctámbulo | 10 sesiones antes de las 7:00 (o después de las 21:00) | Hora local de inicio | Sí (`start_date_local`) | S |
| 13 | Con tu grupo | Entrenar el mismo día con otro del grupo 10 veces | Actividades de varios atletas del grupo el mismo día; hay que decidir privacidad | Parcial; riesgo RGPD (cruza atletas): pasarlo por una RPC agregada | L |
| 14 | Animador | Dar 50 / 200 aplausos o 25 comentarios a compañeros | Tabla de aplausos/comentarios | Sí | S |
| 15 | Récord personal por distancia estándar | Mejor tiempo en 5 km / 10 km / media / 100 km (según ritmo medio de la actividad) | Distancia y tiempo; solo actividades de ESA distancia exacta, o puntos de ritmo (no tenemos tramos) | Parcial: sin streams de ritmo, solo aproximable por actividad completa; riesgo de inexactitud | L |
| 16 | KOM / CR | Mejor tiempo en un segmento | Segmentos de Strava | NO (licencia de Strava prohíbe usar sus datos así) | — descartada |

## Recomendación (de mayor a menor valor/coste)
1. Everesting (#1) y Gran Fondo (#5): casi gratis y muy reconocibles para el atleta de bici.
2. Tiempo en una sola salida (#7) y Brick (#8): reutilizan el mecanismo de «récord por actividad».
3. Desnivel del mes (#2) y Kilómetros del año (#3): primeras insignias de ACUMULADO (hoy no hay ninguna de ese tipo; hace falta el agregado en la RPC y decidir el periodo).
4. Dejar para después las que cruzan atletas (#13) o necesitan tramos (#15, #16).

## Fuentes
- Strava Support, «The Strava Trophy Case»: https://support.strava.com/hc/en-us/articles/216918557-The-Strava-Trophy-Case
- Strava Support, «Strava Challenges»: https://support.strava.com/en-us/articles/15401916-strava-challenges
- BikeBiz, «Plan ahead with new annual achievements leaderboards»: https://www.bikebiz.com/strava-launches-annual-achievement-trophies/
- Strava Community Hub, historia de los retos: https://communityhub.strava.com/insider-journal-9/down-strava-challenges-memory-lane-1569
- Wareable, guía de insignias de Garmin: https://www.wareable.com/garmin/garmin-badges-guide-list-6404
- Foro de Garmin Connect, «New badges» (umbrales de desnivel): https://forums.garmin.com/apps-software/mobile-apps-web/f/garmin-connect-web/143901/new-badges/1071124
