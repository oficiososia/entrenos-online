# Copiloto de biblioteca — Progresión de entrenos

> ## ⚠️ AVISO 2026-08-21 — la «Capa 1 ✅ HECHO» está escrita y sin enchufar
>
> `lib/library/build-progression.ts` existe con sus dos funciones y sus tests, tal y como
> dice. Pero **nadie la llama**: fuera de su propio test, `buildWorkoutProgression` no
> aparece en ningún sitio del repo. Sale en el censo del dominio, en «construido y sin
> enchufar»: [`../../biblioteca/INVENTARIO.md`](../../biblioteca/INVENTARIO.md).
>
> O se cablea, o se borra el módulo. Mientras tanto, «HECHO» aquí quiere decir
> «escrito», no «funcionando».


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

- **Capa 1 — Trayectoria determinista** ✅ HECHO.
  `lib/library/build-progression.ts` (`buildWorkoutProgression`,
  `buildWorkoutProgressionForZone`). Reutiliza `resolveWithRule` (escala la
  dimensión por semana + descarga) y `defaultScalingRule` (regla por zona/tier).
  Puro, determinista, 8 tests. Dada una estructura base → N semanas resueltas.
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

- Reutiliza `lib/library/block-resolver.ts` (`resolveWithRule`/`ProgressionRules`)
  y `lib/library/default-scaling-rule.ts` (`defaultScalingRule`) — mismas
  primitivas que la propagación de familias y el motor de periodización. No hay
  matemática nueva de progresión: se orquesta la que ya existe.
- El generador de contenido es `lib/ai/swim-generator.ts` (`generateSwimSession`).
- Doctrina de descarga 3+1/4+1 alineada con `mesocycle-progression.ts`.
