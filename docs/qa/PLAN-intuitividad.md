# Plan de intuitividad de Nexo — 14 nov 2026

Para quien abre Nexo por primera vez y no sabe nada de entrenar con datos. Parte de
[`QA-masivo-personas-2026-11-09.md`](QA-masivo-personas-2026-11-09.md) §3 (flujos
«Complicado» / «Mejorable») y de lo que ya se arregló entre el 9 y el 14-nov en
`entrenos-atleta` (commits `0beea8f`, `e4319b0`, `8250295`, `1623ef5`, `5076a80`,
`a11e009`, `a558e9f`, `5f1275d`). Contado con el contexto móvil de 390 px.
**Toques** = pulsaciones desde Hoy; **pantallas** = vistas nuevas (una hoja cuenta).

## 0. Lo que YA estaba arreglado y no se repite

| Hallazgo del 9-nov | Estado el 14-nov | Dónde |
|---|---|---|
| X-03 jerga sin glosario | Glosario con «?» en Tu forma, Analítica, Actividades y el tutorial | `lib/ayuda/glosario.ts`, `components/ayuda/ayuda-de-termino.tsx` |
| «Me duele algo» no existía | Acceso en Hoy: con lesión abre la hoja con Dolor; sin lesión, el chat con «Me duele » escrito | `components/hoy/hoy-screen.tsx`, `/coach?me-duele=1` |
| «Hecho según el plan» sin fuente | «Según tu reloj» · «De tu reloj, sin cifras» · «≈» en lo del plan | `lib/workouts/cifras-de-la-sesion.ts` |
| Lesión sin salida | «Me he recuperado» y hoja «¿Te ha dolido?» al marcar hecho | `components/lesiones/*` |
| Chat solo con el entrenador | Chat · Grupo · Entrenador arriba de la pestaña Grupo | `components/grupo-social/selector-de-vista.tsx` |
| Consentimientos | Términos, salud e IA separados; Privacidad en Ajustes | `/consentimientos`, `/ajustes/privacidad` |
| X-05 botón central tapa «Hecho» | La barra reserva el saliente | `components/ui/shell.module.css` |
| Mandar al reloj duplicado | Un solo «Mandar a mi reloj» con hoja | `mandar-a-mi-reloj-hoy.tsx` |
| Asistente del reloj sin progreso | «Paso 2 de 4» y círculos por paso | `components/integraciones/asistente.tsx` |
| RPE sin palabras | La palabra del valor elegido sale debajo («7 · Muy duro») | `components/hoy/feedback-sheet.tsx` |

## 1. Prioridades (de más a menos valor para el recién llegado)

