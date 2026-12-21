# Periodización rediseñada: plan por fases (20-dic-2026)

**Qué es:** el orden en que se construye la periodización nueva de Nexo, sacada de
`docs/auditoria-2026-12/DECISIONES-PERIODIZACION.md` (manda sobre todo) y del
mockup (artifact `b3e3e677…`: Temporada del equipo, Temporada, Grupo, Rellenar,
Nueva temporada, Se mueve la carrera A). Cada fase se entrega sola: cuando
acaba, la app funciona y lo de antes sigue en su sitio.

**Reglas de todas las fases**
- Vocabulario de pantalla: **Temporada, Bloque, Semana, Sesión, Semana tipo,
  Rellenar, Enviar al reloj, Exportar**. «Hueco» no sale en lo nuevo.
- No se borra nada hasta la limpieza (fila 19 y 22): lo viejo queda detrás de lo nuevo.
- La biblioteca (`lib/library/**`, `lib/workouts/parser.ts`,
  `import-trainingpeaks.ts`) no se toca: la rehace otra sesión.
- Ninguna migración se aplica a producción (Nexo `nlxoxzvtykvjuzbwkubs`): se
  escriben en `supabase/migrations/` con su archivo de revertir y sus tests con
  PGlite, y se para a preguntar.
- Un atleta sigue en un solo grupo. La migración de clubes (sin aplicar) toca
  `athlete_groups`: ninguna fase de aquí cambia esa tabla.

| Fase | Qué | ¿Base de datos? |
|---|---|---|
| 1 | Pantalla propia de Temporada (atleta y grupo) | No |
| 2 | Temporada del equipo como entrada | No |
| 3 | Grupo: «Ver como…» y «Por revisar» | No |
| 4 | Los cambios del grupo llegan solos, con aviso | Probable (pequeña) |
| 5 | «Rellenar la semana» con sus orígenes | No |
| 6 | Sesiones opcionales | **Sí** |
| 7 | Nueva temporada: vacía, grupo, otro atleta, plantilla | No (salvo que falten tablas de plantillas en producción) |
| 8 | Bloques anclados a la carrera A | **Sí** |
| 9 | Envío continuo al reloj (2 semanas) | Probable (ajuste del horizonte) |
| 10 | «Últimos cambios» por temporada | **Sí** |
| 11 | Limpieza (funciones que se borran, `/periodization/*`, código sin llamante) | Puede (quitar columnas/tablas muertas) |
| 12 | Una sola semana tipo (herencia entrenador → grupo → bloque) | **Sí** (migración de datos) |

---

## Fase 1 · Pantalla propia de Temporada

**Decisiones:** 1, 3, 4, 5, 21 (y la cabecera del mockup «Temporada»).

- Rutas nuevas, fuera de la ficha: **`/temporada/atleta/[id]`** y
  **`/temporada/grupo/[id]`** (`app/(app)/temporada/…`). La misma pantalla
  (`components/temporada/pantalla-de-temporada.tsx`); cambian solo los datos
  y el cuerpo de la semana.
- Cabecera: «← Temporada del equipo», nombre del dueño · Temporada AAAA, la
  ficha a un clic («Ficha»), «Exportar» (.zwo y CSV de siempre).
- **Mapa** (de serie): Carreras (A/B/C), Bloque, Natación, Bici, Carrera, Horas.
  **Capas** que se encienden: TSS, CTL / TSB y Zonas (la zona de foco de cada
  disciplina en el bloque: la Foto como capa). Los números salen del motor de
  siempre (`mapaDelBorrador`), no de un segundo cálculo. Tocar una semana la abre.
- **Una sola semana abierta** debajo (`?semana=<lunes>`; por defecto la de hoy):
  - Atleta: siete días con tarjetas de dos líneas y su estado de cumplimiento
    (**hecha ≥ 80 %, parcial 50–79 %, no hecha**; «Hoy», «Del grupo»), «＋» por
    día (el panel de añadir de siempre), «Duplicar semana» (con «Progresar»),
    «Rellenar la semana» (en esta fase, el origen que ya funciona: la semana
    tipo del bloque; los demás llegan en la fase 5).
  - Grupo: la semana del grupo de siempre, solo la abierta, con su «＋».
