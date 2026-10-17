# Cierre de la interfaz del entrenador — hallazgos

> **Qué es esto.** Auditoría de cierre de la interfaz del ENTRENADOR **conducida
> en pantalla**, no leída en el código. Cada afirmación se marca **HOY** (lo que
> el sistema hace ahora mismo, con `fichero:línea` y con lo que se vio en la
> pantalla), **DOCTRINA** (lo que dice su método, con fuente) o **PROPUESTA**
> (lo que este documento sugiere y **nadie ha aprobado**). Convención tomada de
> [`docs/NUCLEO-PERIODIZACION.md`](../../NUCLEO-PERIODIZACION.md) §0.1.
>
> **Fecha**: 2026-08-29 · **Base**: `main`, commit `ac0b556`, dev server local.
> **Cómo se midió**: sesión de coach pre-grabada (`tests/.auth/coach.json`) y
> tres arneses temporales de Playwright que recorrieron la jornada entera,
> censaron **cada control interactivo de 32 pantallas** (rol, nombre accesible,
> `href`, estado deshabilitado) y comprobaron a mano los hallazgos dudosos.
> Los arneses se borraron al terminar; el censo crudo quedó en
> `.qa-shots/cierre-censo.json` y las capturas en `.qa-shots/cierre/`.
>
> **Por qué en pantalla y no en el código.** Esta misma mañana la auditoría por
> código no vio que `/periodization` estaba entera caída en un error boundary,
> con `tsc` limpio y 8.344 tests en verde. La pantalla manda.

---

## §0 · Veredicto, con números

**La interfaz está mejor de lo que la premisa sugería.** Los números primero,
para que se pueda discutir el alcance y no la impresión:

| Medida | Resultado |
|---|---|
| Pantallas recorridas | **32** |
| Rutas que revientan | **0** — ninguna cayó, ninguna dio 5xx, ninguna quedó en blanco |
| Peticiones 4xx/5xx durante todo el recorrido | **0** |
| Excepciones no capturadas (`pageerror`) | **0** |
| Errores de consola propios | **1** (`/library`, `data-slot` — ya en curso por otro agente) |
| Errores de consola ajenos | **1** (`/sessions/new`, contador interno de `@dnd-kit`) |
| Controles visibles censados | **~2.900** en 32 pantallas |
| Controles que existen y **no hacen nada** | **0** encontrados |

**No hay ni un solo botón muerto.** Se probaron uno a uno los sospechosos
—«Editar metodología», «Prefiero el formulario», «Comparar», los diálogos de
`/periodization?form=1`— y todos hacen lo que dicen. Eso incluye retractar
cuatro hallazgos que parecían buenos y no lo eran (§7).

Lo que sí hay es **otra cosa, y más cara**: pantallas que se contradicen entre
sí con números, textos que mandan al coach a sitios que no existen, y **la jerga
del código filtrándose a la pantalla en 130+ apariciones medidas**. Ese es el
trabajo de cierre que queda.

---

## §1 · Rutas recorridas y rutas que NO se recorrieron

**Esto acota el alcance real. Lo que no está aquí abajo, no está comprobado.**

### Recorridas (32 pantallas, todas con la sesión de coach)

`/dashboard` · `/athletes` · `/athletes/[id]` (pestaña Resumen) ·
`/athletes/[id]/analysis` (pestaña Calendario) · `/periodization` ·
`/periodization?testAthletes=1` · `/periodization/nueva` ·
`/periodization/nueva?form=1` · `/periodization?form=1` (con su diálogo abierto) ·
`/periodization/comparar` (vacía, con `?testAthletes=1`, y con 2 filas marcadas) ·
`/periodization/[id]` **y sus 6 pestañas** (Resumen · Foto · Calendario ·
Progresiones · Por validar · Cumplimiento) · `/periodization/[id]/objetivos` ·
`/library` · `/library/new` · `/library/reparto` ·
`/library/celda/natacion/Z1/desarrollo_activar` · `/library/blocks/503` ·
`/library/admin/migrate-families` · `/library/admin/regenerate` ·
`/metodologias` · `/knowledge` · `/knowledge/new` · `/mensajes` · `/agentes` ·
`/usage` · `/perfil` · `/settings` · `/chat` · `/sessions/new` · `/dev/design` ·
y las **4 rutas de migaja** que resultaron ser 404 (§3.1).

### NO recorridas — no comprobado

