# Carga de Nexo — ANTES (14-nov-2026)

Lo que tarda Nexo en enseñar **contenido útil** (no el esqueleto) y en cambiar de
pestaña, medido como lo sufre un atleta: Playwright a **390×844, perfil Android
(Pixel 7), red «Slow 4G» de Lighthouse (150 ms de RTT, 1,6 Mbit/s) y CPU ×4**.
Toda petición no-GET abortada; service worker bloqueado; caché vaciada antes de
cada carga en frío. Mediana de 3 cargas (producción) y de 6 (build local, 2
rondas × 3). Script reproducible: `entrenos-atleta/scripts/medir-carga.mjs`.

«Contenido útil» = en `#contenido` no queda ningún esqueleto visible (`.esqueleto`
ni los huecos `panelEsperando` de «Hoy»), hay texto y eso se mantiene 300 ms; el
tiempo es el del primer fotograma de esa ventana, desde el inicio de la navegación.

## 1. Producción (https://entrenos-atleta.vercel.app, versión 78f40d4)

**El atleta de prueba (`tests/.auth/atleta-prueba.json`) se queda en
`/consentimientos`**: le falta un consentimiento obligatorio y aceptarlo sería
escribir en producción. Así que en producción solo se pueden medir las públicas y
lo que cuesta llegar a `/consentimientos` desde cada ruta (proxy + layout de (app)
+ redirección). Las pantallas con datos se midieron con el build de producción
local (sección 2).

| Pantalla pedida | Acaba en | Listo (ms) | FCP | TTFB servidor* | HTML completo* | HTML kB | JS kB (gzip / sin comprimir) | CSS kB |
|---|---|---|---|---|---|---|---|---|
| Hoy | /consentimientos | 1342 | 1680 | 84 | 315 | 8 | 48 / 145 | 42 |
| Calendario | /consentimientos | 1445 | 1848 | 70 | 282 | 8 | 48 / 145 | 42 |
| Día | /consentimientos | 1285 | 1660 | 87 | 332 | 8 | 92 / 301 | 42 |
| Analítica | /consentimientos | 1414 | 1760 | 68 | 249 | 8 | 100 / 319 | 42 |
| Actividades | /consentimientos | 1422 | 1804 | 56 | 446 | 8 | 48 / 145 | 42 |
| Grupo | /consentimientos | 1350 | 1664 | 49 | 673 | 8 | 48 / 145 | 42 |
| Chat del grupo | /consentimientos | 1215 | 1552 | 58 | 305 | 8 | 48 / 145 | 42 |
| Coach | /consentimientos | 1236 | 1532 | 53 | 310 | 8 | 48 / 145 | 42 |
| Ajustes | /consentimientos | 1295 | 1566 | 112 | 339 | 8 | 48 / 145 | 42 |
| Tiempo | /consentimientos | 1251 | 1576 | 65 | 326 | 8 | 40 / 127 | 42 |
| Consentimientos | — | 1208 | 1598 | 65 | 294 | 8 | 48 / 145 | 42 |
| Privacidad | — | 1302 | 1416 | 71 | 234 | 23 | 44 / 135 | 42 |
| Términos | — | 1178 | 1224 | 71 | 182 | 11 | 44 / 135 | 42 |

\* Sin red simulada (es el tiempo del servidor más un viaje). Cambio de pestaña en
producción: no medible (`/consentimientos` no tiene barra).

**Lo que sí dice producción de las consultas** (`pg_stat_statements`, solo
lectura, acumulado de todos los atletas): las lecturas de actividades del PMC
(545 días, ~33 columnas) son las más caras: `trainingpeaks_activities` 87 ms de
media × 8.738 llamadas, `intervals_activities` 860-960 ms de media en sus
variantes largas (máximos de 7-8 s); `workout_assignments` con sus embeds,
86-106 ms de media.

## 2. Build de producción local (mismo commit 78f40d4, contra la BD de producción)

`next build` + `next start` en un worktree aparte (node_modules enlazado), en el
puerto 3100. Dos parches **solo de medición**, que no van en el código: saltarse la
redirección a `/consentimientos` (la lectura se sigue haciendo y contando) y
contar cada petición a Supabase desde el servidor (y bloquear las escrituras:
`grupo_chat_marcar_leido` quedó bloqueada en el chat). Ojo: desde casa cada viaje
a Supabase cuesta ~80-100 ms; desde Vercel (dub1, junto a Supabase) unos pocos ms,
así que en producción los viajes en serie pesan menos que aquí y las consultas
caras (sección 1) más.

