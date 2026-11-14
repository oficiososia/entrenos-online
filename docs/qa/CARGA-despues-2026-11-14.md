# Carga de Nexo — DESPUÉS (14-nov-2026)

Mismas condiciones y mismo script que `CARGA-antes-2026-11-14.md`
(`entrenos-atleta/scripts/medir-carga.mjs`: 390×844 Android, Slow 4G, CPU ×4,
solo GET). **Producción no se ha vuelto a medir**: los cambios no están
desplegados (sin commit ni push). El antes/después es el **build de producción
local** de cada versión (worktrees aparte, puerto 3100, BD de producción en solo
lectura), medidos alternando antes → después → antes → después; mediana de 6
cargas por pantalla y de 4 por cambio de pestaña. tsc, eslint (0 errores) y vitest
(202 ficheros, 2.210 tests) en verde; el guardián de CSS del build pasa.

## Pantallas: antes → después

| Pantalla | Listo 4G (ms) | TTFB servidor (ms) | HTML completo servidor (ms) | Consultas Supabase | `auth/v1/user` | JS gzip kB |
|---|---|---|---|---|---|---|
| Hoy | 1744 → **1204** | 94 → 8 | 1363 → **821** | 56 → **39** | 17 → 0 | 112 → 75 |
| Calendario | 1202 → 1167 | 94 → 8 | 486 → 300 | 39 → **16** | 23 → 0 | 56 → 46 |
| Día | 1506 → **1203** | 85 → 7 | 866 → **456** | 41 → **25** | 16 → 0 | 60 → 39 |
| Analítica | 1183 → 1157 (FCP 1256 → **874**) | 83 → 7 | 763 → **399** | 34 → **17** | 17 → 0 | 39 → 39 |
| Actividades | 1185 → 1187 | 101 → 8 | 668 → 355 | 34 → **14** | 20 → 0 | 39 → 53* |
| Grupo | 1525 → 1506 | 100 → 9 | 1191 → 1386** | 32 → **13** | 19 → 0 | 39 → 55* |
| Chat del grupo | 1155 → 1165 | 91 → 9 | 617 → 497 | 27 → **9** | 18 → 0 | 42 → 42 |
| Coach | 2665 → 2776 | 89 → 8 | 474 → 283 | 23 → **7** | 16 → 0 | 263 → 263 |
| Ajustes | 1201 → 1181 | 91 → 6 | 531 → 330 | 40 → **14** | 26 → 0 | 39 → 39 |
| Tiempo | 1148 → 1188 | 88 → 7 | 843 → 511 | 29 → **11** | 18 → 0 | 42 → 42 |
| Privacidad (estática) | 1139 → 1131 | 88 → 8 | 90 → 9 | 10 → **0** | 10 → 0 | 42 → 42 |

\* El JS medido en el momento «listo» incluye lo que la precarga ya haya bajado de
otras rutas; las pantallas no han ganado código (mismas dependencias).
\*\* Grupo no se ha tocado: sus RPC (`grupo_*`, 300-450 ms cada una desde aquí)
varían de una ronda a otra.

En las que ya iban a ~1,15-1,2 s el suelo es la propia red 4G simulada (HTML + JS
+ CSS en frío); lo que cambia ahí es el servidor (HTML completo) y las lecturas.

## Cambio de pestaña: antes → después

| Toque | ms | Consultas |
|---|---|---|
| Hoy → Calendario | 814 → 704 | 17 → 15 |
| Calendario → Grupo | 2323 → 1934 | 17 → 11 |
| Grupo → Hoy (vuelve) | 1785 → **241** | 40 → **0** |
| Hoy → Analítica | 1106 → 866 | 19 → 15 |
| Analítica → Ajustes | 792 → 674 | 24 → 14 |
| Ajustes → Calendario (vuelve) | 885 → **652** | 17 → **0** |
| Calendario → Hoy (vuelve) | 1747 → **337** | 40 → **0** |

Volver a una pestaña vista en los últimos 30 s pinta lo ya leído, sin esqueleto y
**sin ninguna consulta**.

## Qué se ha cambiado (entrenos-atleta, sin commit)