- Sin temporada: «Crear temporada» lleva al borrador de siempre hasta la fase 7.
- Editar bloques: «Editar bloques» abre el mapa de siempre (la pestaña vieja
  sigue viva hasta la limpieza).
- Puro y probado: `lib/temporada/` (filas del mapa, capas, cumplimiento, semana
  abierta).

## Fase 2 · Temporada del equipo como entrada

**Decisiones:** 2, 12 (botón; la acción va en esta fase si cabe sin BD).

- `Atletas › Temporada` (`/athletes?vista=temporada`) pasa a ser el calendario
  del año del mockup: una fila por **grupo** (con sus atletas debajo, sangrados)
  y una por **atleta individual**; meses en columnas; **barras de bloques** y
  **carreras A/B/C** de todos; subtítulo «N atletas», «Sigue al grupo · 2
  cambios», «Individual · sin temporada».
- Un clic en la fila abre su Temporada propia (fase 1).
- «Nueva temporada» lleva al borrador; «Añadir carrera a varios» abre el alta
  de carrera de siempre con varios atletas o el grupo (si el alta actual ya
  admite varios; si no, queda para la fase 7).
- Puro y probado: `lib/temporada/equipo.ts` (filas, posiciones en el año).

## Fase 3 · Grupo: «Ver como…» y «Por revisar»

**Decisiones:** 7, 8.

- En la Temporada del grupo, «Ver como…» (reutiliza `ver-como.tsx`) pinta la
  semana al nivel de un atleta.
- Lista «Por revisar» con todos los choques grupo/atleta. Cada sesión marcada
  «Choca con el grupo» con «Mantener el mío» / «Volver a lo del grupo»
  (las acciones de hoy). Nada se resuelve solo.

## Fase 4 · Los cambios del grupo llegan solos, con aviso

**Decisión:** 6.

- Cada escritura del grupo aplica a sus atletas de hoy en adelante (lo hecho no
  se toca; lo cambiado a mano se respeta: `group_slot_overrides`).
- Aviso en la Temporada del atleta («El grupo cambió 3 sesiones el 20-dic»).
- **BD probable:** marcar en `group_plan_applications` si la aplicación fue
  automática y si el aviso se vio. Migración pequeña, sin tocar `athlete_groups`.

## Fase 5 · «Rellenar la semana»

**Decisiones:** 13, 14, 16, 19 (IA y Foto dentro de Rellenar).

- Un solo panel con orígenes: **Semana tipo** (heredada entrenador → grupo →
  bloque, con «de dónde viene» a la vista), **Copiar otra semana** (+ «y
  progresar»), **Foto** (motor de zonas) e **IA** (propuesta → aceptar).
- Vista previa antes de escribir; un solo «Duplicar semana» para grupo y atleta.
- Sin BD: lee los cuatro sitios de hoy y resuelve la herencia; la unificación
  de tablas va en la limpieza.

## Fase 6 · Sesiones opcionales

**Decisión:** 15.

- Marca «Opcional» en la sesión (borde discontinuo): no cuenta como no hecha ni
  suma al volumen previsto.
- **BD:** `workout_assignments.opcional boolean not null default false` y lo
  mismo en `group_plan_slots` (para que viaje del grupo al atleta). Con revertir
  y tests PGlite.

## Fase 7 · Nueva temporada

**Decisiones:** 10, 19 (enciende plantillas y clonar).

- *¿Para qué carrera?* → *¿Empezar desde?* (vacía, su grupo, otro atleta,
  plantilla) → vista previa → Crear. Usa `plan_templates` y el clonado que ya
  existen (hoy en reserva).
- Sin BD si las tablas de plantillas ya están en producción (comprobar antes).

## Fase 8 · Bloques anclados a la carrera A

**Decisión:** 11.

- La temporada guarda su carrera A. Si su fecha cambia, se propone «Mover los
  bloques N semanas» con vista previa (las semanas con rastro humano se
  respetan: `fn_protected_microcycle_ids`). B y C no mueven bloques: ofrecen un
  mini afinamiento opcional.
- **BD:** `periodizations.carrera_ancla_id` (FK a la carrera) y la fecha con la
  que se ancló, para detectar el cambio.

## Fase 9 · Envío continuo al reloj

**Decisión:** 20.

