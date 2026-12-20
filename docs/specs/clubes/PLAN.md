# Clubes con varios entrenadores — plan (20-dic-2026)

> **Estado (20-dic): fase 1 escrita, probada en PGlite y subida a producción.**
>
> - Migración: `supabase/migrations/20261220100000_clubes.sql`
> - Inversa: `supabase/migrations/REVERTIR_NO_APLICADA_clubes.sql`
> - Tests: `tests/seguridad/clubes.test.ts` (23, todos pasan)
>

## Cambios respecto al plan al implementarlo

- **`club_id` admite null**: un atleta sin entrenador tiene `coach_id` = él mismo y no es de
  ningún club. Para todos los demás, el disparador lo deriva **siempre** del club de su
  entrenador. El cliente no puede elegirlo, y cambiarlo a mano a otro club da 42501.
- **Entrenador nuevo**: recibe su club propio al dar de alta su primer atleta o grupo. No hace
  falta tocar el alta de perfiles.
- **Las funciones de la cadena no heredaban solas**: `fn_periodization_/mesocycle_/microcycle_/
  assignment_managed_by_coach` y `fn_grupo_del_entrenador` comparaban `coach_id` por su cuenta.
  Se ensanchan las 8. Además, **18 políticas** comparaban `a.coach_id = auth.uid()` a mano: pasan a
  `fn_mis_atletas_gestionados_ids()`.
- **Chats fuera del responsable**: 9 políticas (entrenador↔atleta, chat de carrera, chat del grupo y
  adjuntos) pasan a funciones nuevas con la semántica de siempre (`fn_atleta_propio`,
  `fn_mis_atletas_propios_ids`, `fn_mis_grupos_propios_ids`).
- **Escrituras en `clubs`/`club_miembros`**: solo `service_role` en la fase 1. Los miembros leen
  su club y la lista de miembros.
- **Slug del club**: `club-` + el uuid completo del entrenador. Con 12 caracteres chocaban (lo
  encontró el test).
- **Sin cambios**: altas, formulario público, encargos, carreras, corpus, importaciones de TP,
  biblioteca de hidratos y patrones de semana siguen siendo del entrenador. Las RPC que actúan
  como entrenador (`fn_trusted_coach_id`) tampoco se han tocado: el responsable no puede usarlas
  sobre los atletas de otro. Queda para la fase 2 si hace falta.

## Rendimiento medido (PGlite, 200 entrenadores, 10 000 atletas; orientativo)

| Consulta | Antes | Después (club propio) | Responsable de 20 entrenadores (1000 atletas) |
|---|---|---|---|
| `athlete_thresholds` | 6 ms | 5 ms | 57 ms |
| `plan_warnings` | **3 078 ms** | **8 ms** | 82 ms |
| `athletes` | 34 ms | 8 ms | 12 ms |

Pasar las políticas en línea a la función central **acelera** lo que había: `plan_warnings` iba
fila a fila a través del RLS de `athletes`. Con clubes grandes (miles de atletas por
responsable), el `= any(array)` crece en lineal: si llega a pesar, se mide en una rama.

## Lo que no se ha podido probar aquí

- **La cadena completa en Supabase local**: Docker estaba apagado y las migraciones no crean
  `profiles` ni `athletes` (vienen de antes del repo), así que no se reproduce desde cero.
- **Que las políticas sustituidas sean idénticas a las de producción**: se copiaron de las
  migraciones. Antes de aplicar, comparar con `pg_policies` de producción. Es solo lectura, pero
  hoy el MCP de Supabase no tiene permiso.

## Qué queremos

Que un club (el primero, **Tritones Rioja**) tenga **varios entrenadores** y sus
atletas, y que la base pueda albergar **más clubes** sin rehacer nada. Cada club
lleva además su marca en la app del atleta (`entrenos-atleta/marcas/`, un
despliegue por marca con `NEXT_PUBLIC_MARCA`).

## Decisiones ya tomadas (19-dic)

| Tema | Decisión |
|---|---|
| Visibilidad dentro del club | Cada entrenador ve **sus** atletas; el **responsable** del club ve **todos** los del club. |
| Entrenadores que ya existen | La migración crea **un club propio por entrenador** (marca Nexo). Todo el mundo está en un club: un solo camino en las reglas de acceso. |
| Biblioteca compartida | **Global**, como hoy. Separarla por club se decide más adelante. |
| Alcance de esta tanda | **Migración + tests, sin aplicar** en producción hasta revisarlo. |

