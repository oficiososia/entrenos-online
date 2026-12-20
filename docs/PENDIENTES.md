# Pendientes

Lista viva de lo que queda por hacer, acordado con el entrenador. Se tacha (o se
borra) al cerrarlo. Última revisión: 19-oct-2026.

## Bloqueado (necesita una acción fuera del código)

- **Prueba en vivo** de lo hecho el 19-oct (mini semana, «Poner la semana»,
  técnica del calentamiento, fuerza en «Pide un entreno», piscina de 50 m): las
  claves locales existen, falta iniciar sesión en la app.
- **500 en el despliegue de Preview de Vercel** — hipótesis sin verificar: faltan
  variables de entorno en Preview.
- **Propiedad**: los repos pasaron a `oficiososia` (19-oct; colaborador con push,
  sin admin) y el proyecto de Supabase salió de la org de Miguel.

## Pendiente a propósito

- **Reglamentos en la app del atleta** (19-oct-2026: «ponerlo como pending»).
  Diseño hecho en `docs/specs/reglamentos-carrera/propuesta.md` (FETRI general +
  específico por carrera; ficha resumida revisada por el entrenador + pregunta
  con artículo citado; 11 decisiones abiertas). El cierre de permisos que pedía
  (`20261019180000_conocimiento_solo_entrenadores`) ya está aplicado.

## Dudas para el entrenador (19-oct-2026)

- Migraciones: todas las del 19-oct aplicadas y comprobadas en `pg_policies` /
  catálogo (gimnasio, mini semana `20261018190000`, larga hasta dos y
  `20261019180000_conocimiento_solo_entrenadores`: el conocimiento ya solo lo
  leen entrenadores y admin; antes lo podía leer cualquier atleta por la API).
  Queda abierto: cualquier entrenador puede editar el documento de otro → arreglo escrito el 20-dic
  (`20261220100000_conocimiento_solo_su_dueno_lo_cambia`, entregable 59), PENDIENTE de aplicar.
- Resuelta el 19-oct-2026: fuerza en la semana de descarga → primer peldaño
  (3x8 ~65%) salvo en mantenimiento, en el motor, al duplicar y en el «＋».
- Resuelta el 19-oct-2026 (su respuesta): gomas de hombro = una LÍNEA en la
  primera sesión de nado de cada día (copiar, intervals.icu/.zwo y TP; app del
  atleta no, de momento); core, autocargas y potencia siguen a mano.
- Resueltas el 19-oct-2026 (su respuesta): PMD = deslizamiento, entrada de mano,
  rolido de cadera, posición del cuerpo · GAMBRILL = rolido de cadera, patada ·
  VML = posición del cuerpo, deslizamiento, respiración, patada · snorkel sin
  «respiración» (la quita) y banda de tobillos se queda · fuera la forma de
  principal con aletas y fuera Z5 del mixto de estilos · PMD/GAMBRILL/VML
  sin indicaciones de ejecución: no hacen falta (19-oct) · **DESC = DESCOMPENSADO**
  (20-oct): ejercicio de técnica de natación que trabaja la patada y la posición
  del cuerpo; sin indicaciones de ejecución. Sale en 26 de sus sesiones. Ya está
  en el glosario, el lector lo lee como ejercicio (antes lo trataba como tramo
  de recuperación) y el generador del calentamiento lo escribe («DESC», sin
  TEC delante).
- Resuelta el 19-oct-2026 (su respuesta, tras los dos informes de
  `docs/investigacion/tecnica-en-el-calentamiento-*.md`): el bloque de técnica
  del calentamiento va suave → técnica → activación corta (`4x50 PROG 1-4`);
  mezcla de forma embebida («4x100 25 TEC PUÑOS-75 Z1») y suelta («3x50 TEC
  PUÑOS»); metros según la fase del mesociclo (base 300-600, específico 200-400,
  puesta a punto 100-200, sin fase la media) y foco fijo 4 semanas por tipo de
  sesión rotando 3 ejercicios, o «cada sesión». Todo parámetro con nombre en
  `tecnica-en-el-calentamiento.ts`, a calibrar por él.
- Dos días de larga por disciplina (19-oct-2026, «por si acaso»): ya se pueden
  marcar (tope `MAX_LONG_PINS_PER_DISCIPLINE` = 2; migración
  `20261019120000_larga_hasta_dos`, aplicada el 19-oct). Hoy el motor sigue generando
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
  aviso); (4) la descarga baja también sus duraciones fijadas.
- Lector de natación (29-oct-2026), dos dudas de su notación:
  1. **«2x» en una línea sola** repite lo que va debajo hasta la raya «-----».
     En una sesión del plan del grupo hay un «200 Z1» justo antes de la raya, y
     hoy entra en el grupo (2 × [500 + 4x50 + 200]). ¿Ese 200 se repite, o es
     una vuelta a la calma que va una sola vez?
  2. **Material al final de un desglose** (`4x100 50 Z2 - 50 Z1 AL pa`): hoy
     va al último trozo (el segundo 50). ¿Es de ese trozo o de todo el 100?
     No sale en ninguna sesión suya todavía.

## Por hacer

- Revisar con el entrenador los emparejamientos carencia → material deducidos del
  repertorio (p. ej. «entrada de mano» → PM/PMD).
- 1RM por atleta para dar kilos en la fuerza: «Pide un entreno» ya la reconoce y
  la saca del código (fase del bloque + peldaño), pero la carga sigue en %1RM
  porque no existe 1RM medido en ninguna parte. Tampoco se puede «Poner» esa
  sesión en el hueco desde el pop-up (solo se enseña).
