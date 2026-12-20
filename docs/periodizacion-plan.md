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
