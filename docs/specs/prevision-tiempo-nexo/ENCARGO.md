# Encargo: el tiempo sobre las sesiones que vienen (Nexo)

> Para el agente que lo implemente. Repo: `C:\Users\migue\Desktop\entrenos-atleta`
> (la app del atleta, «Nexo»). Léelo entero antes de tocar nada.

## Qué quiere el atleta

Abrir su sesión de hoy o de un día próximo y ver **cuándo va a llover**, con
viento y temperatura, para decidir **a qué hora sale**. Nada más. No es un
widget del tiempo: es el tiempo **de su entreno**.

## Las decisiones ya tomadas (del entrenador; no se discuten, se cumplen)

1. **Ubicación: las dos.** Una localidad guardada en Ajustes/Perfil es la de
   por defecto; el GPS del móvil la sustituye en el momento si el atleta lo
   pide (está de viaje). Sin localidad guardada y sin GPS → no hay previsión,
   y se le ofrece guardar su localidad (un enlace, no un texto largo).
2. **Pantallas: «Hoy» y el detalle del día** (`app/(app)/calendario/dia/[date]/page.tsx`).
   **No** en la semana del calendario.
3. **Las sesiones no tienen hora →** tira por horas del día + **ventanas secas
   marcadas**. El atleta decide cuándo salir; la app no elige por él.
4. **Solo al aire libre:** bici, carrera y aguas abiertas. Piscina, rodillo,
   cinta y gimnasio **no** llevan tiempo.

## Lo que YA existe (úsalo, no lo dupliques)

- `lib/meteo/open-meteo.ts` — cliente con la suscripción de pago
  (`OPEN_METEO_API_KEY` → `customer-api.open-meteo.com`), `redondearCoordenada`,
  `hostOpenMeteo`, `mapearRespuesta`, `ATRIBUCION_OPEN_METEO(_ENLACE)`.
  Lleva `import "server-only"`. **Es ESPEJO idéntico** de
  `entrenos-online/lib/meteo/open-meteo.ts` (y `tipos.ts` también): lo que
  cambies ahí, llévalo al otro repo en el mismo paso.
- `lib/meteo/tipos.ts` — `CondicionMeteo`. Hoy **no tiene precipitación**:
  `VARIABLES_HORARIAS` no pide `precipitation` ni `precipitation_probability`.
- `lib/meteo/wbgt.ts` y `components/hoy/ajuste-calor-*` — el aviso de calor de
  «Hoy» (solo carrera). Ya pide el GPS en el cliente y redondea a 2 decimales.
- `app/(app)/donde-entrenar/viento-texto.ts` — `cardinalDe`, `describirViento`.
  Reutilízalo para el texto del viento.
- `supabase/migrations/20260815073201_athletes_self_update.sql` — la RPC
  `athlete_update_own_profile` (security definer) es **la única vía** por la que
  el atleta escribe en `athletes`. No añadas una policy de UPDATE directa.

**Antes de crear un fichero**, mira `docs/ESTRUCTURA.md` (si existe en este
repo) y la estructura de `lib/` por dominio. La lógica pura va en `lib/meteo/`
con su test al lado; las pantallas solo pintan.

## Qué hay que construir

### 1. Datos: precipitación en el cliente meteorológico
- Añadir a lo horario `precipitation` (mm), `precipitation_probability` (%) y
  `weather_code` (para el icono). Extender `CondicionMeteo` con campos
  **nullable** (el histórico/archivo puede no traer probabilidad). No romper a
  quien ya lo usa: el WBGT, el clima de actividades y el webhook de Strava.
- Una función nueva, p. ej. `obtenerPrevisionDelDia(lat, lon, fechaLocal)`, que
  devuelva las horas de ese día **en hora de Madrid** (`timezone=Europe/Madrid`
  o convertir desde UTC; decide uno y documéntalo — hoy el cliente pide UTC).
  Previsión útil hasta **7 días**; más allá, no se pide ni se enseña nada
  (la memoria del proyecto descarta pronósticos largos: no sostienen decisiones).
- Caché: `fetch` con `next: { revalidate: 1800 }` o equivalente por
  `(lat2dec, lon2dec, fecha)`. Que abrir y cerrar la pantalla no gaste
  llamadas.

### 2. Lógica pura y testeada: `lib/meteo/ventanas-secas.ts`
- Entrada: las horas del día. Salida: tramos contiguos **secos**.
- Regla de «seco» como **parámetro con nombre, no número suelto**
  (los valores de doctrina son configurables): por defecto
  `probabilidad < 30 % Y precipitación < 0,2 mm`. Escríbelo en la cabecera
  como valor por defecto elegido por nosotros, **no** como dato de literatura.
- Solo horas de luz útiles (p. ej. 06:00–22:00) y, si es hoy, **solo las que
  quedan** (no ofrecer «seco de 7 a 9» a las 12).
- Ventanas de al menos 1 hora. Si todo el día es seco → un solo mensaje
  («Seco todo el día»), no 16 casillas verdes. Si no hay ninguna → decirlo.
- Tests con casos: todo seco, todo lluvia, lluvia solo a mediodía, hoy a media
  tarde, horas con probabilidad `null`, cambio de hora (último domingo de
  octubre: el día tiene 25 horas).

### 3. Qué sesiones llevan tiempo: `lib/meteo/sesion-al-aire-libre.ts`
- **Averigua primero cómo se marca hoy una sesión de rodillo, cinta o aguas
  abiertas** en el modelo (`lib/workouts/`, el título, la estructura, el
  `equipment_profile`…). Hay pistas en `lib/actividades/discipline.ts`, pero
  eso es de ACTIVIDADES hechas, no de sesiones planificadas.
