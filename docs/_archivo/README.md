# Archivo

Documentos RETIRADOS de la documentación viva. **No los uses como referencia.**
Se conservan porque cuentan de dónde viene el sistema, no cómo funciona hoy.

La referencia viva del núcleo de periodización es
[`../NUCLEO-PERIODIZACION.md`](../NUCLEO-PERIODIZACION.md): el vocabulario, los
32 invariantes y la cascada de decisiones.

## Archivados el 2026-08-21 — auditoría del núcleo de periodización

Los cinco tienen **un único commit en toda su vida**, el del alta el 21 de junio
de 2026. No son documentación que envejeció: son el volcado de una investigación
de un día que nunca se mantuvo, mientras el motor se reescribía entero.

| Documento | Se sostenía |
|---|---|
| `MINIMAL_PERIODIZATION_SCHEMA.md` | ~20 % |
| `README-coaching-engine-schema.md` | ~10 % |
| `coaching-engine-parameter-schema.yaml` | ~10 % |
| `periodization-codification-guide.md` | ~5 % |
| `periodization-comparison-table.md` | ~15 % (la bibliografía sí vale) |

### Las cinco contradicciones que los inutilizan

1. **Zonas Z1–Z5 contra Z1–Z8.** Razonan en cinco zonas; el sistema tiene ocho
   desde el 2026-05-28 (`20260528000000_athlete_thresholds_and_zones.sql`).
2. **`loading_pattern` con dos semánticas incompatibles.** Lo declaran como
   `enum(polarized|threshold|pyramidal|block|linear)` en `training_methodologies`.
   Esa columna NO existe ahí: `loading_pattern` vive en `mesocycles` /
   `template_blocks` y vale `4+1|3+1|2+1|1+1|custom`. Un agente que lea el
   documento recibe `"3+1"` y lo interpreta como «piramidal».
3. **Friel con tres cifras incompatibles entre ellos.** El motor usa
   `{base .60, build .25, peak .08, race .07}` (`propose-structure.ts`).
4. **Cinco vocabularios de fase.** Las 4 legacy y las 6 canónicas conviven hoy en
   la misma columna con `fromMetaPhase()` de traductor, cosa que ninguno menciona.
5. **Matveyev: mandan rechazarlo** y ofrecer Pyramidal. `linear_matveyev` está
   activo con ratios y directivas de fase completos.

`PLANIFICACION-referencia-entrenador.md` se archiva aparte por un motivo peor: se
ingestaba en el RAG como doctrina y el copiloto citaba sus cifras falsas. Sus 24
fragmentos se borraron de la base de conocimiento el 2026-08-20.

## Specs archivadas el 2026-08-21

### `specs/D4.3/` — el orquestador macro/meso/micro

La primera generación del motor de planificación (10-jun-2026). **No se archivó
antes a propósito**: durante la auditoría se descubrió que su `AiPhaseWizard`
seguía montado y vivo en la pantalla del plan, así que esta carpeta era la única
documentación de código que se ejecutaba. Archivar por fecha, sin comprobar
alcanzabilidad, habría dejado ciego un motor en producción.

El wizard se retiró en `ce08a82` (UI, endpoint y action) y sus RPC perdieron el
permiso de ejecución en `20260820203000`. Verificado el 2026-08-21: de
`AiPhaseWizard`, `ai-proposal-actions` y `/api/ai/orchestrate` no queda ni una
referencia viva en código — solo comentarios que cuentan la historia.

Por qué se retiró: aceptar un macro **borraba todos los mesociclos** y arrastraba
por CASCADE la Foto, los objetivos de bloque y la intención por disciplina. Y
resembraba los %zona sin filtrar por `distance_band`, así que un Ironman recibía
Z5=3 % y Z6=2 % cuando la doctrina dice cero en ambas.

Lo que lo sustituye: `nueva/page.tsx` → `createPeriodization` → `/objetivos` →
`fillFotoGridCore` → `assignCatalogWorkouts`. Sin LLM salvo el refinado opcional.

### `specs/cierre-evals-seed/`

Cerrada y sin referencias. Lo que pedía (deprecar `lib/ai/system-prompt.ts`) ya
ocurrió: ese fichero ya no existe.

## `investigacion-junio-2026/` — archivado el 2026-08-21

Los ocho informes que vivían SUELTOS EN LA RAÍZ del repo, más cuatro de
`reports/`. Unas 4.700 líneas de investigación bibliográfica de junio de 2026.

Comparten las tres señales de los otros archivados:

- **Un único commit** cada uno, casi todos del 21 de junio — la misma tanda que
  los cinco documentos de `docs/`.
- **Cero referencias** desde el código, la documentación o el README.
- **El mismo error de fondo**: `grep -c Z8` devuelve **0** en los tres
  principales, mientras `Z5` aparece 9, 11 y 26 veces. Razonan en un sistema de
  cinco zonas; el real tiene ocho desde el 2026-05-28.

Lo que los sustituye: [`../NUCLEO-PERIODIZACION.md`](../NUCLEO-PERIODIZACION.md)
para el modelo, y `docs/metodologias/` para la doctrina por escuela — que sí se
mantiene y sí se siembra en el RAG.

Se conservan porque la investigación bibliográfica de detrás puede valer; lo que
no vale son sus conclusiones sobre cómo funciona el sistema.

## `reports/` — sacado del control de versiones

Contenía 16 informes `eval-d4.3-*`: la salida de las ejecuciones de la batería del
wizard D4.3, el motor retirado en `ce08a82`. Son ARTEFACTOS de ejecución, no
documentación: se regeneran corriendo la batería. Ahora está en `.gitignore`.

## Archivados el 2026-08-21 — auditoría del dominio de biblioteca

Dos documentos cuyo **hecho fundacional** ya no es cierto. No es que envejecieran
en los bordes: lo que sostiene el resto del texto es falso, así que leerlos por
encima desinforma más de lo que informa.

| Documento | Por qué se retira |
|---|---|
| `biblioteca-bloques-no-excel-revision.md` | Es un formulario de decisión ya consumido, y la decisión se tomó **al revés** de lo que recomienda: `20260620140000_delete_non_excel_blocks.sql` borró los bloques 307-358 en vez de conservarlos. Su tabla de 58 filas describe filas de la base que ya no existen |
| `convencion-nomenclatura-entrenos.md` | Su §1 afirma que el bloque no tiene columna de nombre. La tiene (`workout_blocks.name`), y `lib/library/display-name.ts` la prefiere. Además inventaría bloques borrados y su plan del §7 nunca se ejecutó |

El censo vivo del dominio, generado desde el código y re-ejecutable, está en
[`../biblioteca/INVENTARIO.md`](../biblioteca/INVENTARIO.md). El porqué de las
decisiones, en [`../biblioteca/README.md`](../biblioteca/README.md).

## `CHANGELOG.md` — archivado el 2026-08-21

Un único commit en toda su vida (`e714965`) y congelado en el 2026-05-27: nunca
registró nada de lo que vino después. El historial real está en `git log`, donde
los mensajes de commit explican el porqué de cada cambio.