## Lo que hay hoy (medido el 19/20-dic)

- **1 entrenador : N atletas**, fijo por `athletes.coach_id` (NOT NULL → `profiles`).
  Sin coentrenadores ni asistentes. El rol `admin` existe en `profiles.role` pero nada lo usa para ver datos.
- **Nada parecido a un club**: ninguna tabla club, organización, equipo o workspace.
- **Grupos**: `athlete_groups` (`coach_id`) y `athlete_group_members` (un atleta, un grupo).
- **23 tablas** tienen columna `coach_id`; **~706 líneas** de migraciones la nombran.
- **~80 reglas de acceso (RLS)** dependen del entrenador, y **78 de ellas pasan por funciones
  centrales**, no por `coach_id` a pelo:
  - `fn_athlete_managed_by_coach(athlete_id)` → `athletes.coach_id = auth.uid()`
  - `fn_mis_atletas_gestionados_ids()` → ids de `athletes` con `coach_id = auth.uid()`
  - `fn_mis_grupos_gestionados_ids()` → ids de `athlete_groups` con `coach_id = auth.uid()`
  - y las cadenas que bajan a ellas (`fn_periodization_/mesocycle_/microcycle_managed_by_coach`, `fn_assignment_managed_by_coach`…).
- La política base `athletes_owner` (`for all`, `coach_id = auth.uid()`) es directa.
- Las altas (`alta_invitaciones`), el formulario público (`formularios_publicos.slug`) y los
  encargos llevan `coach_id` y **no cambian**: siguen siendo del entrenador.

**Consecuencia:** el club se engancha **ensanchando esas funciones centrales**, no reescribiendo
80 políticas. `coach_id` se queda como «entrenador principal» del atleta, así que **el código de
las dos apps no tiene que cambiar** en la fase 1.

## Modelo de datos

```
clubs
  id          uuid pk default gen_random_uuid()
  slug        text unique  -- mismas reglas que formularios_publicos.slug
  nombre      text not null
  marca       text not null default 'nexo'   -- id del kit en entrenos-atleta/marcas
  created_at  timestamptz default now()

club_miembros
  club_id     uuid → clubs(id) on delete cascade
  user_id     uuid → profiles(id) on delete cascade
  rol         text check (rol in ('responsable','entrenador'))
  created_at  timestamptz default now()
  primary key (club_id, user_id)
  unique (user_id)          -- un entrenador, un club (ver «Puntos abiertos»)

athletes.club_id        uuid null → clubs(id)       -- índice; derivado del entrenador
athlete_groups.club_id  uuid null → clubs(id)       -- índice; derivado del entrenador
```

- **Coherencia**: un disparador en `athletes` y `athlete_groups` rellena `club_id` con el club de su
  `coach_id` al insertar, y rechaza un `coach_id` que no sea miembro de ese club (también en
  `update`). Así ningún código actual tiene que pasar `club_id`.
- **Relleno (backfill)**: por cada perfil `coach`/`admin`/`prueba` → un club «<display_name>»
  (slug = el de su `formularios_publicos` si lo tiene; si no, generado), marca `nexo`, y él como
  `responsable`. Después, `club_id` de sus atletas y grupos, y `not null`.
- **Tritones Rioja** no se crea en la migración: se da de alta con un script de datos aparte
  (club + marca `tritones-rioja` + mover a sus entrenadores), cuando se sepa quiénes son.

## Reglas de acceso

1. Función nueva `private.fn_mis_clubes_responsable()` → `uuid[]` de los clubes donde
   `auth.uid()` es `responsable` (SECURITY DEFINER, `search_path` vacío, `(select auth.uid())`
   envuelto, como las demás).
2. Se ensanchan las tres centrales con «**o** el atleta/grupo es de un club que llevo»:
   - `fn_athlete_managed_by_coach`: `a.coach_id = uid OR a.club_id = any(fn_mis_clubes_responsable())`
   - `fn_mis_atletas_gestionados_ids` y `fn_mis_grupos_gestionados_ids`: lo mismo.
   Todas las cadenas que bajan a ellas heredan el cambio solas.
3. `athletes`: política nueva `athletes_responsable` para el responsable (ver punto abierto 1
   sobre si es solo lectura o también escritura). `athletes_owner` no cambia.
