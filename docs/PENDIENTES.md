# Pendientes

Lista viva de lo que queda por hacer, acordado con el entrenador. Se tacha (o se
borra) al cerrarlo. Última revisión: 18-oct-2026.

## Bloqueado (necesita una acción fuera del código)

- **Migración `20261018190000_semana_tipo_y_tecnica_por_mesociclo`** sin aplicar
  en producción (el intento del 18-oct se canceló; verificado el 19-oct que no se
  aplicó). Reescrita el 19-oct antes de aplicarse: ya no trae la semana tipo de
  días por mesociclo sino la MINI SEMANA de cada bloque (`mesocycle_week_sessions`,
  docs/specs/mini-semana-mesociclo/propuesta.md). Sin ella, la mini semana y la
  técnica por mesociclo no se pueden guardar y todo usa lo de la temporada.
- **Librería de ejercicios ExerciseDB (AscendAPI)** — la red del entorno de
  Claude Code no deja salir a `oss.exercisedb.dev`, `static.exercisedb.dev` ni
  `ascendapi.com`, y el entrenador no ha podido añadirlos a los dominios
  permitidos. Plan acordado cuando haya acceso (o con el JSON descargado):
  - Los ejercicios y los nombres del entrenador mandan (`lib/strength/catalog.ts`);
    cada uno lleva solo una referencia OPCIONAL a su ficha de ExerciseDB (id,
    músculos, GIF 180p). No se copian las ~1.500 fichas.
  - Licencia: gratis solo para uso personal/no comercial, con mención a
    AscendAPI obligatoria; comercial/SaaS exige plan de pago en RapidAPI. Hoy la
    app es para uso propio del entrenador; si se comercializa, se quita la
    referencia (decisión del entrenador, 18-oct-2026).
- **Claves para probar en vivo** (`OPENAI_API_KEY`, Supabase, usuario E2E) como
  secretos del entorno: sin ellas no se ha probado la IA ni la app real.
- **500 en el despliegue de Preview de Vercel** — hipótesis sin verificar: faltan
  variables de entorno en Preview.

## En curso (18-oct-2026)

- **Swim Pro**: principal variado (más formas, sin repetir), ejercicios de técnica
  solo del repertorio también en sesiones y bloques, carencias guardadas en la
  sesión completa, memoria para no repetir ejercicios, revisión del repertorio.
- **Fuerza según el corpus del entrenador** (83 sesiones 2024-26): ejercicios con
  sus nombres, peldaño 4x8(16)@70%, formatos circuito y acumulado, rotación de
  variantes, texto «4 x 6 (12) ~75% 1RM. R:25"/3m00».

- **Técnica en el CALENTAMIENTO** (decisión del entrenador, «muy importante»):
  la técnica va casi siempre en el calentamiento, nunca en el principal fuerte
  («en fuerte no la van a hacer»). Se aplica a Swim Pro y a «Pide un entreno»
  (que hasta ahora la metía en el prompt de la serie principal).

## Dudas para el entrenador (19-oct-2026)

- Migraciones sin aplicar: `20261018190000_semana_tipo_y_tecnica_por_mesociclo`
  y `20261018200000_gimnasio_ejercicios_del_entrenador` (sin esta, la cargada no
  sale y la sesión de fuerza queda con 4 ejercicios).
- Fuerza en la semana de descarga: hoy le toca el peldaño más alto (4x5@80%) en
  mesociclos 3+1 (ya pasaba antes). ¿Bajarla?
- Resuelta el 19-oct-2026 (su respuesta): gomas de hombro = una LÍNEA en la
  primera sesión de nado de cada día (copiar, intervals.icu/.zwo y TP; app del
  atleta no, de momento); core, autocargas y potencia siguen a mano.