| # | Flujo | Antes (toques · pantallas) | Después (toques · pantallas) | Cambio |
|---|---|---|---|---|
| P1 | **Entender la app** (nuevo) | No había guía: solo el tutorial (10 globos) y los «?» sueltos | Ajustes → «Guía de Nexo»: **2 toques · 1 pantalla**; o desde el último paso del tutorial | Guía en `/ayuda`: cada pantalla en llano, tuteando, con «Ir a…» y el glosario completo debajo (sale de `GLOSARIO`, no se copia) |
| P2 | **Hablar con mi entrenador** | 2 toques · 2 pantallas (Grupo → Entrenador); nada lo dice en Hoy | **1 toque · 1 pantalla** (icono de mensaje junto a la campana de Hoy, con punto si hay sin leer) | `components/hoy/cabecera-de-hoy.tsx` + `fetchUnreadCount` |
| P3 | **Ver mi carga** | Hoy → «Ver la carga» (Actividades) o Analítica → *no está* → Ajustes → Actividades: 1–3 toques · 1–3 pantallas, 2 scroll | Pestaña **Analítica**, lo primero: **1 toque · 1 pantalla, 0 scroll**; «Ver la carga» de Hoy lleva ahí | La PMC pasa de Actividades a Analítica (Actividades se queda con la lista). UN sitio: ya no está en las dos |
| P4 | **Apuntar una carrera** | Ajustes → Objetivos → «Añadir objetivo» → campos: 3 toques + formulario · 2 pantallas; el atajo de Hoy, al final (≈3 pantallas de scroll) | Hoy → «Añadir» (sube a la columna principal, bajo la semana) → formulario **ya abierto**: **1 toque + formulario · 1 pantalla**; Ajustes → Objetivos sin carrera también lo abre directo | `?nuevo=1` en `/objetivos`; `panel.sinCarrera` en Hoy |
| P5 | **Cambiar mi disponibilidad** | Ajustes → Disponibilidad → día → bajar 5 tarjetas → Guardar: 3 toques + 2 scroll; «X» sin decir qué día es | 3 toques, **0 scroll para guardar** (con cambios, «Guardar» se queda pegado abajo) y los días marcados **en palabras** («lunes, miércoles y viernes») | `app/(app)/ajustes/disponibilidad/formulario.tsx`. Partir en dos pantallas: no (6 preguntas cortas; queda anotado) |
| P6 | **Marcar cómo me fue** | Sin referencias hasta tocar un número; «RPE» sin explicar | Debajo de los 11 números, **0 · 5 · 10 con su palabra** a la vista (las de `RPE_HINT`, no copiadas) | `feedback-sheet.tsx` (y el detalle del día, que usa la misma hoja en línea). El «?» de RPE NO: abriría una hoja encima de otra hoja; la guía lo explica |
| P7 | **Activar avisos** | Ajustes muestra «Activar avisos» desactivado + «Aún no están disponibles» | Sin servidor de avisos configurado, **la tarjeta no sale** (nada que no se pueda pulsar); configurado, igual que antes | `components/notifications/notification-opt-in.tsx` |
| P8 | **Conectar el reloj** | 2 toques + asistente; «intervals.icu» sin presentar en Ajustes | Igual de toques; la fila de Ajustes dice «Garmin, COROS, Wahoo o Suunto» y la cabecera de Integraciones explica en una línea qué es intervals.icu (gratis, puente al reloj); la guía lo cuenta | `app/(app)/ajustes/page.tsx`, `app/(app)/integraciones/page.tsx` |
| P9 | **Instalar la app** | Ajustes → «Descargar app» (4.ª fila de Cuenta) → hoja | Ajustes → «Descargar app» **primera fila de Cuenta** → hoja con los pasos de su sistema (la de siempre); la guía lo explica | Solo orden en Ajustes |
| — | **Avisar de una molestia** | (Ya arreglado: 1 toque) | Sin cambios; la guía lo explica | — |

Lo que NO entra (y por qué): acortar Hoy (X-04) y partir Grupo (§3 n.º 14) tocan la
carga del Grupo, que otro agente optimiza; partir Disponibilidad en dos pantallas;
pedir permiso de avisos tras la primera sesión (necesita la VAPID en producción).

## 2. Cómo comprobarlo a mano a 390 px (cuenta de prueba)

Navegador a 390 × 844 (DevTools «iPhone 12/13»), sesión de la atleta de prueba.

- **P1 Guía.** Ajustes → grupo «Ayuda» → «Guía de Nexo». Debe abrir `/ayuda` con el
  título, un índice de chips (Hoy, Calendario, Grupo, Analítica, Ajustes…) y una
  tarjeta por pantalla con «Ir a …». Abajo, «Palabras que verás», con las 10 siglas
  del glosario (las mismas que el «?»). Tocar «CTL» en una tarjeta baja a su entrada.
  Tutorial: Ajustes → «Ver el tutorial» → «Siguiente» hasta el 10 de 10 → el globo
  tiene «Abrir la guía», que cierra el tutorial y abre `/ayuda`. Sin scroll lateral
  (también a 320).
- **P2 Entrenador.** En Hoy, arriba a la derecha, dos iconos: mensaje y campana. El de
  mensaje abre el chat con tu entrenador (`/coach`). Con mensajes sin leer lleva un
  punto y el lector dice «Mensajes de tu entrenador: N sin leer».
- **P3 Carga.** Pestaña Analítica: la primera tarjeta bajo el título es «Tu carga»
  con la gráfica CTL/ATL/TSB y su «?». En Actividades ya no está (solo el resumen de
  la semana y la lista). En Hoy, «Tu forma» → «Ver la carga» abre Analítica en esa
  tarjeta.
- **P4 Carrera.** Con una cuenta sin carrera: en Hoy, bajo «Esta semana», «Sin carrera
  apuntada · Añadir»; al tocar «Añadir» se abre Objetivos con el formulario «Nuevo
  objetivo» ya desplegado. Ajustes → Objetivos («Falta tu carrera») hace lo mismo.
  Con carrera, Hoy sigue enseñando «Tu próxima carrera» donde estaba.