- Lo que entra en las próximas 2 semanas se manda solo a intervals.icu; estado
  en la cabecera («En el reloj hasta el 3 ene»); botón para mandar ya una semana.
- Enciende el horizonte de materialización con su ajuste en pantalla.
- **BD probable:** el número de semanas del horizonte por temporada (hoy
  `horizonte_activo` es solo sí/no) y el programa que lo corre (Vercel Schedules).

## Fase 10 · «Últimos cambios» por temporada

**Decisión:** 18.

- Un historial por temporada que sustituye a los tres deshacer: cualquier
  escritura (a mano, Rellenar, grupo, duplicar) se puede deshacer y sobrevive a
  recargar. Se guarda la temporada entera.
- La biblioteca construye un «Últimos cambios» genérico en otra sesión: aquí se
  usa ese si ya está en `main`; si no, uno propio detrás de una interfaz pequeña
  para unificarlos después.
- **BD:** tabla de cambios por temporada (o ampliar `lotes_automaticos`).

## Fase 11 · Limpieza

**Decisiones:** 19, 22.

- Se borran: individualización, «Cuéntame la temporada», «por validar», las
  redirecciones `/periodization/*`, `materializacion-actions.ts`,
  `propose-structure.ts` y lo que quede sin llamante; la pestaña Temporada vieja
  de la ficha; los cuatro sitios de la semana tipo se funden en uno.
- Puede llevar migración para quitar columnas o tablas muertas.

**Hecho (20-dic, 93c6e562 + 0123b323):** todo lo de arriba salvo fundir las semanas
tipo, que cambia datos y pasa a la fase 12. Sin migración: nada estaba muerto del
todo. `coach_dial_overrides` se queda sin uso (los motores ya no la leen,
0123b323); su borrado irá en una migración aparte, sin aplicar, más adelante.

**E2E tras la limpieza.** `tests/e2e/devtest-interact.spec.ts` abría el plan demo
de fuerza por `/periodization/<id>`, que se borró. Ahora necesita también su
atleta:

```powershell
$env:E2E_PLAN_FUERZA = "<plan demo de fuerza>"      # por defecto b57717bc-…
$env:E2E_ATLETA_FUERZA = "<su atleta>"              # obligatorio: sin él falla con aviso
npx playwright test --project=setup                 # la sesión del entrenador de PRUEBA
npx playwright test tests/e2e/devtest-interact.spec.ts
```

Con el dev server en `localhost:3000` (o `E2E_BASE_URL`) y la cuenta de prueba
(`tests/README.md`); nunca la cuenta real ni sus atletas.

## Fase 12 · Una sola semana tipo

**Decisión:** 14. Se hace cuando el usuario haya probado lo de las fases 1–11
contra la base.

**Hoy hay cuatro sitios y tres formas:**
1. **Del entrenador:** `coach_week_pattern` (su patrón por defecto; sin editor;
   siembra plantillas y es la propuesta del grupo).
2. **Del grupo:** su semana tipo, en `periodization_day_preferences` del plan del
   grupo.
3. **De la temporada (atleta):** los «pines», en la misma
   `periodization_day_preferences`.
4. **Del bloque:** la mini semana, `mesocycles.semana_tipo_propia` +
   `mesocycle_week_sessions`.

**Modelo:** una semana tipo es una lista de sesiones por día (la forma de la mini
semana del bloque: `mesocycle_week_sessions`) y se hereda **entrenador → grupo →
bloque**. Cada nivel o tiene la suya o hereda la de arriba; la del bloque es la
mini semana. La temporada del atleta que sigue a un grupo hereda la del grupo; la
del atleta suelto, la del entrenador.

**Migración de datos que haría falta** (no escrita; con revertir y PGlite):
- Tabla única `semanas_tipo` (o generalizar `mesocycle_week_sessions`) con un
  dueño de UNO de tres tipos: `coach_id`, `periodization_id` (grupo o temporada)
  o `mesocycle_id`; mismas columnas que la mini semana (día, orden, disciplina,
  zona, familia/peldaño o entreno, duración).
- Relleno:
  - `coach_week_pattern` → filas con `coach_id`;
  - las preferencias de día del plan del grupo y los pines de la temporada →
    filas con `periodization_id` (traducir su forma día → disciplina/zona a
    sesiones);
  - `mesocycle_week_sessions` y `semana_tipo_propia` se quedan como el nivel bloque.