- ¿Cómo se ejecutan PMD, GAMBRILL y VML? Están en el repertorio de técnica con
  sus carencias (19-oct) pero SIN cues: no ha descrito la ejecución y no se
  inventa (`technique-drills.ts`, ids `punto_muerto_doble`, `gambrill`,
  `virajes_muy_largos`). Al dictarla se rellenan `cues`/`focus`/`why`.
- Resueltas el 19-oct-2026 (su respuesta): PMD = deslizamiento, entrada de mano,
  rolido de cadera, posición del cuerpo · GAMBRILL = rolido de cadera, patada ·
  VML = posición del cuerpo, deslizamiento, respiración, patada · snorkel sin
  «respiración» (la quita) y banda de tobillos se queda · fuera la forma de
  principal con aletas y fuera Z5 del mixto de estilos · el bloque de técnica
  del calentamiento varía («calentamientos dinámicos»): 200-500 m, repetición de
  25 o 50, 1-3 ejercicios (banda propuesta nuestra, parámetros con nombre en
  `tecnica-en-el-calentamiento.ts`: ¿la banda es la que quiere?).
- Dos días de larga por disciplina (19-oct-2026, «por si acaso»): ya se pueden
  marcar (tope `MAX_LONG_PINS_PER_DISCIPLINE` = 2; migración
  `20261019120000_larga_hasta_dos`, sin aplicar). Hoy el motor sigue generando
  UNA larga por disciplina y semana, así que usa el PRIMER día marcado libre
  (por día de la semana); el segundo queda guardado y el «＋» lo trata como día
  de larga. Si algún día quiere dos largas en la semana hay que decidir: ¿cuánto
  dura cada una (partir la duración de la única o dos completas)?, ¿cuánto pesa
  la semana?, ¿en qué fases?
- Mini semana del bloque (19-oct-2026), cifras a calibrar e interpretaciones a
  validar con el entrenador. **Cifras** (no están en el doc aprobado; variables
  con nombre): `PARAMETROS_HORAS_MINI_SEMANA` (`mini-semana-horas.ts`: mínimo de
  una suave sin duración 30', mínimo de series/técnica sin duración 30', gym
  por defecto 60' y mínimo 40', recorte máximo de una suave con duración 20 %,
  pesos por tipo —la técnica 0,6—, redondeo a 5', y que la descarga baje
  también las duraciones que él fijó) y `puntosMiniSemana` = 130
  (`sugeridor-de-huecos.ts`: cuánto sube en el «＋» lo que dice la mini semana
  frente a las demás reglas). **Interpretaciones**: (1) un deporte SIN sesiones
  en la mini semana no se deriva: su casilla del mapa manda como antes; (2) una
  mini semana con deporte pero sin ninguna `series` = «sin carga» en ese
  deporte; (3) el gym de la mini semana entra aunque el mapa no sembrara gym
  en ese bloque (y manda sobre lo que pondría la doctrina por horas y fase, con
  aviso); (4) la descarga baja también sus duraciones fijadas. «Poner la semana»
  reparte las horas con la distancia olímpica (sin las carreras del dueño) y
  sin el factor de rampa intra-bloque en la larga: ¿le vale?

## Por hacer

- Swim Pro y cálculo de niveles: respetar la piscina de 50 m (hoy solo lo hace
  «Pide un entreno»).
- Revisar con el entrenador los emparejamientos carencia → material deducidos del
  repertorio (p. ej. «entrada de mano» → PM/PMD).
- Editor de técnica por mesociclo: avisar o guardar al cambiar de chip con cambios
  sin guardar.
- Fuerza en «Pide un entreno» (hoy no reconoce gimnasio) y 1RM por atleta para
  dar kilos.
- Mini semana, lo que falta: la celda «Horas» del mapa debería leer `excesoS`/`holguraS`
  de `repartirLasHoras` (hoy solo los enseña el diálogo de «Poner la semana»);
  F6 (motor en reserva) sigue pendiente; `pinesDeLaMiniSemana` ya solo lo llaman
  sus tests (retirar con ellos si nadie lo pide).
