# La continuidad entre temporadas — coser los resúmenes

> 20-oct-2026. Encargo del entrenador: «si te fijas en los RESÚMENES, hay que
> luego UNIRLOS para que se entienda la CONTINUIDAD de todo el sistema». Estado:
> **la capa determinista está construida** (`lib/corpus/continuidad.ts`, con
> tests, y servida por `leerTemporadasPasadas`); **falta pintarla** en
> «Temporadas pasadas» y quedan **tres decisiones suyas** (§4).

## 1 · El problema

Hoy el resumen de temporada es UNA llamada al modelo por temporada
(`lib/ai/resumen-temporada-historica.ts`): ve 12 meses y nada más. Pero el
corte es arbitrario (`CORTE_DE_TEMPORADA`, ahora el 1-nov; antes el 1-jul), y
su método no se para en el corte:

- un bloque o una escalera que cruza el 1-nov sale como dos medias cosas, una
  en cada resumen, y ninguno sabe que es la misma;
- su progresión es por CONSOLIDACIÓN y la consolidación anuncia el cierre
  (corpus §10): si el cierre cae al otro lado, el resumen de antes ve
  «acumular-acumular-consolidar» sin cierre, y el de después empieza en un
  bloque que no sabe de dónde viene;
- el calendario del club de natación (nov→may) cruza cualquier corte de
  verano, y con el del 1-nov empieza justo en él.

## 2 · Lo construido: la FRONTERA, sin modelo

`coserTemporadas(temporadas, filas)` devuelve, por cada par de temporadas
consecutivas del atleta, una frontera con:

| Qué | De dónde sale |
|---|---|
| Horas y sesiones planificadas por semana, 6 antes y 6 después del corte; la semana que el corte parte, una vez y entera | `corpus_sesiones` del perfil entero (no de una temporada) |
| Media de horas/semana a cada lado | Lo de arriba |
| El bloque que CIERRA la de antes y el que ABRE la de después | Los dos resúmenes |
| «El corte parte un bloque»: el de antes llega a su última semana sin cierre visto y el de después empieza en su primera con la MISMA fase | Los dos resúmenes |
| Progresiones: **sigue** (misma disciplina y zona a ±21 días del corte a los dos lados), **se corta**, **empieza** — con sus peldaños en su notación | Los dos resúmenes |
| Competiciones a ±21 días del corte, con su lado | Los dos resúmenes |
| El calendario del club si llega al final de una o arranca al principio de la otra | Los dos resúmenes |
| Días entre medias (0 = seguidas; >0 hueco; <0 solape de cortes distintos) | Las fechas |

Reglas que respeta: **nada que no esté citado** (todo sale de un resumen con su
procedencia o de las filas); una temporada sin resumen aporta solo su carga;
la frontera es un **parámetro** (la del corte que tenga cada temporada guardada,
y `SEMANAS_A_CADA_LADO = 6`).

## 3 · Lo que NO cose (y por qué)

- **El nivel del atleta**: `perfil_entonces` es la foto de HOY de la ficha en
  todas las temporadas (importador §F4); no hay «nivel de entonces». Coserlo
  pide guardar el nivel por temporada (decisión 2).
- **Lo que cambia en el método** (su notación cambia entre años: 7 de 12
  marcadores de 24/25 desaparecen en 25/26; el esquema de fuerza declara la
  fase): eso es LEER las dos temporadas a la vez, trabajo de modelo (decisión 1).

## 4 · Lo que decide el entrenador

1. **¿El resumen de una temporada lee el final de la anterior?** Hoy no. Opción
   A (recomendada): al generar la temporada N se le pasa el RESUMEN ya guardado
   de N-1 (no sus filas) y las 6 semanas de filas antes del corte, y se le pide
   un campo nuevo `viene_de` con citas. Coste: +~2-3 mil tokens (≈ +0,01 $ por
   temporada). Consecuencia: regenerar N-1 deja N «pendiente» (en cascada).
   Opción B: un resumen aparte por frontera («cómo pasó de 24/25 a 25/26»), una
   llamada por par (≈ 0,05 $). Opción C: solo lo determinista de §2.
2. **¿Guardamos el nivel y las horas de cada temporada?** Para coser «subió de
   N4 a N5 en bici» hace falta una foto por temporada de verdad (hoy se copia la
   de hoy). Se podría pedir en el veredicto («en esta temporada era N…») o
   deducirlo de lo planificado (volumen semanal medio, que ya da §2).
3. **¿Cómo se ve?** Propuesta, en su estilo de tabla y sin textos: entre cada
   dos filas de «Temporadas pasadas», una fila de frontera — `31-oct · 6,5 h →
   5,0 h · cierra: base Z2 (sin cierre) · abre: base · bloque partido · nado Z6
   sigue: 3x(8x200) → 2x[3x400+6x200]`. ¿Le vale, o prefiere la vista
   encadenada de todas las temporadas en una sola línea de tiempo?

## 5 · Dónde va (cuando se pinte)

- Datos: ya salen en `leerTemporadasPasadas(...).fronteras` (`lib/corpus/
  temporadas-pasadas.ts`), de las mismas lecturas: ni una consulta más.
- Pantalla: `components/athletes/temporadas-pasadas/tabla-temporadas-pasadas.tsx`
  (una fila de frontera entre temporadas) — no tocado en esta entrega porque esa
  carpeta la estaba tocando a la vez el alta de atletas.
- Copiloto: cuando lea `paraAtleta` (`lib/corpus/leer.ts`), las fronteras van
  con las temporadas propias (nunca en los precedentes anónimos: una frontera
  lleva fechas más finas que el mes).
