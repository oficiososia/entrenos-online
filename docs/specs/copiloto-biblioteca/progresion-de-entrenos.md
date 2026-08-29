# Copiloto de biblioteca — Progresión de entrenos

> ## ⚠️ RESUELTO 2026-08-29 — se borró el módulo, y la Capa 1 la hace otra cosa
>
> El aviso del 2026-08-21 daba dos salidas: «o se cablea, o se borra el módulo».
> Se ha borrado `lib/library/build-progression.ts` (con su test), y **no por no tener
> llamantes** —eso solo no basta— sino porque al medirlo sobre el corpus real hacía mal
> el trabajo, y porque ese trabajo ya lo hace otro camino que SÍ está en producción.
>
> **Lo medido sobre las sesiones reales** (5 estructuras del corpus, ejecutando el módulo):
>
> - **Z1/Z2 devolvía tres semanas de carga IDÉNTICAS.** No es un fallo: el incremento es
>   0 por construcción (`progressesWeekly("aerobic") === false` en `default-scaling-rule.ts`,
>   doctrina P13). Un `8x200 Z2` daba `8x200 · 8x200 · 8x200` y solo cambiaba la descarga.
> - **En sesiones de varias series solo progresaba la PRIMERA.** En
>   `3x200Z4 · R100 · 4x200Z4` el `4x200` se quedaba congelado en las cuatro semanas.
> - **El cuanto de 25 m se comía el +10 % semanal** en repeticiones cortas: `6x50 Z4` daba
>   otra vez tres semanas iguales, porque 50 → 55 → 60 redondea a 50 las tres veces.
> - **Fabricaba notación que el entrenador no escribe**: producía repeticiones de 225 m,
>   que aparecen **0 veces** en las 1.858 repeticiones del corpus (él escribe múltiplos de
>   50 m el 91,9 % de las veces).
> - **Con repeticiones anidadas —el 26,6 % de las 3.416 sesiones— reescribía la serie de
>   fuera sin bajar a la de dentro.** Su `2x(3x50 c/2')` real salía como `1x(3x50)`: media
>   sesión borrada. En las zonas que escalan por medida, la serie principal mide 0 y el
>   resultado era la estructura intacta con `computed_value = 0` (20,8 % del corpus).
> - **Sus 8 tests no tocaban ese camino**: 7 pasaban `structure: null` (no-op garantizado)
>   y el único estructural usaba un `repeat` plano escrito a mano — la única forma que sí
>   le funcionaba.
>
> **Quién hace hoy la Capa 1.** La progresión real no se calcula escalando una estructura:
> se recorre la escalera de peldaños que el entrenador YA escribió, vía
> `loadCatalogIndex` → `collectFamilyRungs` → `selectRungBySemantics`
> (`lib/periodization/assign-catalog-workouts.ts`), y se hace visible con
> `lib/periodization/trayectoria-escalera.ts` (`construirTrayectoriaDelPlan`), enchufada a
> la pantalla del plan y a seis componentes. Es la diferencia de fondo: aquello inventaba
> números, esto elige entre las sesiones suyas.
>
> No se ha tocado la matemática que el módulo orquestaba: `resolveWithRule`
> (`block-resolver.ts`) y `defaultScalingRule` siguen vivas y con llamantes propios
> —`propagate-family.ts`, `variation-cache.ts`, la ficha del bloque—; lo que se retiró fue
> solo el envoltorio.


> Estado: abierto (2026-07). Primera de las capacidades del copiloto de
> biblioteca que faltaban (junto a "novedad" y generadores multideporte).
> Responde a la petición del coach: *"que el sistema pueda proponerle una
> progresión de entrenamientos"*.

## Qué es

Dada UNA sesión base (una coordenada `disciplina × zona × objetivo × nivel` con
su estructura), proponer su **trayectoria semana a semana** dentro de un
mesociclo: sobrecarga progresiva + descarga. No es un entreno suelto — es la
secuencia coherente que evoluciona (semana 1 → 2 → 3 más carga, semana 4
descarga), que es como progresa un coach de verdad.

## Dos ejes que NO hay que confundir

1. **Trayectoria de carga** (progresión): cuánta carga toca cada semana.
   DETERMINISTA — sobrecarga progresiva (~+10%/sem) + descarga (4ª, ×0.6).
2. **Variedad** (sesión distinta cada semana): que la semana 2 no sea un clon de
   la semana 1. Es trabajo del generador LLM (`avoid_signatures`).

Una buena progresión combina ambos: **misma trayectoria de carga, contenido
distinto cada semana**.

## Capas de implementación

- **Capa 1 — Trayectoria determinista** ✅ EN PRODUCCIÓN, por otro camino.
  NO por escalado aritmético de una estructura (ese intento,
  `lib/library/build-progression.ts`, se midió y se borró el 2026-08-29 — ver el aviso
  de arriba), sino recorriendo la escalera de peldaños REALES del entrenador:
  `loadCatalogIndex` → `collectFamilyRungs` → `selectRungBySemantics` en
  `lib/periodization/assign-catalog-workouts.ts`, y hecha visible en
  `lib/periodization/trayectoria-escalera.ts`. La lección: la trayectoria se ELIGE
  entre lo que él escribió, no se CALCULA multiplicando su estructura.
- **Capa 2 — Variedad por semana (LLM)** PENDIENTE. Para cada semana, en vez de
  escalar la MISMA estructura, alimentar el objetivo de carga de esa semana
  (`total_volume_m`/reps que devuelve la Capa 1) a `generateSwimSession` con
  `avoid_signatures` acumuladas → una sesión distinta pero con la carga correcta.
  Determinista en la trayectoria, generativa en el contenido.
- **Capa 3 — UI en el copiloto** PENDIENTE. Mostrar la progresión de N semanas
  como propuesta; el coach acepta la serie, o regenera semanas sueltas
  (misma mecánica *generar · me cuadra · genera otro* del resto del copiloto).
  Solo natación en v1 (mismo alcance que el generador OpenSwim).

## Relación con lo existente

- La aritmética de escalado sigue viva y con llamantes propios en
  `lib/library/block-resolver.ts` (`resolveWithRule`/`ProgressionRules`)
  y `lib/library/default-scaling-rule.ts` (`defaultScalingRule`) — mismas
  primitivas que la propagación de familias y el motor de periodización. No hay
  matemática nueva de progresión: se orquesta la que ya existe.
- El generador de contenido es `lib/ai/swim-generator.ts` (`generateSwimSession`).
- Doctrina de descarga 3+1/4+1 alineada con `mesocycle-progression.ts`.
