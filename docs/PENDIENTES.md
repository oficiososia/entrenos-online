# Pendientes

Lista viva de lo que queda por hacer, acordado con el entrenador. Se tacha (o se
borra) al cerrarlo. Última revisión: 18-oct-2026.

## Bloqueado (necesita una acción fuera del código)

- **Migración `20261018190000_semana_tipo_y_tecnica_por_mesociclo`** sin aplicar
  en producción (el intento del 18-oct se canceló; verificado que no se aplicó).
  Sin ella, la semana tipo y la técnica por mesociclo no se pueden guardar y todo
  hereda la del grupo.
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
- Plantillas complementarias (gomas de hombro 10', core, autocargas, potencia)
  hechas pero sin colocar: ¿gomas todos los días de natación?
- PMD, GAMBRILL y VML no están en el repertorio de técnica: ¿qué trabaja cada uno?
- «Técnica con snorkel» asignada a respiración (la quita, no la entrena) y «banda
  de tobillos» en agarre: ¿reasignar?
- Formas de principal sin respaldo en su histórico: aletas en Z6-Z7, mixto de
  estilos en Z5. ¿Quitarlas?
- Bloque de técnica del calentamiento: 400 m en 50 m, 2-3 ejercicios, tras el
  progresivo. ¿Tamaño correcto?

## Por hacer

- Swim Pro y cálculo de niveles: respetar la piscina de 50 m (hoy solo lo hace
  «Pide un entreno»).
- Revisar con el entrenador los emparejamientos carencia → material deducidos del
  repertorio (p. ej. «entrada de mano» → PM/PMD).
- «＋» del calendario del atleta: usar la semana tipo de su grupo por mesociclo.
- Editor de técnica por mesociclo: avisar o guardar al cambiar de chip con cambios
  sin guardar.
- Fuerza en «Pide un entreno» (hoy no reconoce gimnasio) y 1RM por atleta para
  dar kilos.