- Si existe una marca fiable, úsala. Si no existe: bici y carrera **sí**
  llevan tiempo salvo que el título diga rodillo/cinta/indoor/Zwift; natación
  **no**, salvo que diga aguas abiertas/mar/lago/open water. Esa heurística va
  en una función con test y **se dice en el informe** como límite conocido.

### 4. Localidad guardada (migración + Ajustes)
- Columnas en `athletes`: `weather_place_name text`, `weather_lat numeric`,
  `weather_lon numeric` (nombres a tu criterio si hay convención, pero UNA
  sola fuente). Coordenadas guardadas **ya redondeadas a 2 decimales**.
- Ampliar `athlete_update_own_profile` con los parámetros nuevos (validar
  rangos lat/lon). Mantener el `revoke ... from anon` que ya tiene.
- **Escribe la migración, NO la apliques.** La aplica el dueño o se aplica con
  su permiso explícito. Regenera los tipos de `lib/database.types.ts` a mano
  si hace falta para compilar y dilo.
- En Ajustes: una fila «Tu localidad para el tiempo» con buscador. Para pasar
  de nombre a coordenadas usa el geocoding de Open-Meteo
  (`geocoding-api.open-meteo.com/v1/search?name=…&language=es&countryCode=ES`;
  con clave, el host `customer-geocoding-api`; **compruébalo** antes de
  asumirlo). Solo España, como el resto de «Dónde entrenar». Botón
  «Usar mi ubicación» que rellena desde el GPS.

### 5. Pantalla
- Componente compartido (p. ej. `components/meteo/tiempo-de-la-sesion.tsx`)
  que usan «Hoy» y el detalle del día. **Uno**, no dos copias.
- Contenido, en este orden: la(s) **ventana(s) seca(s)** en una línea
  («Seco de 7 a 11 y de 17 a 20»), la **tira por horas** (hora, icono,
  % de lluvia, temperatura; desplazable en horizontal en móvil), y una línea
  de viento solo si es relevante (≥ 15 km/h o rachas ≥ 30). Debajo, la
  atribución con `ATRIBUCION_OPEN_METEO_ENLACE` enlazada a open-meteo.com
  (licencia CC BY 4.0, es obligatoria) y el sitio usado («en Alcobendas» /
  «donde estás»).
- Una sola tarjeta por día aunque haya dos sesiones al aire libre ese día.
- Sin sesión al aire libre ese día → no se pinta nada (ni un hueco vacío).
- Estado de carga discreto; si Open-Meteo falla, **no tumba la pantalla**
  (regla de la casa: el error se loguea, no se traga y no rompe «Hoy»), y el
  atleta ve «No se ha podido cargar el tiempo», no un hueco mudo.

### Estilo (Nexo)
- Lee `globals.css` y copia el lenguaje de las tarjetas ya rediseñadas de
  «Hoy». Móvil primero (390 px), tablas/filas densas, **cero textos
  explicativos tipo IA** (nada de «Aquí puedes ver…»).
- **Prohibido `tabular-nums`** (globals.css lo prohíbe desde el 28-oct).
- Tutea al atleta. Los comentarios del código, en español y en tercera persona,
  con la misma densidad que el código de alrededor.
- Iconos de `lucide-react` (ya está), sin dependencias nuevas.
- Animaciones: usa los tokens `--dur-*` / `--ease-*` que ya existen; nada nuevo.

## Lo que NO se hace

- No ajustar ritmos por lluvia (no hay literatura que lo respalde).
- No cancelar ni mover sesiones; la app informa, el atleta decide.
- No tocar la semana del calendario.
- No mandar coordenadas en la URL de la app ni sin redondear a Open-Meteo.
- No llamar a Open-Meteo desde el cliente: siempre por server action / servidor
  (la clave no puede salir al navegador).
- No gastar OpenAI ni ningún modelo: esto no lleva IA.

## Cuidado con el árbol de trabajo

El checkout de `entrenos-atleta` tiene **127 ficheros sin commit** del arco de
animaciones de Nexo (fases 1-5), incluidos `components/hoy/*` y el detalle del
día. **Trabaja encima, sin commits ni push, y no deshagas nada de eso.** Si un
fichero que necesitas tocar está modificado, edita sobre lo que hay.

## Cómo se da por terminado (todo, no una parte)

1. `npx tsc --noEmit` limpio, los tests nuevos y **toda** la suite pasan
   (`npm test`), `npm run build` limpio.
2. **Verlo en pantalla de verdad**, no solo tests: servidor de dev, sesión de
   la atleta de prueba con `tests/.auth/atleta-prueba.json` (el `.env.local`
   está vetado). Carla no tiene sesión hasta el 2-nov: mira
   `/calendario/dia/2026-11-02` y los días siguientes. **No adelantes la fecha
   del servidor** (rompe la sesión de Supabase). Capturas a 390×844 y a
   1366×1024 (el entrenador usa iPad), claro y oscuro.
3. Instrumenta una vez lo que llega de verdad de Open-Meteo para ese día
   (la lección de este proyecto: los fallos de meteo salieron con el dato
   real, no en los tests) y confirma que la ventana seca que se pinta
   coincide con las horas de la respuesta.
4. Si la localidad aún no se puede guardar porque la migración no está
   aplicada, verifica con GPS simulado y dilo claramente.

## Tienes autoridad para negarte

Si al mirar el código ves que algo de este encargo es incorrecto, duplica un
concepto que ya existe, o choca con otra cosa, **para y dilo** en vez de
forzarlo. Mejor un «esto no encaja por X» que una implementación que dice al
atleta algo que no es verdad.

## Informe final

Qué ficheros tocaste (incluido el espejo en `entrenos-online`), la migración y
si está aplicada o no, cómo se marca rodillo/aguas abiertas (y si es heurística),
qué viste en pantalla con las capturas, y lo que quede sin verificar.