4. `clubs` / `club_miembros`: el miembro lee su club y la lista de miembros; solo el responsable
   (o `service_role`) escribe.
5. **Inventario de las ~2 políticas y funciones con `coach_id` directo** que no pasan por las
   centrales: se revisan una a una y se decide si el responsable entra o no (p. ej. chat del
   grupo, notas privadas del entrenador).
6. **La app del atleta no cambia**: sus reglas van por `user_id` (`fn_mis_atletas_ids`,
   `fn_mis_entrenadores_ids`).

## Fases

### Fase 1 — base de datos (esta tanda)
1. Migración `2026122xxxxxxx_clubes.sql` en `entrenos-online/supabase/migrations/` (tablas,
   disparadores, relleno, funciones, políticas), con `begin; … commit;` y comentarios.
2. Migración inversa `REVERTIR_NO_APLICADA_2026122xxxxxxx_clubes.sql`, para deshacer si hace falta.
3. Tests en PGlite (`tests/seguridad/clubes.test.ts`, mismo arnés que `bd-preparar-carrera-44-55`),
   con la cadena real de migraciones:
   - el entrenador A ve y escribe a sus atletas, y **no** ve los del entrenador B del mismo club;
   - el responsable ve a los de A y B; nadie ve los de **otro club**;
   - el atleta sigue viendo solo lo suyo;
   - el relleno deja **un club por entrenador**, con todos sus atletas y grupos dentro;
   - el disparador rechaza un atleta cuyo entrenador no es del club;
   - las políticas que ya existían siguen pasando (se reutilizan sus tests).
4. Rendimiento: `explain analyze` de las consultas del roster y del calendario con las
   funciones nuevas (la auditoría de diciembre midió 389 ms/fila con SECURITY DEFINER mal puestas).
5. Prueba fuera de producción: rama de Supabase (**tiene coste: se pide confirmación antes**)
   o Supabase local con Docker (está instalado).
6. **Aplicar en producción solo con tu OK**, con copia previa.

### Fase 2 — pantallas del club (app del entrenador)
- Crear club y cambiar su nombre y marca; invitar a un entrenador al club (reutilizando las altas).
- Vista del responsable: todos los atletas del club, con su entrenador; reasignar un atleta a
  otro entrenador del club.
- Dar de alta Tritones Rioja con sus entrenadores.

### Fase 3 — club ↔ marca de la app del atleta
- Que el despliegue de cada marca solo admita atletas de clubes con esa `marca` (o redirija),
  y que el formulario público y las guías salgan con la marca del club.

## Puntos abiertos (decidir antes o durante la fase 1)

1. **¿El responsable también escribe** (editar plan, mover sesiones) en los atletas de otros
   entrenadores, o solo lee? Ensanchar las funciones centrales le da escritura porque muchas
   políticas las usan para leer y escribir. Solo lectura exige separar funciones de lectura y de
   escritura (más trabajo). **Propuesta: escritura**, es el entrenador jefe.
2. **¿Un entrenador puede estar en dos clubes?** El plan dice que no (`unique (user_id)`), así
   «mi club» no es ambiguo en ninguna pantalla. Se puede abrir más adelante.
3. **Notas privadas y chat** del entrenador con su atleta: ¿las ve el responsable? Propuesta: no
   (se excluyen en el inventario del punto 5).
4. **RGPD**: que el responsable vea datos de salud de atletas que no lleva cambia quién trata
   esos datos. `docs/auditoria-2026-12/04-legal.md` ya pide reevaluar el DPD con varios
   entrenadores. El texto del encargo/consentimiento tendrá que nombrar al club. Revisar con
   `/web-team:web-review` o el revisor legal antes de aplicar en producción.
5. La migración debe convivir con `PROPUESTA_NO_APLICADA_denormalizar_coach_id_athlete_user_id.sql`.

## Riesgos

- **Un fallo en las funciones centrales abre o cierra datos de todos los atletas** → tests en
  PGlite antes de nada, rama de prueba, y migración inversa lista.
- **Rendimiento** de las políticas con el `or` nuevo → índices en `athletes.club_id`,
  `club_miembros(user_id)` y medición en fase 1.
- **Base compartida**: las dos apps leen las mismas tablas; la fase 1 no cambia ninguna columna
  que ya exista, solo añade.