- **La ficha de una sesión dentro del calendario** (`assignment-detail-sheet`).
  No se abrió ninguna tarjeta del microciclo. Es el punto de trabajo más denso
  de la app y **queda entero sin auditar**.
- **Los diálogos de acción**: «Editar» del plan, «Clonar a otro atleta»,
  «Guardar como plantilla», «Nuevo atleta», «Añadir lesión», «Duplicar semana»,
  «Generar semana», «Dictar pieza», «Importar libro».
- **Pestañas no abiertas**: Zonas y Periodizaciones de la ficha del atleta;
  PMC, Actividades y Carga de `/analysis`; Apariencia, Integraciones y Cuenta de
  `/settings`.
- **Un hilo de chat abierto** (`/chat/[id]`), un documento
  (`/knowledge/[id]`, `/knowledge/[id]/edit`) y una pieza
  (`/library/piezas/[sessionId]`).
- **El catálogo fuera de natación-bloques**: solo se vio
  `type=block&disc=natacion`. Calentamientos, vueltas a la calma, sesiones,
  transiciones, bici, carrera y gimnasio **no se abrieron**, ni la
  «hoja completa» (`&vista=hoja`).
- **El copiloto en vivo**: no se envió ni un mensaje a la IA. Cero crédito
  gastado, y por tanto **cero comprobación** de lo que responde.
- **Móvil / responsive** y las pantallas de `(auth)`: login, registro,
  recuperar contraseña.

---

## §2 · Las 10 cosas que quitaría, por daño

Ordenadas por lo que le cuesta al entrenador, no por pantalla.

### 1. El aviso más visible del plan manda a dos sitios que no existen

**HOY** — `lib/periodization/plan-warnings.ts:106`. En la cabecera de
`/periodization/[id]`, **sobre las seis pestañas** (o sea: se lee en todas), el
aviso «CTL de partida desconocido» termina así:

> *«Conecta al atleta con **Strava** para que el CTL se calcule solo, o
> **introduce su CTL actual a mano en su ficha**; el resto del plan no se ve
> afectado.»*

Las dos salidas están cerradas:

- **No hay ningún control para conectar Strava en toda la app del coach.**
  Barrido sobre `app/`, `components/` y `lib/`: cero coincidencias de
  `Conectar Strava`, `strava/authorize`, `/api/strava`. `components/strava/`
  contiene **solo gráficas y tablas** (`pmc-chart`, `activities-table`,
  `compliance-calendar`…), ni un botón de alta. La ficha del atleta ofrece
  únicamente *«Conexiones · intervals.icu»* (visto en pantalla).