1. **Proxy y sesión sin viaje a Auth** — `lib/supabase/middleware.ts`:
   `getClaims()` en vez de `getUser()` (verifica el JWT ES256 en local con el JWKS
   cacheado en memoria y sigue refrescando el token caducado y sus cookies; es la
   llamada que recomienda Supabase para el proxy). `lib/auth.ts`: nuevo
   `getCurrentUserId` (getClaims, `React.cache`) para resolver el atleta;
   `getCurrentUser` (usuario completo) queda para quien lo necesita. Efecto: 0
   `auth/v1/user` por pantalla (antes 16-26) y TTFB de ~90 ms a ~8 ms aquí.
   *Contrapartida*: una sesión revocada en Auth sigue valiendo hasta que caduca su
   JWT (≤ 1 h); la RLS sigue mandando en cada consulta. Los dos ficheros son
   ESPEJO «adaptado»: el cambio está anotado en su cabecera; llevarlo al entrenador
   es decisión aparte.
2. **«Hoy» en paralelo** — `app/(app)/page.tsx`: sitios, pertenencia al grupo, nota
   del entrenador (`leerNotaDelEntrenador` acepta la sesión en foco como promesa;
   la regla del nombre no se toca), PMC y semana del calendario salen al principio,
   a la vez que `loadHoy`. Mismas lecturas, antes.
3. **Lecturas repetidas y colas en serie** — `tramoConDatosDeLaPeticion`
   (`lib/athlete/calendar.ts`, `React.cache`): 1 vez por petición en vez de 3 en
   Hoy; `loadAssignments` (`lib/athlete/queries.ts`) lee lo emparejado a la vez que
   las sueltas; Día lanza rangos de zona y notas en paralelo; Actividades, el
   recuento de hechas a la vez que el resto; consentimientos leídos una vez por
   petición (`leerMisConsentimientosDeLaPeticion`, layout + Ajustes) y los sitios
   de Ajustes dentro de su `Promise.all`.
4. **Analítica en streaming** — `app/(app)/analitica/page.tsx`: «Tiempo en zonas» en
   su propio `<Revelado>` con un esqueleto de su tamaño (medido 206-214 px vacío;
   300 px): las cuatro secciones arrancan a la vez y la cabecera pinta enseguida
   (FCP 1256 → 874 ms).
5. **Datos anteriores al navegar** — `next.config.ts`:
   `experimental.staleTimes.dynamic = 30`. Volver a una pestaña en ≤ 30 s no pide
   nada al servidor. No deja datos viejos tras escribir: las acciones hacen
   `revalidatePath`, y «Tirar para recargar» y `RefrescarAlVolver` siguen igual.
   Es la única «caché» nueva y **reduce** lecturas (plan Nano); no hay sondeos ni
   precargas nuevas (la barra ya precargaba hasta su `loading.tsx`, sin consultas).
6. `scripts/medir-carga.mjs`: el medidor (nuevo, para repetir esta medición).

Probado y **descartado**: cargar con `import()` el cliente de Supabase del navegador
en el chat (Coach). Bajaba ese código después de pintar, pero el total de JS subía
(321 kB) y Coach tardaba más (3,3 s): revertido.

## Pendiente (no hecho, por riesgo o por no ser de este encargo)

- **Coach (2,7 s)**: 263 kB gzip de JS (cliente de Supabase con Realtime + chat);
  y `fetchChannelMessages` lee el hilo ENTERO sin límite. Paginar el hilo cambia la
  pantalla: decisión de producto.
- **PMC de 545 días × ~33 columnas** (Hoy, Calendario, Actividades): una lectura
  estrecha (fecha, TSS, deporte) en `leerCargaDeAtletas` es lo que más bajaría el
  disco leído; `metrics-sql.ts` es ESPEJO con el entrenador (el CTL debe coincidir),
  así que va en los dos repos a la vez.
- **Escrituras durante el render**: `fn_picos_reservar/guardar` (Analítica) y
  `fn_sparklines_guardar` (Actividades) y `grupo_chat_marcar_leido` /
  `athlete_mark_channel_read` lanzados sin esperar (pueden perderse al cerrar la
  función). Mejor en una acción o un cron.
- Chat del grupo usa el esqueleto de `/grupo` (otra forma); `lib/grupo-chat` no se
  ha tocado (otro agente).
- «Hoy»: la insignia y «Tu grupo» tienen `fallback={null}` (empujan al llegar).
- Medir en producción tras el despliegue con la misma cuenta cuando tenga los
  consentimientos (`node scripts/medir-carga.mjs https://entrenos-atleta.vercel.app salida.json 3`).