- Lectores: `leerMiniSemanasDelPlan`, `origenDeLaSemanaTipo`
  (`lib/temporada/rellenar.ts`), `PonerLaSemana`, plantillas y la propuesta del
  grupo pasan a leer la cadena de herencia en un solo sitio.
- Después, en otra migración: retirar `coach_week_pattern` y la parte de
  semana tipo de `periodization_day_preferences`.

**Decidido (21-dic, el usuario aprobó la opción recomendada):**
- **Los pines de la temporada de un atleta son un nivel propio**, con el mismo
  tipo de dueño que la del grupo (`periodization_id`). Cadena:
  entrenador → grupo → temporada del atleta → bloque; atleta suelto:
  entrenador → temporada → bloque. Cada nivel tiene la suya o hereda la de
  arriba. Por qué: hoy ya son filas distintas por plan (la del grupo y la del
  atleta viven en la misma tabla con su `periodization_id`), y fundirlos en el
  bloque obligaría a copiarlos en cada bloque.
- **La disponibilidad no es semana tipo** y se queda donde está
  (`athletes.available_days`, `athlete_groups.available_days`): la migración no
  la mueve ni la borra. Nota: `periodization_day_preferences` solo guarda larga
  y calidad por día (todo es semana tipo); la disponibilidad nunca vivió ahí.

**Hecho (21-dic, SIN APLICAR):**
- Migración `supabase/migrations/20261223100000_semanas_tipo.sql`, su revertir
  `REVERTIR_NO_APLICADA_semanas_tipo.sql` y su test con PGlite
  `lib/temporada/migracion-semanas-tipo.test.ts`. Tabla `semanas_tipo` con
  dueño `coach_id` | `periodization_id` | `mesocycle_id` (CHECK
  `num_nonnulls = 1`), las columnas de `mesocycle_week_sessions`, RLS por
  dueño (la de cada tabla de origen) + la restrictiva «solo un entrenador
  escribe». Relleno idempotente: `coach_week_pattern` → `coach_id`; los pines
  de cada plan (grupo o atleta) → `periodization_id`, traducidos como
  `sesionesDesdeLosPines` (el test lo compara); la temporada de un atleta cuyos
  pines son copia EXACTA de los de su grupo no se copia y pasa a heredar (mismo
  resultado hoy; los cambios del grupo le llegarán solos, decisión 6).
- **El bloque no se copia:** `mesocycle_week_sessions` + `semana_tipo_propia`
  siguen siendo el nivel bloque mientras su editor escriba allí (copiarlo
  daría dos verdades del mismo bloque). `mesocycle_id` es su destino en la
  migración de retirada.
- **La herencia, en un solo sitio:** `lib/temporada/semana-tipo-herencia.ts`
  (puro) y `lib/temporada/semana-tipo-herencia-queries.ts` (el único que sabe
  en qué tablas viven temporada, grupo y entrenador; hoy lee las de siempre).
  Ya pasan por ahí `origenDeLaSemanaTipo` (las dos páginas de Temporada: ahora
  dice también «La de su grupo» y «La tuya por defecto») y la tarjeta de la
  semana tipo del grupo (`leerSemanaTipoDelGrupo`).

**Hecho (21-dic, código listo para aplicarla; la migración sigue SIN aplicar):**
- **Un solo sitio para la tabla nueva:** `lib/temporada/semanas-tipo-tabla.ts`
  (lee y escribe `semanas_tipo`; sin la tabla, 42P01/PGRST205, devuelve
  `sin_tabla` y nunca lanza). Test: `semanas-tipo-tabla.test.ts` (mocks) y la
  parte «escritura doble» de `migracion-semanas-tipo.test.ts` (PGlite, con RLS).
- **Lectura:** `semana-tipo-herencia-queries.ts` lee primero `semanas_tipo`
  (`periodization_id` del plan y de su grupo; `coach_id` del entrenador por la
  RLS). Sin la tabla, cae a las viejas como antes. Un fallo de la tabla (que sí
  existe) es «no leído», nunca vuelta a las viejas ni vacío.