- **No hay campo de «CTL actual» en la ficha del atleta.** El censo de
  `/athletes/[id]` no contiene la cadena «CTL» ni «Strava` en ninguna parte.
  El único input de CTL del repo es *«CTL objetivo»* dentro de la tarjeta de
  eventos (`components/athletes/athlete-goal-events-card.tsx:568`), que es la
  forma esperada **en la fecha del evento**, no la actual.

Es el callejón sin salida más caro de la app: el aviso está bien razonado, se
lee en las seis pestañas, y **ninguna de sus dos instrucciones se puede
ejecutar**.

**DOCTRINA** (contexto, no medido hoy) — memoria del proyecto
`project_strava_riesgo_licencia_api`: la §5.3 de la licencia de Strava prohíbe
usar sus datos con IA/RAG. Empujar al coach hacia Strava desde el motor no es
solo un camino roto, es el camino equivocado. El puente de esta app es
intervals.icu.

**PROPUESTA** — reescribir el aviso para que apunte a intervals.icu (que sí
tiene alta en la ficha) y **añadir el campo de CTL actual** que la frase ya
promete, o quitar esa mitad de la frase.

---

### 2. «% real» no es real: es el plan hablando de sí mismo

**HOY** — `lib/methodologies/compliance.ts:18` + `:26` + `:272` /
`components/periodization/methodology-compliance-panel.tsx:125` y `:160`.

La pestaña **Cumplimiento** pinta, por semana y zona:

> `Z2 | 60.65% obj / 70.2% real | +9.6%`

El campo se llama `actual_pct` y se etiqueta **«real»** en el texto visible y en
el `aria-label`. Pero se calcula **desde `workout_assignments`**, es decir desde
lo **planificado** — el propio tipo lo dice: `total_planned_seconds`. El atleta
de este plan **no tiene ni una actividad sincronizada**, y aun así el panel
muestra siete columnas de «% real».

Lo delata la propia app, dos pestañas más allá: en la **Foto** de ese mismo
plan, la fila **`ECO REAL`** está vacía (`·`) en las 10 semanas, y
`TSB PROYECTADO` también. Una fila es honesta con que no hay nada real; la otra
inventa la palabra.

Y hay una contradicción **dentro de la misma tarjeta**:

> `CUMPLIMIENTO METODOLÓGICO — PICO — SEM. 23 MAR (1/2)`
> `Z4 | 10.65% obj / 0% real | -10.6%`
> `Total planificado: 3h 17min`
> **`Esta semana: 1 Umbral`**

Dice que hay **1 sesión de Umbral** esa semana y que el tiempo en **Z4 es 0%**.
La Foto, para esa misma semana 8, pinta `Z4 … 1C` y `Z5 … 1C`.

**PROPUESTA** — renombrar la columna a «plan» (o «previsto») y dejar «real»
reservado para lo que venga del reloj. Investigar aparte por qué una semana con
1 sesión de umbral suma 0% de Z4 en tiempo.

---

### 3. El mismo motor dispara un aviso que la pestaña de al lado declara correcto

**HOY** — `lib/periodization/plan-warnings.ts:1139-1158` vs
`components/periodization/trayectoria-del-plan.tsx:35`, `:89`, `:143`, `:223`.

En la cabecera del plan (visible en las seis pestañas):

> *«**30 sesiones de carga usan bloques SIN escalera** (una única variación, o
> ninguna): no pueden subir de peldaño semana a semana. **Añade variaciones
> (peldaños) a esos bloques en la biblioteca** para que el atleta progrese.»*

Un clic más allá, en la pestaña **Progresiones** del mismo plan:

> `Z1 · N5 · ACTIVAR Y RECUPERAR — **Un peldaño (por diseño)** — 6 sesiones ·`
> **`Z1 y Z2 no llevan escalera: son rodajes, la dosis la pone la semana`**

Sumando las cuatro filas Z1/Z2 de esa pestaña: **28 de las 30 sesiones que el
aviso cuenta como defecto están declaradas correctas por diseño** por la
pantalla de al lado.

La causa está en el código: `noLadderBlockWarning` cuenta toda sesión de carga
con `collectFamilyRungs ≤ 1` **sin excluir zona alguna**, mientras
`trayectoria-del-plan` sí sabe que Z1/Z2 son rodajes.

**DOCTRINA** — la lectura de sus 2 años dice que Z1/Z2 progresan por volumen y
no por peldaño (`docs/biblioteca/README.md`, y la propia frase que la app ya
pinta). El aviso contradice la doctrina que la app misma escribe.

**PROPUESTA** — excluir Z1/Z2 del recuento del aviso, o dejarlo pero diciendo
«de las cuales N son rodajes por diseño».

---

### 4. `/library/reparto` da cuatro cifras distintas para lo mismo, en una pantalla

**HOY** — `app/(app)/library/reparto/page.tsx:46-48` y `:79-86` (cabecera,
cuenta **todas** las disciplinas) vs
`components/library/reparto-panel.tsx:342-352` (cuerpo, cuenta **solo la
disciplina elegida**). Captura: `.qa-shots/cierre/reparto.png`.

Cuatro frases, tres líneas de separación, ninguna dice de qué ámbito habla:

| Línea | Lo que dice |
|---|---|
| Cabecera | «Tienes **40** piezas… solo **29** llegan a uno. **36** bloques están sin nada. **Otros 50** son el entreno completo» |
| Cuerpo | «**36** bloques no tienen calentamiento, y los otros **106** se reparten **27** piezas» |
| Cuerpo | «**Otros 20** son el entreno completo» |
| Pie | «Vas a ponerle el calentamiento a **36** bloques, con **25** piezas distintas» |

**50 contra 20** para la misma frase («otros N son el entreno completo»), y
**29 / 27 / 25** para las piezas en uso. El `36` coincide en las dos primeras,
lo que hace creer que el ámbito es el mismo — y entonces el 50 vs 20 parece un
error de cálculo en vez de un cambio de alcance no anunciado.

**PROPUESTA** — o las dos frases se calculan sobre el mismo conjunto, o cada
una dice explícitamente su ámbito («en todo el catálogo» / «en natación»).

---

### 5. Cuatro enlaces de migaja que llevan a «Página no encontrada»

**HOY** — `components/layout/breadcrumbs.tsx:51`:

```ts
const href = "/" + segments.slice(0, idx + 1).join("/");
```

La migaja fabrica un enlace para **cada segmento intermedio** sin comprobar que
la ruta exista. Comprobado navegando a cada uno: **los cuatro pintan la pantalla
«Página no encontrada. El recurso que buscas no existe o fue movido.»**

| Migaja | `href` | Dónde aparece |
|---|---|---|
| **Celda** | `/library/celda` | en **toda** ficha de celda |
| **Natación** | `/library/celda/natacion` | ídem |
| **Z1** | `/library/celda/natacion/Z1` | ídem |
| **Bloques** | `/library/blocks` | en **toda** ficha de bloque |

Capturas: `.qa-shots/cierre/celda.png`, `.qa-shots/cierre/bloque-503.png`.

Y en la misma migaja, el problema hermano: **segmentos crudos**. `ROUTE_LABELS`
(`components/layout/nav-items.ts:43-68`) no tiene entrada para `perfil`,
`reparto` ni `regenerate`, así que la migaja pinta literalmente
**«Biblioteca › reparto»**, **«perfil»** y **«Biblioteca › Admin › regenerate»**
en minúscula (visto en `reparto.png` y `perfil.png`).

---

### 6. El menú de cuenta del coach lleva a una pantalla que le habla como atleta

**HOY** — `components/auth/account-menu-content.tsx:61` →
`app/(app)/perfil/page.tsx:31`. Captura: `.qa-shots/cierre/perfil.png`.

Los **dos** menús de cuenta (el del header y el del pie del sidebar) ofrecen
**«Mi perfil»** sin condición. El coach pulsa y aterriza en:

> # Tu perfil
> No tienes perfil de atleta asociado a tu cuenta. **Contacta con tu entrenador
> para que te vincule.**

**Cero controles** en `<main>`. La app le dice al entrenador que contacte con su
entrenador.

**DOCTRINA** — memoria `feedback_voz_entrenador_sobre_atleta`: habla el coach
sobre SU atleta, nunca el atleta en primera persona. Esta pantalla invierte los
papeles.

`/perfil` es superficie legítima del atleta en este repo (`app/(app)/layout.tsx:43`
lo dice), y el **banner** condicional que lo enlaza está bien. Lo que sobra es
el ítem **incondicional** del menú de cuenta.

**PROPUESTA** — mostrar «Mi perfil» solo cuando la cuenta tenga vínculo con
`athletes`; si no, apuntar a `/settings` (que es donde el coach edita su nombre).

---

### 7. Su palabra usada con el sentido del código, en la migaja y en tres títulos

**DOCTRINA** — [`docs/biblioteca/VOCABULARIO.md`](../../biblioteca/VOCABULARIO.md),
fechado 2026-08-21, colisiones #2 y #3, y el hecho de que él contestó
«no entiendo la pregunta» dos veces seguidas por esto:

> Su **celda** es la **casilla** del código, y la **celda** del código es su
> **bloque**. Están intercambiadas.

**HOY**, en pantalla:

| Dónde | Qué dice | Qué significa de verdad |
|---|---|---|
| `components/layout/nav-items.ts:58` | migaja **«Celda»** | la coordenada disciplina×zona×objetivo = **su bloque** |
| `components/layout/nav-items.ts:59` | migaja **«Bloques»** | `workout_blocks` = **UN nivel**, no su bloque |
| `app/(app)/library/blocks/[blockId]/page.tsx:1324` | **«REJILLA DE LA CELDA»** | rejilla del bloque |
| `components/library/cell-matrix-panel.tsx:715` | «**Rejilla de la celda**: cada columna es una dosis…» | ídem |
| `components/periodization/trayectoria-del-plan.tsx:256` | **«PROGRESIÓN POR CELDA»** + *««Sin celda» es una coordenada que tu biblioteca no tiene»* | la frase **confiesa** que «celda» = coordenada = su bloque |
| `app/(app)/library/page.tsx` (cabecera de `/library`) | «Cada **celda** es una escalera de 10 niveles» | eso es su **bloque**; su celda es un cuadrito |
| **`components/library/cell-matrix-panel.tsx:1703`** | **«pincha una casilla»** | la cadena exacta que el VOCABULARIO señala como colisión #3, **sigue viva** y aparece en **dos** pantallas |

Y en periodización la misma palabra tiene un tercer sentido legítimo
(«bloque» = mesociclo, en `/objetivos`). **Tres significados de «bloque» en la
misma app** sin que nada avise.

**PROPUESTA** — este es el punto donde no se puede improvisar: la traducción
correcta ya está escrita en `VOCABULARIO.md`. Aplicarla a la migaja y a los tres
títulos es mecánico. El resto es decisión suya.

---

### 8. Los identificadores del código, en pantalla: 130+ apariciones medidas

**HOY**, contado sobre el texto visible de cada pantalla:

| Pantalla | Qué se lee | Cuántos | Fichero |
|---|---|---|---|
| `/agentes` | `create_library_piece`, `grow_cell_matrix`, `set_period_objective`, `shape_foto_distribution`… | **54 apariciones / 37 únicos** | `app/(app)/agentes/page.tsx:177-180` |
| `/library/reparto` | `desarrollo_activar`, `desarrollo_habilidad`, `desarrollo_progresion` como nombre de fila | **30** | `components/library/reparto-panel.tsx` |
| `/library/reparto` | filas llamadas **«Bloque 63», «Bloque 64»…** — la clave primaria como nombre | **82 filas** | ídem |
| `/metodologias` | `polarized_80_20` bajo el nombre bonito; **«ESTRATEGIA DE TAPER: `volume_down_intensity_hold`»**; «Plantilla `base` / `build` / `peak` / `race` · banda genérica (`all`)» | 7 slugs + 4 fases en inglés | `app/(app)/metodologias/methodology-rules-client.tsx:232`, `:846` |
| `/usage` | **«El modelo de cada tarea se decide en `lib/ai/model-config.ts`»** — una ruta de fichero fuente | 1 | `app/(app)/usage/page.tsx:435` |
| `/library/admin/regenerate` | «La IA propondrá una estructura **`{ steps: [...] }` v1**» | 1 | pantalla de admin |
| `/library/admin/migrate-families` | «quedan vinculados con **`level_locked = true`**» — nombre de columna | 1 | pantalla de admin |
| `/library/blocks/*`, `/library/celda/*` | «De dónde sale esta rejilla · **9 aviso(s)**» — el `(s)` del plural sin resolver | 2 pantallas | — |
| `/metodologias` | **«GUIDANCE para la IA»** | 1 | `methodology-rules-client.tsx:577` |
| `/knowledge`, `/agentes` | «Base de Conocimiento **RAG**», «ALCANCE DEL CONOCIMIENTO **RAG**», «**scoped** por metodología activa» | 4 | — |
| `/dashboard` | «Crea la primera periodización para asignar mesociclos, microciclos y **workouts**» | 1 | `components/dashboard/onboarding-banner.tsx:66-67` |
| `/chat` | «Búscame **workouts** de natación Z4»; «Resúmeme la semana actual de **[atleta]**» (placeholder literal) | 2 | — |

Nota sobre `set_period_objective`: se arregló hoy que saliera **en el hilo del
chat**; sigue saliendo en `/agentes`, que es otra superficie.

**PROPUESTA** — `/agentes` es la más cara y la más fácil: el coach no necesita
los 37 nombres de función; necesita saber qué sabe hacer cada agente. Una lista
de verbos en su idioma sustituye la tabla entera.

---

### 9. El copiloto ofrece planificar la semana de un plan que él mismo dice terminado

**HOY** — `components/periodization/planning-copilot-panel.tsx:221-245` vs
`components/periodization/planning-chat-empty-state.tsx:150`.

En el panel derecho del plan `10k (run) · tier C`, terminado el 12 abr 2026, se
lee de arriba abajo, **sin separación**:

> `[Planifícame esta semana] [Analiza el microciclo] [¿Qué falta esta fase?]`
> `[Ajustar volumen] [Cambiar tipo de semana]`
> …
> **Este plan ya terminó.** Terminó el 12 abr 2026. Pídeme resúmenes,
> comparativas o lecciones…

El estado vacío **sí** tiene el guard; los cinco chips **no**: `quickActions` es
un `useMemo` que depende solo de `athleteName`. Y el propio fichero documenta la
intención que incumple, en su línea 51:

> *«…el copiloto nunca finja que un plan terminado tiene "semana activa"»*

De propina, el chip «Cambiar tipo de semana» promete *«Dime cómo afecta a horas
y **TSS**»* — y **DOCTRINA** (memoria `project_dureza_motor`, medido 27-ago) dice
que TSS está vacío en 502/502 casos; la moneda de esta app es ECO, que es lo que
la Foto pinta.

---

### 10. El estado vacío de «Comparar atletas» te manda a pulsar lo que no está

**HOY** — `app/(app)/periodization/comparar/page.tsx:106`. Captura:
`.qa-shots/cierre/comparar-vacio.png`.

Con 0 periodizaciones, la pantalla dice **las dos cosas a la vez**:

> No hay periodizaciones todavía.
>
> ┌──────────────────────────────────────────────────────────────┐
> │  Selecciona 2 o más periodizaciones arriba y pulsa «Comparar».│
> └──────────────────────────────────────────────────────────────┘

No hay nada «arriba» que seleccionar, y **no hay ningún botón «Comparar»** en la
pantalla (comprobado: 0 coincidencias de rol `button` con ese nombre).

El botón **sí** existe cuando hay datos: al marcar 2 filas con
`?testAthletes=1` aparece **«Comparar (2)»**. O sea: el estado vacío está
pintando la pista del estado lleno.

Encadenado con esto, en `/periodization` vacía el botón **«Comparar atletas»**
llega deshabilitado y su única explicación vive en un `title=` nativo
(`components/periodization/new-periodization-launcher.tsx:196-197`) — invisible
en táctil y para teclado.

---

## §3 · Lo que MIENTE (resumen transversal)

La categoría más cara, extraída de lo de arriba más lo que no llegó al top 10:

1. **«% real» en Cumplimiento** — es el plan, no lo ejecutado (§2.2). *El peor.*
2. **«1 Umbral» + «Z4 0% real» en la misma tarjeta** — y la Foto pinta `Z4 1C`
   esa semana (§2.2).
3. **«Conecta al atleta con Strava» / «introduce su CTL a mano en su ficha»** —
   ninguna de las dos cosas existe (§2.1).
4. **«30 sesiones… no pueden subir de peldaño»** — 28 de ellas son correctas por
   diseño según la pestaña de al lado (§2.3).
5. **«Otros 50 son el entreno completo» vs «Otros 20»** — misma pantalla (§2.4).
6. **«Total planificado» que no cuadra entre pestañas** — **HOY**, mismo plan,
   misma semana: la Foto dice `HORAS PLANEADAS 4:26` para la semana 8 y
   Cumplimiento dice `Total planificado: 3h 17min`. Semana 10: Foto `2:06`
   (y el Resumen coincide: «Horas planificadas **2,1 h**»), Cumplimiento
   `2h 27min`. Dos pestañas, dos verdades; el Resumen y la Foto sí coinciden.
   (`components/periodization/methodology-compliance-panel.tsx:247`.)
7. **Migajas «Celda», «Natación», «Z1», «Bloques»** — parecen navegación y son
   404 (§2.5).
8. **«Mi perfil»** — dice perfil del coach, entrega pantalla de atleta (§2.6).
9. **«Crear periodización» del dashboard** — **HOY**,
   `components/dashboard/onboarding-banner.tsx:72-73`: el botón dice *crear* y
   navega a `/periodization`, la **lista**, donde hay que volver a pulsar
   «Nueva periodización». Un clic de más en el primer paso de la jornada.
10. **«Este bloque es el entreno completo»** — **HOY**, `/library/blocks/503`
    con el interruptor en ON y el texto *«No lleva calentamiento ni vuelta a la
    calma: al atleta le llega lo que ves, tal cual»*, y **justo debajo** el panel
    **«Pedírselo al agente»** para pedirle un calentamiento, con una pestaña
    deshabilitada cuya etiqueta entera es *«Este bloque no tiene calentamiento
    asociado: no hay pieza que leer ni que modificar»*. Captura:
    `.qa-shots/cierre/bloque-503.png`.
11. **«AHORRO $2,88 · +35,0%» junto a «Cambiar a Claude Sonnet 4.7 habría
    costado más»** — **HOY**, `app/(app)/usage/page.tsx:385-398`. El código es
    coherente (es un ahorro **contrafactual**), pero la tarjeta comparte fila con
    «TOTAL DEL PERIODO $5.35», que es dinero real. Leer «AHORRO» al lado de
    «habría costado más» cuesta un segundo de más. *Menor: se etiqueta como
    ambigüedad, no como mentira.*

---

## §4 · Callejones sin salida

1. **El aviso de CTL** (§2.1) — pide dos acciones, ninguna existe.
2. **`/perfil`** (§2.6) — 0 controles, y la única instrucción es imposible.
3. **`/periodization/comparar` vacía** (§2.10) — pide pulsar lo que no está.
4. **«Comprobar ahora» deshabilitado en la ficha del atleta** — **HOY**, censo
   de `/athletes/[id]`. La pantalla afirma: *«Todavía no hemos mirado qué tiene
   enlazado en intervals.icu. Sin comprobarlo, publicar es publicar a ciegas»*
   y el botón que lo miraría llega **deshabilitado**. El motivo real (no hay
   cuenta enlazada) está tres párrafos más abajo, mezclado con otro asunto.
5. **`/periodization` vacía: «Plantillas»** — **HOY**: *«Aún no tienes
   plantillas. Abre un plan y usa **Guardar como plantilla** en su cabecera»*,
   mostrado en una pantalla que acaba de decir «0 periodizaciones». La
   instrucción es correcta pero irrealizable desde donde se lee. *(El control
   «Guardar como plantilla» sí existe en la cabecera del plan — comprobado.)*
6. **«Por validar» con la lista vacía** — **HOY**: pinta a la vez la leyenda
   *«El catálogo no tenía nada para esa zona, así que se adaptó el de la zona de
   al lado. La carga es una estimación hasta que los revises»* **y**
   *«No hay entrenos generados pendientes de validar en este plan»*. La leyenda
   describe filas que no hay.

---

## §5 · Lo que grita

| Ruta | Qué | Veredicto |
|---|---|---|
| `/library` | Hydration mismatch: `data-slot="button"` vs `data-slot="dialog-trigger"` en `DictatePieceDialog` | **Ya en curso por otro agente** — no se re-reporta |
| `/sessions/new` | Hydration mismatch: `aria-describedby="DndDescribedBy-0"` vs `-1` | **No es nuestro** — contador interno de `@dnd-kit`. Confirmado leyendo el diff completo del error |
| Todo lo demás (30 pantallas) | — | **0 `pageerror`, 0 respuestas ≥400, 0 errores de consola** |

---

## §6 · Números en formato inglés — el arreglo de hoy no llegó a tres pantallas

**HOY**, contado sobre el texto visible (excluido el separador de miles es-ES,
que sí es correcto). El commit `d58beed` de hoy pasó 42 números a coma; estos
quedaron fuera:

| Pantalla | Decimales con **punto** | Ejemplos |
|---|---|---|
| Plan → pestaña **Cumplimiento** | **156** | `27.19% obj / 19.1% real`, `-8.1%`, `60.65%` |
| **`/usage`** | **~65** (71 menos las versiones de modelo) | `$5.35`, `$0.9154`, `50.3%`, `+34.7%` |
| Plan → pestaña **Foto** | **19** | `TIRADA LARGA 1.3 1.5 1.8`, `ACWR 1.22 · 0.60 · 2.30` |
| `/dashboard` | 0 | — |

El caso más visible está en `/usage`, donde **la misma fila mezcla los dos
sistemas**: `480.275` tokens (miles a la española) junto a `$2.69` (decimal a la
inglesa). Y en la tabla de tareas hay importes a **cuatro decimales**
(`$0.9154`, `$0.5830`, `$0.0176`).

**Residuo del arreglo de `REC`/`RECU`**: sobrevive **«CICLO RECU»** como
etiqueta de KPI en la cabecera de la pestaña Foto (visto en pantalla). Los
badges de tipo de semana sí están arreglados; esta etiqueta no.

---

## §7 · Lo que NO es un hallazgo (retractado tras comprobarlo)

Se deja escrito para que nadie lo vuelva a levantar:

- **«Prefiero el formulario» no pierde lo escrito.** Se rellenó
  `Nombre = "PRUEBA TRASPASO 12345"` y `Preferencias = "PREFERENCIA TRASPASO
  67890"` en `/periodization/nueva`, se pulsó el botón, y **los dos valores
  llegaron intactos** al diálogo de `/periodization?form=1`. La promesa
  «(me llevo lo rellenado)» se cumple. *(Nota menor: los placeholders difieren
  entre las dos puertas — «P. ej. Ironman Vitoria 2027» en una, «P. ej.
  Pretemporada 2026» en la otra, para el mismo campo.)*
- **«Editar metodología» sí hace algo.** No abre diálogo, pero el DOM crece
  42.284 caracteres: despliega el editor en línea. No es un botón muerto.
- **`/library/admin/migrate-families` y `/library/admin/regenerate` no están
  vacías.** Una primera lectura a 2,5 s las vio en blanco; con 12 s pintan
  contenido real (21 y 32 controles). El fallo era del arnés, no de la app.
- **`/dev/design` está bien cerrada.** `app/(app)/dev/layout.tsx:32` hace
  `notFound()` salvo con `NODE_ENV === "development"`. Solo se ve porque estoy
  en `next dev`. Un coach no la alcanza ni en un preview de PR.
- **`/library/reparto` sí tiene entrada por UI** —
  `components/library/warmup-shelves-panel.tsx:476`. No es una ruta huérfana.
- **Publicar en intervals.icu existe** —
  `components/periodization/microcycle-grid.tsx:208` monta `PublishWeekButton`
  por semana en la pestaña Calendario. No aparece en la cabecera del plan, pero
  el camino existe.
- **«Notas antiguas (solo lectura)» no es un residuo vacío** —
  `components/athletes/athlete-form.tsx:301` solo lo pinta si hay notas.
- **El deep-link `?tab=foto` del plan funciona** (`aria-selected=true`). El
  comentario de `tests/e2e/devtest-interact.spec.ts:41-47` que dice lo contrario
  está **caducado**.

---

## §8 · Lo ya cerrado hoy: verificado en pantalla

No son hallazgos nuevos; es la comprobación de que siguen arreglados.

| Arreglo de hoy | Estado |
|---|---|
| La portada de periodización caída | ✅ `/periodization` carga, 0 gritos |
| «Rellenar foto» inalcanzable en estado vacío | ✅ presente en la pestaña Foto |
| `/objetivos` sin salida hacia adelante | ✅ «Continuar a la Foto» + «Ir a la Foto del plan» |
| `preferences_text` que nadie leía | ✅ ahora «Notas antiguas (solo lectura)», condicional |
| «Sin calentamiento» que mentía | ✅ el reparto distingue *«Has marcado este bloque como el entreno completo»* de un hueco real |
| Tres puertas al mismo endpoint (quedan dos) | ✅ exactamente dos en `/periodization` |
| `Semana 3 · build` | ✅ 0 apariciones en 32 pantallas |
| `12 seg.` | ✅ 0 apariciones |
| `Entrenamiento #1842` | ✅ 0 apariciones |
| badges `override` | ✅ 0 apariciones |
| `set_period_objective` en el hilo del chat | ✅ fuera del chat — ⚠️ **sigue en `/agentes`** (§2.8) |
| `REC` / `RECU` | ⚠️ **parcial**: sobrevive «CICLO RECU» en la Foto (§6) |
| Campos del diálogo «Editar» que no escribían | **no comprobado** — no se abrió el diálogo |
| Los dos «Aceptar» que borraban datos | **no comprobado** |
| «Descartar» que borraba sin confirmar | **no comprobado** |

---

## §9 · Cómo reproducir

```bash
# el dev server ya estaba levantado en localhost:3000 — no arrancar otro
npx playwright test tests/e2e/devtest-crawl.spec.ts --project=chromium
```

Los tres arneses de esta auditoría (`tmp-cierre-censo`, `tmp-cierre-verifica`,
`tmp-cierre-verifica2`, `tmp-cierre-verifica3`) **se borraron al terminar**, como
manda la norma de limpieza. Lo que queda es el material:

- `.qa-shots/cierre-censo.json` — censo crudo: 32 pantallas × cada control
  (etiqueta real, rol, nombre accesible, `href`, `disabled`, visibilidad) + todo
  el texto visible + los gritos por ruta.
- `.qa-shots/cierre/*.png` — 22 capturas de los hallazgos.
- `.qa-shots/devtest-report.json` — salida del crawl de salud.

**Dos trampas del arnés que costaron tiempo y conviene dejar escritas:**

1. **Leer `<main>` a los 2,5 s da falsos «pantalla vacía».** Las dos pantallas
   de `/library/admin/*` parecían en blanco y no lo estaban. Con menos de ~8 s
   no se puede afirmar que algo no pinta.
2. **`main input[type=checkbox]` casa primero con el input oculto del switch**
   («Mostrar atletas de prueba»), que está fuera del viewport y hace fallar el
   clic. Hay que apuntar a la etiqueta de la fila
   (`main label` filtrado por su texto), no al primer checkbox del DOM.