| Pantalla | Listo 4G (ms) | FCP | TTFB servidor | HTML completo (servidor) | JS kB (gzip / sin comprimir) | Consultas Supabase | …de ellas `auth/v1/user` |
|---|---|---|---|---|---|---|---|
| Hoy | 1744 | 942 | 94 | 1363 | 112 / 364 | 56 | 17 |
| Calendario | 1202 | 932 | 94 | 486 | 56 / 171 | 39 | 23 |
| Día | 1506 | 886 | 85 | 866 | 60 / 181 | 41 | 16 |
| Analítica | 1183 | 1256 | 83 | 763 | 39 / 127 | 34 | 17 |
| Actividades | 1185 | 932 | 101 | 668 | 39 / 127 | 34 | 20 |
| Grupo | 1525 | 1232 | 100 | 1191 | 39 / 127 | 32 | 19 |
| Chat del grupo | 1155 | 1236 | 91 | 617 | 42 / 135 | 27 | 18 |
| Coach | 2665 | 882 | 89 | 474 | 263 / 871 | 23 | 16 |
| Ajustes | 1201 | 1262 | 91 | 531 | 39 / 127 | 40 | 26 |
| Tiempo | 1148 | 866 | 88 | 843 | 42 / 135 | 29 | 18 |
| Privacidad (estática) | 1139 | 1254 | 88 | 90 | 42 / 135 | 10 | 10 |

«Consultas» = todas las peticiones del servidor a Supabase mientras se carga la
pantalla (HTML + las precargas RSC que lanzan sus enlaces). CSS: 45 kB en todas.

### Cambio de pestaña (barra inferior, 4G + CPU ×4, mediana de 4)

| Toque | Hasta contenido (ms) | Consultas |
|---|---|---|
| Hoy → Calendario | 814 | 17 |
| Calendario → Grupo | 2323 | 17 |
| Grupo → Hoy (vuelve) | 1785 | 40 |
| Hoy → Analítica | 1106 | 19 |
| Analítica → Ajustes | 792 | 24 |
| Ajustes → Calendario (vuelve, <30 s) | 885 | 17 |
| Calendario → Hoy (vuelve) | 1747 | 40 |

Volver a una pestaña vista hace segundos la pedía ENTERA otra vez, con esqueleto y
todas sus consultas (`staleTimes.dynamic` = 0, el defecto).

## 3. Waterfalls y causas (por impacto)

1. **El proxy preguntaba al servidor de Auth en CADA petición** (`auth.getUser()`
   en `lib/supabase/middleware.ts`), también en cada precarga RSC de cada enlace
   visible (barra, lateral, filas de Ajustes): 16-26 de las 23-56 peticiones a
   Supabase de cada pantalla eran `GET /auth/v1/user`, ~80-100 ms de TTFB cada
   página aquí, y hasta las páginas estáticas (Privacidad: 10). El layout lo
   repetía otra vez (`getCurrentUser` → `getUser`).
2. **«Hoy» en serie**: `loadHoy` (3 viajes) → sitios → nota del entrenador →
   pertenencia al grupo → (días de carrera) zonas; y el PMC (545 días, la lectura
   más cara) y la semana del calendario NO arrancaban hasta acabar todo eso. HTML
   completo 1,36 s, 56 consultas; `tramoConDatos` (4 consultas) se hacía 3 veces.
3. **Analítica bloqueada**: última actividad → agregados de zonas (todo el
   histórico) en serie y FUERA de Suspense; los totales, los picos y la potencia
   de carrera no empezaban hasta acabar.
4. **Día y Actividades con colas en serie**: rangos de zona y notas después del
   `Promise.all` (Día); el recuento de sesiones hechas después de todo (Actividades);
   en `loadAssignments` las actividades emparejadas iban después de las sueltas.
5. **Consentimientos leídos dos veces** en Ajustes (layout + página) y sitios del
   tiempo esperados a mitad del JSX.
6. **Coach: 263 kB gzip / 871 kB de JS** (el cliente de Supabase del navegador con
   Realtime, ~240 kB, más el chat): con CPU ×4 el contenido no está hasta 2,7 s.
7. Lecturas grandes que siguen ahí (ver «Pendiente» en el informe de después):
   PMC de 545 días × 33 columnas en Hoy, Calendario y Actividades; `Coach` lee el
   hilo entero sin límite; Analítica y Actividades ESCRIBEN durante el render
   (`fn_picos_reservar/guardar`, `fn_sparklines_guardar`).
