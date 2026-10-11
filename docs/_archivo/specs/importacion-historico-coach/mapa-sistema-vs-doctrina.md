# Mapa del sistema contra la doctrina real del entrenador

> Resultado de barrer **todo el sistema** contra los 14 principios de
> [`metodologia-destilada.md`](../../../specs/importacion-historico-coach/metodologia-destilada.md), en tres frentes:
> motor de periodización y foto · generación de contenido · prompts del copiloto.
> Es un **diagnóstico**, no un plan de implementación.

---

## El diagnóstico de fondo

Nuestro sistema modela bien las **coordenadas**: qué zona, cuánto volumen, cuántas
sesiones por semana, con qué ondulación. Eso funciona y está validado.

Lo que no modela es la **arquitectura**: la sesión como secuencia de actos con
intención, la progresión como transformación de estructura, y las dimensiones que el
entrenador usa para afinar sin tocar la zona.

> Sabemos decir *"45 minutos en Z4 de natación"*.
> No sabemos decir *"prepara, activa, y luego 3×200 a ritmo de 200 respirando cada 5,
> con palas"*.
>
> Lo segundo es lo que hace un entrenador.

---

## Estado por principio

| # | Principio | Estado | Dónde vive el problema |
|---|---|---|---|
| P1 | Zona fija, progresa la dosis | ✅ CUMPLE | — |
| P2 | Tres actos (**activación**) | ⚠️ **P0 — no garantizado** | `swim-generator.ts` lo pide al LLM; `structure.ts` no lo modela; `expert-checks.ts` no lo verifica |
| P3 | Calentamiento con contenido | ⚠️ Parcial | El prompt lo pide, nada lo valida |
| P4 | Progresa transformando | ❌ No modelado | Capa de familias |
| P5 | **Dos mecánicas de peldaño** | ❌ **No existe la densidad** | Solo volumen en todo el motor |
| P6 | Descanso = f(intervalo) | ✅ CUMPLE | `restSecondsForRep` bien calibrado |
| P7 | La escalera termina bajando | ⚠️ Parcial | La rampa existe en `mesocycle-progression.ts`; la foto no la impone |
| P8 | Descarga conserva calidad | ✅ CUMPLE | Arreglado en `af65479` |
| P9 | Material y **respiración** como carga | ⚠️ Material sí, **respiración no existe** | Sin campo en `structure.ts` |
| P10 | Referencias de competición | ❌ No existe | Sin `RT200`, `race pace`, `@85%` |
| P11 | Contrasta dentro del set | ⚠️ El parser lo soporta, el generador no lo pide | — |
| P12 | Fuerza (progresión inversa) | ❌ No modelada | — |
| P13 | Aeróbico por coordenada | ✅ CUMPLE | — |
| P14 | Intención en prosa | ✅ Soportado (`note`) | — |

---

## Los cuatro grupos (así hay que atacarlo, no principio a principio)

### Grupo 1 — El modelo de sesión no tiene arquitectura
**P2 · P5 · P4 · P11.** `WorkoutStructure` es una **lista lineal de pasos** sin semántica
de actos ni de arquitectura. Por eso la activación es opcional, la progresión por densidad
no cabe, y el contraste interno no se pide. **No son cuatro gaps: es una pieza que falta.**

### Grupo 2 — Faltan dimensiones de prescripción
**P9 (respiración) · P10 (referencias de competición).** Son campos que no existen en el
modelo. Es justo cómo el entrenador afina la carga **sin tocar la zona** — que es lo que
P1 exige. Sin ellos, la única palanca que nos queda es subir de zona: exactamente lo que
él no hace.

### Grupo 3 — Pedimos al LLM lo que no verificamos
**P2 · P3.** Patrón repetido: el prompt pide activación y calentamiento con contenido,
pero `expert-checks.ts` valida piso/techo de calentamiento, volumen por zona y vuelta a la
calma… y **no valida la activación**. Confiamos en la buena voluntad del modelo para lo
más importante. Donde hay check determinista, se cumple; donde solo hay prompt, es una
apuesta.

### Grupo 4 — Deuda de honestidad en la doctrina escrita
Tres heurísticas de ingeniería afirmadas al LLM como si fueran doctrina
(`N1 ≈ 30-40% de N10`, escalado por pares, prohibición de colapso a continuo), y el tope
de 2000 m citado como doctrina apuntando al documento equivocado. Ninguna es falsa;
todas están escritas con más autoridad de la que tienen.

---

## Prioridad recomendada

| # | Qué | Por qué ahí |
|---|---|---|
| 1 | **Garantizar la activación** (P2) | Máximo impacto en la calidad de cada sesión, y ya está medio construida (el rol `preset` existe). Falta hacerla obligatoria y verificarla |
| 2 | **Verificar lo que pedimos** (Grupo 3) | Checks deterministas para activación y contenido del calentamiento. Barato, y convierte apuestas en garantías |
| 3 | **Respiración y referencias de competición** (P9, P10) | Son las palancas finas del entrenador. Campos nuevos, esfuerzo medio, valor alto |
| 4 | **La mecánica de densidad** (P5) | La segunda forma de dar un peldaño. Más esfuerzo; alto valor en neuromuscular |
| 5 | **Garantizar que la escalera baja** (P7) | Acotado |
| 6 | **Contraste dentro del set** (P11) | Instrucción + verificación. Barato |
| 7 | **Deuda de honestidad** (Grupo 4) | Higiene: separar ingeniería de doctrina |

---

## Lo que NO hay que tocar

`P1`, `P6`, `P8`, `P13` están **bien implementados y validados contra datos reales**. El
descanso derivado (`ZONE_REST_MULTIPLIER`) está bien calibrado. La descarga se arregló hoy.
El aeróbico por coordenada era correcto desde el principio. **Protegerlos con tests al
tocar lo demás.**