- **Escritura DOBLE (decidido):** los editores siguen escribiendo en
  `periodization_day_preferences` (la leen los motores sin cambiar, punto 3) y
  justo después `reflejarSinRomper` rehace las filas de ESE plan en
  `semanas_tipo` con la regla del relleno (bloque 4b): pines traducidos con
  `sesionesDesdeLosPines`, y la temporada de un atleta que es copia exacta de
  la de su grupo, sin filas (hereda). Por qué doble y no solo la nueva: si solo
  se escribiera la nueva, los motores leerían pines viejos y generarían otra
  cosa. Por qué rehacer desde los pines y no traducir el gesto: así la tabla es
  siempre lo que daría el relleno ese día (el test lo comprueba plan a plan) y
  aplicar la migración con este código desplegado no deja una foto vieja. Un
  fallo del reflejo se registra en consola y no tumba la acción del
  entrenador. Llamantes: la rejilla de pines (`day-preferences-actions.ts`), la
  tarjeta del grupo (`cambiarDiaDeLaSemanaTipo`, también si el gesto falla tras
  sembrar la propuesta), la siembra al crear el plan (`createPeriodization`,
  si sembró algo), clonar (`clone-periodization-actions.ts`) y plantilla → plan
  (`template-actions.ts`, también si el INSERT falló tras el borrado).
- **No se escribe** la del entrenador (`coach_week_pattern` no tiene editor:
  sus filas son las del relleno) ni el bloque (sigue en `mesocycle_week_sessions`).
- **Límites conocidos:** borrar + insertar no es atómico (PostgREST): si el
  INSERT falla, el plan queda sin filas (= hereda) hasta su siguiente escritura,
  y se registra. La regla «copia del grupo» se evalúa al escribir ESE plan:
  editar la del grupo no reevalúa a sus atletas (los que heredan ven el cambio,
  decisión 6; en la tabla vieja, que leen los motores, conservan su copia: las
  dos difieren hasta que cambien los motores). Igual con «quitar todos los
  pines» de un atleta en grupo: en la nueva hereda la del grupo; en la vieja,
  el motor reparte por heurística.

**Para aplicarla:** desplegar este código y aplicar la migración (sin prisa
entre los dos: hasta aplicarla todo va por las viejas; desde que se aplica, el
relleno trae lo de ese momento y la escritura doble lo mantiene).

**Qué falta tras aplicarla:**
1. ~~Leer `semanas_tipo` en `semana-tipo-herencia-queries.ts`~~ (hecho).
2. Escritores: ~~escribir también en `semanas_tipo`~~ (hecho, escritura
   doble). Falta que la rejilla y la tarjeta del grupo editen SESIONES (hoy
   editan pines y se traducen) y quitar la siembra al crear el plan cuando los
   motores lean la herencia (con herencia viva ya no hace falta copiar). La
   tarjeta del grupo (`leerSemanaTipoDelGrupo`) aún pinta los pines de la tabla
   vieja (iguales a la nueva por la escritura doble).
3. Los lectores del MOTOR, que no se han cambiado a propósito (cambiarlos hoy
   movería lo que genera): `assign-catalog-workouts.ts`, `foto-fill-core.ts`,
   el «＋» (`sugeridor-de-huecos`), el MCP (`lib/mcp/plan.ts`) y
   `leerMiniSemanasDelPlan` (`pinesDeLaTemporada`). Con herencia viva, una
   temporada sin filas tomará la del grupo o la del entrenador (hoy, sin pines,
   el motor reparte por heurística): es el único cambio de comportamiento y es
   el del modelo. Cuando lean la nueva, quitar la escritura doble
   (`reflejarSinRomper`) y escribir solo en `semanas_tipo`.
4. Un gesto «Usar la del grupo» / «Usar la del entrenador» (borrar las filas
   propias del nivel), como ya tiene el bloque.
5. Otra migración: mover `mesocycle_week_sessions` a `semanas_tipo`
   (`mesocycle_id`) y retirar `coach_week_pattern` y
   `periodization_day_preferences`. `template_week_pattern` (plantillas) queda
   fuera de esta fase.

Visto de paso (no cambiado): «Rellenar › Semana tipo» se ofrece cuando la
semana tipo viene de la temporada (o ahora del grupo o del entrenador), pero
«Poner la semana» solo sabe poner la mini semana propia del bloque
(`MSG_SIN_MINI_SEMANA`). Pasaba igual antes con la de la temporada.