- **P5 Disponibilidad.** Ajustes → Disponibilidad. Bajo los siete días sale en
  palabras lo marcado («lunes, miércoles y viernes»). Toca un día: el botón
  «Guardar» se queda pegado abajo, encima de la barra de pestañas, mientras haya
  cambios sin guardar; sin cambios, vuelve a su sitio al final.
- **P6 Cómo fue.** Hoy → «Añadir cómo fue». Bajo los números 0–10 se leen
  «0 Sin esfuerzo», «5 Algo duro» y «10 Máximo esfuerzo» (el 10 parte en dos
  líneas a 390: es a propósito, `text-wrap: balance`); debajo sigue la palabra
  del número que toques.
- **P7 Avisos.** En local sin VAPID: en Ajustes no aparece la tarjeta «Avisos de
  entrenos y mensajes». Con VAPID (producción), aparece como antes.
- **P8 Reloj.** Ajustes: la fila «Integraciones» dice «Garmin, COROS, Wahoo o Suunto ·
  <estado>». Al abrirla, la línea bajo el título explica intervals.icu.
- **P9 Instalar.** En un navegador sin la app instalada, «Descargar app» es la primera
  fila del grupo «Cuenta» de Ajustes.

## 3. Verificación hecha (14-nov)

- **Ojo: `localhost:3000` NO es Nexo**: sirve la app del entrenador (`entrenos-online`,
  su lista de rutas: `periodization`, `library`, `sin-acceso`…). Nexo se levantó aparte
  en `:3001` (dev) y `:3002` (`next start` del build), ya parados; el de `:3000` no se tocó.
- La cuenta de prueba (`tests/.auth/atleta-prueba.json`) se queda en `/consentimientos`:
  no se aceptó nada. Se verificó con una página temporal con datos de ejemplo
  (`app/tmp-intuitividad/[vista]`, montada en el mismo `AppShellWrapper`), **ya borrada**.
  Toda petición no-GET abortada; cero escrituras.
- A 390×844 y 320×568, en dev y en el build de producción: guía (índice, tarjetas,
  salto a «TSB» del glosario), cabecera de Hoy (globo con punto + campana),
  «Sin carrera apuntada · Añadir» bajo el saludo, «Tu forma», hoja de «cómo fue» con
  0/5/10, Disponibilidad (días en palabras y «Guardar» pegado sobre la barra tras
  tocar un día: y=694 a 390, y=428 a 320), Nuevo objetivo abierto, «Tu carga» con su
  «?», Ajustes (Integraciones con las marcas, grupo «Ayuda», sin tarjeta de avisos al
  no haber VAPID en local). **Scroll horizontal: 0 en todas**; consola sin errores en
  el build (en dev, un error de SSR por caché vieja de Turbopack que desapareció al
  reiniciar).
- `npm run build` pasa con el guardián: «las 143 variables y 26 clases de
  app/globals.css están dentro». `tsc` limpio; `eslint` 0 errores (8 avisos previos,
  ninguno en ficheros tocados); `vitest` 205 ficheros / 2.227 tests, incluido
  `lib/design/radios.test.ts`.
- Sin verificar en vivo: el último paso del tutorial con «Abrir la guía» (el recorrido
  navega a rutas reales, que la cuenta de prueba no pasa) y el punto de no leídos con
  datos reales. Tests nuevos: `lib/ayuda/guia.test.ts` (rutas, pasos del tutorial,
  «ninguna sigla sin su término», todo el glosario usado) y
  `components/calendario/labels.test.ts`.

## 4. Ficheros (entrenos-atleta)

Nuevos: `app/(app)/ayuda/page.tsx`, `lib/ayuda/guia.ts` (+ test),
`components/calendario/labels.test.ts`. Tocados: `app/(app)/page.tsx`,
`app/(app)/ajustes/page.tsx`, `app/(app)/ajustes/disponibilidad/formulario.tsx`,
`app/(app)/analitica/page.tsx`, `app/(app)/actividades/page.tsx`,
`app/(app)/objetivos/{page,nuevo-objetivo}.tsx`, `app/(app)/integraciones/page.tsx`,
`app/(app)/zonas/actions.ts` y `lib/intervals-icu/traer-al-momento-actions.ts`
(revalidan `/analitica`), `components/hoy/{cabecera-de-hoy,hoy-screen,panel,feedback-sheet}.tsx`
y sus `.module.css`, `components/bienvenida/{recorrido.ts,tutorial.tsx}`,
`components/calendario/labels.ts`, `components/notifications/notification-opt-in.tsx`.
Sin commits.
