# Cómo progresa él contra cómo progresa la app (medido el 22-oct-2026)

La pregunta del entrenador (22-oct): «analiza la progresión de entrenamientos:
si tiene sentido lo que has visto en los históricos de los cuatro que hemos
subido con lo que hacemos nosotros». Y su matiz del mismo día: «rodaje hay de
muchos tipos, los rodajes pueden no progresar».

Este documento responde con números sacados **solo de lo PLANIFICADO**
(`corpus_sesiones`: título, descripción, duración y distancia planificadas).
No se usa nada de lo ejecutado, porque una «bajada» en lo ejecutado puede ser
solo que el atleta dejó de subir archivos. La estructura se lee del
**esqueleto del texto** (números → `#`, zonas y palabras se conservan) y no de
sus etiquetas, porque su notación cambia de un año a otro.

Marcas que se usan en todo el documento:
- **[V]** verificado con los datos de hoy.
- **[H]** hipótesis: hay señal, pero no basta para darlo por bueno.
- **[R]** refutado: contradice algo que dábamos por bueno.

Los perfiles se nombran por el prefijo de `corpus_perfiles.id`; quién es cada
uno está en `corpus_identidad`:
- **f4ce** — sus sesiones van de nov-24 a oct-26.
- **6907** — de nov-24 a oct-26.
- **7be1** — de nov-24 a oct-26.
- **2784** — de jul-24 a jul-26. Es el propio Miguel; su natación es la de club (`GRUPO`) y no lleva texto.

Hay un hallazgo previo a todo lo demás. **f4ce, 6907 y 7be1 reciben en gran
parte el MISMO plan de grupo**: mismo texto, mismo día. Por eso todas las
cuentas de mecanismos se dan **deduplicadas** (cada par de textos cuenta una
vez). Las semanas de carga coinciden casi al calco.

---

## 1. Lo que hace él (el histórico)

### 1.1 Corpus y método

- **4.519 sesiones** planificadas en total. De ellas, 2.960 son de natación, bici o carrera **con texto**.
- **Familia = cadena.** Cada sesión se enlaza con la sesión de la misma disciplina y el mismo atleta de 4 a 16 días antes que más se le parezca (Jaccard de tokens y bigramas del esqueleto).
- **El umbral sale de un percentil, no de un valor fijo.** La distribución nula son pares del mismo atleta y disciplina separados ≥90 días:

  | | P95 | P99 |
  |---|---|---|
  | Natación | 0,21 | 0,28 |
  | Bici | 0,14 | 0,39 |
  | Carrera | 0,15 | — |

  Se usa 0,30, que está por encima del P95 en las tres.
- **Resultado del enlazado [V]:**
  - El 85 % de las sesiones de natación, el 79 % de las de bici y el 81 % de las de carrera pertenecen a una familia que se repite.
  - En el 62-77 % de los casos se repite **a 7 días justos**.
  - Longitud de las cadenas: P50 = 3 apariciones, P90 = 5-7, máximo 28.
- **Las cantidades se miden con un lector propio de su notación** (`lib.ts` en el scratchpad):
  - `Nx(…)`, `Nx pieza`, descansos `/10"`, `R'=3'`, tiempos `'` `"` y metros.
  - En natación, el desglose interno se trata como sub-partes y no se cuenta dos veces: en `8x150/10" 50Z1-50Z2-50Z1` la pieza es 150 y no los 50.
  - Q = volumen de trabajo en la zona principal (la más alta de la sesión que sea ≥ Z2).
  - N = número de piezas; L = pieza más larga.
- Las mediciones están en el scratchpad de la sesión:
  - `analiza.ts` y su `salida.txt`.
  - `rodajes.ts`.
  - `extra.ts` y `rampa.ts`.

Así se clasifica cada transición dentro de una familia (umbral ±5 %):

| Mecanismo | Definición |
|---|---|
| repite | texto literalmente igual |
| vol_reps | Q↑ con más piezas del mismo largo (`9x3'`→`10x3'`) |
| vol_continuidad | Q↑ alargando la pieza (`3x16'`→`3x18'`→`3x20'`) |
| diagonal | Q↑ con más piezas y más cortas (su `2x14'`→`3x10'`) |
| vol_compuesta | Q↑ moviendo los dos |
| consolidación | Q igual, menos piezas y más largas (`7x600`→`6x700`→`5x800`) |
| densidad | Q, N y L iguales y menos descanso |
| rotación | Q igual y otra forma |
| intensidad | cambia la zona principal |
| baja | Q↓ |

### 1.2 Qué mando gira, semana a semana [V]

Transiciones deduplicadas: 836. Entre las que **mueven** algo, es decir, quitando
`repite`, `baja` y las no medibles (n = 488):

| | más reps | más largo | diagonal | compuesta | consolidación | densidad | rotación | intensidad |
|---|---|---|---|---|---|---|---|---|
| Natación (186) | **36 %** | 9 % | 3 % | 14 % | 5 % | 0 % | 19 % | 15 % |
| Bici (120) | 26 % | **30 %** | 6 % | 6 % | 5 % | 0 % | 19 % | 8 % |
| Carrera (182) | 26 % | **35 %** | 6 % | 9 % | 7 % | 0 % | 10 % | 8 % |
| Todas (488) | 30 % | 24 % | 5 % | 10 % | **6 %** | **0 %** | 16 % | 10 % |

Además:
- **Repite literal:** 19 % de todas las transiciones (natación 26 %, bici 16 %, carrera 11 %). Sin deduplicar sube al 32 %, porque el plan de grupo se repite en tres atletas. Las rachas de repetición son cortas: P50 = 1-2 semanas, máximo 13.
- **Baja:** 21 %. La mediana de la bajada es −30 % del volumen en zona.

Lo que se lee de la tabla:
1. **Progresa por VOLUMEN EN ZONA, y la palanca depende de la disciplina [V].**
   - En natación, sobre todo con más repeticiones: `8x150`→`10x150`→`12x150`, del 30-sep al 14-oct-25.
   - En bici y carrera, sobre todo alargando la pieza: `3x 8'Z1 4'Z2 8'Z1`→`6'Z2`→`8'Z2` (2, 9 y 16-oct-25); `3x16'Z2`→`3x18'`→`3x20'` (nov-24).
2. **La densidad por descanso no aparece nunca como mando aislado [V].**
   - Con el mismo esqueleto exacto, el número de descanso cambia en 10 de 226 pares de natación, 7 de 158 de bici y 4 de 264 de carrera.
   - **Él no aprieta la salida de una semana a otra.** Cuando el descanso se mueve, se mueve con otra cosa.
   - Esto contrasta con el catálogo de escaleras (13 % descanso, medido en agosto). El descanso es eje de la **escalera de la biblioteca**, no de su semana a semana.
3. **La consolidación existe pero es rara [V]: 6 % de los movimientos (27 deduplicados).**
   - Mediana: mismo volumen, −25 % de piezas y +50/100 % de largo.
   - Ejemplos: `7x600/30" Z1`→`6x700`→`5x800` (22-ene a 12-feb-25); `4x6' Z4 /2'`→`3x8' Z4 /2'` (15→21-ago-24); `3x(2x20"+2x10" al 100%)`→`3x(30"+20"+10")` (14→21-ene-25).
4. **La rotación a volumen clavado es un tipo propio (16 %).**
   - Se ve sobre todo en bici Z8: `3x(2x20"+2x10")`→`3x(3x20")`→`3x(30"+3x10")` (ago-24).
   - Confirma la doctrina de escalera: «Z7-Z8 arquitectura del descanso con volumen clavado».
5. **La intensidad casi no se toca dentro de una familia (~10 %, medición ruidosa) [H].**
   - Cuando se mueve, en natación sube más que baja (19/8) y en carrera al revés (5/9).
   - Cambiar de zona es más «cambiar de sesión» que progresar.

### 1.3 Cuánto sube por paso [V]

Esta es la medida que reencuadra el +10 %. Por paso de familia (≈ una semana),
cuando sube:

| | Q en zona P25 / P50 / P75 | Sesión ENTERA P25 / P50 / P75 |
|---|---|---|
| Natación (126) | 13 / **25** / 50 % | 4 / **9** / 15 % |
| Bici (84) | 17 / **25** / 50 % | 3 / **6** / 12 % |
| Carrera (134) | 17 / **25** / 50 % | 6 / **11** / 18 % |

- **El bloque principal sube +25 % por paso**: 8→10 repeticiones, 4'→6'. **La sesión entera sube +6-11 %.**
- El «+10 % por sesión» de la literatura (Frandsen 2025) **coincide con él si se mide sobre la sesión entera**, y no sobre el bloque.
- El salto por paso **crece con la zona**:

  | | Z0-2 | Z3-4 | Z5+ |
  |---|---|---|---|
  | Natación | +17 % | +25 % | +42 % |
  | Bici | +13 % | +25 % | +50 % |
  | Carrera | +20 % | +25 % | +25 % |

  Hay que leerlo así: las piezas cortas son granos gruesos (de 4 a 5 sprints ya es +25 %).

### 1.4 Semana a semana y la descarga [V]

Horas planificadas por semana (suma de `duracion_planificada_h`).

- **Los ciclos 3+1 limpios se ven en invierno.** Ejemplo, 25-26 en f4ce, 6907 y 7be1 (plan de grupo):
  - **Pretemporada** de 6 semanas en ascenso, `13→14→15→17→17→18`, y descarga el 10-nov.
  - **Después, 3+1 seguidos**: `17·18·18 | 13`, `16·17·15 | 11`, `16·16·16 | 11` (17-nov a 2-feb). En marzo y abril se mezclan dobles descargas y competición.
  - **Desde junio no hay descargas**: temporada de carreras, con `20-21 h` planas.
- **11 ciclos limpios** (3 semanas de carga dentro del 85 % de su máximo y ≥10 h):
  - **La semana 3 está solo +7 % por encima de la semana 1** (rango −8 % a +13 %).
  - **La descarga queda al 76 %** de la media de las tres (rango 43-79 %).
  - Con el detector amplio (38 descargas) sale al 70 %.
- **Entre descargas** (semanas de un perfil): f4ce P50 = 4 (es decir, 3+1); 6907 = 6; 2784 = 7; 7be1 = 12,5. Las colas largas son temporada de competición y huecos.
- **Cómo es una semana de descarga** (38 descargas, contra la media de las 3 previas): horas 70 %, número de sesiones 80 %, duración media por sesión 84 %, **número de sesiones de Z≥4 88 %** y horas de Z≥4 68 %.
  - Es decir: **mantiene la calidad**, quita alguna sesión y acorta las que deja.
  - Es su P8: «el recorte cae en el aeróbico».

### 1.4b Su rampa, medida otra vez (26-oct-2026) [V]

Pedido: «sube la rampa ahora sí, y que pueda ser configurable». El 26-oct el mapa
de Adarraga pedía +3,6 % del 19 al 26 y él escribió +13 % (14h27 → 16h24).

**Método** (`corpus_sesiones`, 6 perfiles, nov-2024 → oct-2026):
- Solo lo planificado por él: fuera las sesiones tituladas «GRUPO» (las registra el atleta).
- Horas totales por semana (lunes). Descarga = semana por debajo del 85 % de la
  media de las 3 anteriores y por debajo de la siguiente. Racha de cargas = las
  semanas entre dos descargas, seguidas.
- Rachas «limpias»: 2-4 cargas, todas ≥ 10 h y ninguna por debajo del 80 % de la más alta.
- **Deduplicado de los planes de grupo:** una sola transición por semana y cifra
  (a ±1 punto). Sin esto el mismo plan cuenta 4-5 veces.
- Las fases no están en el corpus: «por época» es el calendario.

| Medida | n | P25 | P50 | P75 |
|---|---|---|---|---|
| Paso de una carga a la siguiente, 3+1 | 36 | +0,2 % | **+3,9 %** | +8,8 % |
| · de la 1ª a la 2ª | 19 | +1,8 % | +3,9 % | +7,6 % |
| · de la 2ª a la 3ª | 17 | −1,4 % | +3,9 % | +8,9 % |
| De la 1ª a la 3ª carga de un 3+1 | 18 | +3,4 % | **+7,7 %** | +12,9 % |
| Ídem, solo resistencia (nado + bici + carrera) | 16 | +2,2 % | +6,0 % | +9,3 % |
| De un ciclo al siguiente (media de sus cargas) | 11 | −8,1 % | **−2,6 %** | +6,2 % |

- Por época (paso de un 3+1, P50): otoño +4,3 % (n = 5), invierno +1,9 % (12), primavera-verano +4,3 % (19).
- El P90 de un paso es +15,5 %: **su +13 % del 26-oct cae entre su P75 y su P90.**
- Los ciclos no crecen solos: lo que sube de un ciclo a otro son las horas del bloque, que pone él.

**Lo que se hace con esto:**
- La suya = **+4 % por semana de carga** (la mediana, 3,85-3,9 %). Es casi la que
  había (+7 % de la 1ª a la 3ª = 3,5 % por paso): «subir la rampa» con SUS datos
  es apenas medio punto.
- Suave = 2 % y rápida = 6,5 %: su P25 y su P75 de la 1ª a la 3ª, en sus dos pasos.
- El techo es 15 % (su P90).
- Para que el mapa pida su +13 % hay que ponerlo a mano en el plan.

### 1.5 La frontera de bloque y si la consolidación la anuncia

- **Fronteras por esquema de fuerza estable** (el anterior duró ≥3 semanas): 4-7 por perfil. Caen en fechas comunes: 24-mar-25, 2-jun-25, 29-sep-25, 15-dic-25, 13-abr-26 [V].
  - En otoño la fuerza cambia **cada semana** (sube la carga semana a semana), así que el cambio de esquema solo marca frontera si el anterior era estable.
  - Matiza la memoria «cambia 6 veces, las 6 en frontera».
- **¿La consolidación anuncia el cierre?** Se compara con la base de todas las transiciones:

  | Prueba | Consolidaciones | Base de todas |
  |---|---|---|
  | Frontera de fuerza a ≤2 semanas | **7 %** (2/27) | 9 % |
  | Descarga a ≤2 semanas | **22 %** (6/27) | 25 % |
  | La familia se acaba ≤2 apariciones después | **82 %** (42/51, sin deduplicar) | 75 % (volumen 74 %) |

  **[R] No se sostiene con 4 perfiles y 2 temporadas.** La memoria decía «7 de 7, frontera en ≤2 semanas»; hoy la consolidación cae cerca de la frontera **igual que cualquier otro movimiento**.
- **Límite del método [H]:** una consolidación que rehace mucho el texto (`3x(6x200)`→`2x[3x400+6x200]`) baja el Jaccard, rompe la cadena y aparece como sesión **nueva**, no como consolidación.
  - En natación las consolidaciones caen junto a semanas de «renovación» (≥P90 de sesiones nuevas) el doble que la base: 29 % frente a 15 %, con n = 21.
  - Es la única señal que queda. No basta para dar la ley por buena, pero sí para no darla por muerta.

### 1.6 Rodajes: muchos tipos, y varios NO progresan [V]

1.595 rodajes de carrera y bici (zona ≤2, o solo con progresivos o técnica). **El 59 % no lleva texto**: la prescripción es la duración y el día. El tipo se asigna por función:

| Tipo | Carrera: n / duración P50 / día típico | Bici: n / P50 / día | Semana siguiente, mismo día: igual · sube · baja |
|---|---|---|---|
| Regenerativo tras día duro | 155 / 40' / L, V, J, S | 74 / 75' / V, L | **carrera 84 % igual · bici 97 % igual** |
| Regenerativo («muy suave») | 103 / 40' / **lunes** | — | **69 % igual** |
| Base | 193 / 45' / L, V | 515 / 105' / **martes**, J | 52-56 % igual · 25-35 % sube (+13-20 %) |
| Con progresivos o técnica (`30' z1 + 6x40" prog a z5`) | 246 / 47' / **viernes** | — | 27 % igual · 35 % sube · **38 % baja**: rota |
| Largo | 110 / 63' / **domingo** | 169 / 180' / **sábado** | **sube 62 % carrera / 42 % bici, a +7-8 % por paso** |
| Tras otra sesión (`12'→14'→16' tras la fuerza`) | 28 / 42' / L, J | — | **79 % sube** (+17 %) |

- **Los que no progresan:** el regenerativo y el regenerativo tras un día duro se repiten igual semana tras semana.
- **Los que progresan:** el largo, a pasos pequeños (+7-8 %), y el rodaje tras otra sesión.
- **El base** se mueve poco y a saltos.
- **El de progresivos** rota.

Es exactamente su frase «rodaje hay de muchos tipos, los rodajes pueden no progresar».

### 1.7 Umbrales entre temporadas (contexto, de `athlete_physiology_temporadas`)

| | FTP | Ritmo umbral de carrera | CSS |
|---|---|---|---|
| 6907 | 273→281 W (+3 %) | 216→215 s/km | 78 → 78 |
| 7be1 | 274→283 W (+3 %) | 199→191 s/km (4 % más rápido) | 90 → 90 |
| 7a2f (el athlete_id de f4ce) | 321→351 W (+9 %) | 196→188 s/km (4 % más rápido) | 69 → 69 |

La CSS no se ha recalculado. La intensidad la pone la cascada de umbrales, no la escalera, y eso cuadra con que la zona casi no cambie dentro de una familia.

---

## 2. Lo que hace la app hoy (inventario; llamantes comprobados con `git grep`)

| Pieza | Dónde | Qué hace | ¿Se llama en producción? |
|---|---|---|---|
| Escalera del motor | `lib/periodization/assign-catalog-workouts.ts:1434` `assignCatalogWorkouts`, con el cursor `ladderCursor` (l.2256) y `selectRungBySemantics` / `selectRungByHardness` (`select-rung-by-hardness.ts:394`) | Una vez por semana y familia sube por **dureza**: paso = recorrido de dureza ÷ semanas de carga. Techo por fase en `HARDNESS_LADDER_DOCTRINE` (base 0,6 · build 0,85 · peak 1,0). En descarga baja 1 paso. El cursor **no se reinicia entre mesociclos**. Z1 y Z2 quedan exentas. | **Sí**: `completarSemana` (`foto-actions.ts:719`) ← botón «Completar/Rellenar» del mapa de temporada |
| Progresión por orden | `lib/periodization/progresion-por-orden.ts:194` `peldanoDeLaSemana`, `proyectar-semana.ts:152`, `PASOS_POR_ORDEN` | +1 peldaño del entrenador por semana de carga, −1 en la descarga. Reinicia en cada mesociclo y en cada semana ENTRADA. Z1/Z2 con un solo peldaño repiten. | **Sí**: lo usan Duplicar y progresar, Poner la semana y el «＋» |
| Duplicar semanas | `lib/periodization/duplicar-semanas.ts:538`, `aplicarProyeccion` (l.266) | Copia literal. Con «Progresar» solo cambia `workout_id`: **`planned_duration_s` se copia, así que las horas no suben**. Tiene guarda del pasado. Lo importado de TP entra como «Libre» y nunca progresa. | **Sí**: `DuplicateWeekDialog` y el duplicado del grupo |
| Poner la semana | `poner-la-semana.ts:201`, `horas-de-poner-la-semana.ts` | Escribe la semana desde la mini semana. El peldaño por orden. Las **duraciones salen de la ondulación del mapa**: las sesiones sin duración propia **reparten las horas que queden**. La larga sube con la rampa. | **Sí**: `mini-semana-del-bloque.tsx:252` |
| Mini semana | `lib/periodization/mini-semana.ts` | Sesiones tipo por bloque (día, deporte, zona, duración). No progresa: dice qué y cuándo. | Sí |
| Ondulación del 3+1 | `mesocycle-progression.ts`: `singlePeakBlockSlots` l.138, `cicloBlockSlots` l.228, `mesoAccumulationByMeso` l.416 | Mesociclo ≤5 semanas: **rampa 0,82→1,18**. Ciclo del atleta: 0,7 / 0,85 / 1,0 re-anclado. Entre mesociclos de la misma fase, 0,95→1,05. | Sí (el mapa, la Foto, Poner la semana) |
| Profundidad de la descarga | `factor-de-descarga.ts:39-57` | 1+1 0,80 · 2+1 0,75 · **3+1 0,70** · 4+1 0,65, con suelo 0,60 y techo 0,95. El entrenador la ajusta por bloque. | Sí |
| Duración del mesociclo | `build-default-macro.ts:161` | Bloque de 4 semanas o múltiplo de N+1. Taper por prioridad (`event-windows.ts`). | Sí (estructura del plan, Aplicar del grupo, importación de TP) |
| Horas de la Foto | `seed-plan-volume-core.ts:304`, `PHASE_VOLUME_FACTOR` (`discipline-volume.ts:394`) | horas × factor de fase × reparto × ondulación. Dial ±12 %. **No hay +X % acumulativo.** | Sí |
| Escalera de «Pide un entreno» | `lib/library/pedido/escalera-del-bloque.ts:443`, `SALTO_MINIMO=0,10`, `UMBRAL_DE_SALTO=0,35`, `BANDA_DE_DESCARGA` 0,4-0,6 | Palancas en orden: +1 repetición, después +1-2' por pieza. En natación solo +1 repetición. Descarga al 40-60 % del tiempo en zona. | Sí (pop-up «Nueva sesión») |
| raise_workout_volume | `lib/ai/alternative-tools.ts:421` → `rung-generator.ts:930` | Sube al volumen que pida el entrenador (±5 %). **No hay +10 % automático.** | Sí, desde el copiloto y el MCP |
| Aviso de la regla del 10 % | `lib/coaching/principles.ts:728`, `OVERLOAD_STEP_WARN/ALERT` | Avisa a +10 % semanal y alerta a +25 %. | Solo en `/temporada/reserva`, **oculto por defecto** |
| Fuerza | `strength-volume.ts:275` `STRENGTH_LADDER` | 3x8 65 % → 4x8 70 % → 4x6 75 % → 4x5 80 % por posición en el mesociclo. | Sí |
| Diez niveles | `generar-diez-niveles.ts`, `derivar-nivel.ts:179` (`pasoPorDefecto 0,1`) | Eje de NIVEL, no de semana. | Sí («Bajar a todos los niveles») |
| `progression_mechanic` | `hardness-metrics.ts:135/178` | Clasifica cada escalera en densidad, consolidación, mixta o plana. **Se pinta; ningún selector decide con él.** | Sí (se persiste) |
| Retirados o sin llamantes | `propagateFamily` y `cell-matrix.ts`/`DEFAULT_STEP_RATIO` (borrados el 15 y 16-oct) · `propose-structure.ts` (solo tests) · `default-scaling-rule.ts` · `block-resolver.resolveWithRule` (solo se pinta) | — | No |

**Rodajes en la app.** Z1 y Z2 de carrera, bici y natación tienen en el
catálogo **un solo peldaño por bloque** (BD, 22-oct: 0 bloques con escalera de
90; los 30 «de máquina» por disciplina son niveles, no semanas). Así que:
- **El ENTRENO no progresa**: `repite_por_diseno` en la progresión por orden; Z1/Z2 exentas en el motor.
- **La DURACIÓN, sí.** En «Poner la semana» las sesiones de la mini semana sin duración fija se llevan el sobrante de las horas del mapa, que siguen la rampa 0,82→1,18. Un rodaje regenerativo sin duración propia **crece y decrece con la semana**.

---

## 3. Contraste por eje

| Eje | Lo que hace él (medido) | Lo que hace la app | Veredicto |
|---|---|---|---|
| **Volumen en zona** (palanca principal) | El 54 % de los movimientos suben volumen. Natación: más reps (36 %); bici y carrera: pieza más larga (30-35 %). +25 % por paso en el bloque. | El motor sube **dureza**, no volumen. La progresión por orden avanza un peldaño de la escalera de la biblioteca, que mayoritariamente es de volumen constante. «Pide un entreno»: +1 rep → +1-2', **igual en las tres disciplinas salvo natación**. | **La app hace otra cosa** en el motor. **Coincide en parte** en «Pide un entreno» (orden de palancas al revés en bici y carrera). |
| **Tamaño del paso** | Bloque +25 % (P25-P75 13-50 %); sesión entera +6-11 %. Crece con la zona. | `SALTO_MINIMO` 10 % sobre el tiempo en zona; ninguna regla sobre la sesión entera; el aviso del 10 % semanal está oculto. | **Mal medido**: el 10 % se aplica al bloque, donde él da +25 %. El +10 % vale sobre la **sesión entera**. |
| **Paso semanal de horas** | En un 3+1 limpio la semana 3 = +7 % sobre la 1 (−8 a +13 %): **casi plano**. La pretemporada sube ~+6 %/semana durante 6 semanas. | Rampa **0,82→1,18** (+44 % de la semana 1 a la 3) o 0,7 / 0,85 / 1,0 re-anclado. | **La app hace otra cosa.** Su meseta es casi plana; nuestra rampa es seis veces más empinada. |
| **Densidad (descanso)** | **0 %** como mando aislado semana a semana; el descanso cambia en <5 % de los pares de esqueleto idéntico. | El motor sube dureza, y la dureza **incluye densidad**. La escalera de la biblioteca mueve descanso un 13 %. | **La app hace otra cosa**: progresa por un mando que él no usa de una semana a otra. |
| **Consolidación** | Rara (6 %). −25 % piezas, +50-100 % de largo, volumen igual. | Se clasifica y se pinta (`progression_mechanic`); el motor la recorre como si fuera dosis (`hacia_continuo` por dureza). | **Coincide en que existe**; la app **la sobrerrepresenta** como eje principal. |
| **Rotación a volumen clavado** | 16 % (bici Z8 sobre todo). | Política `rotacion` en `selectRungBySemantics`. | **Coincide.** |
| **Intensidad (zona)** | Casi no cambia dentro de la familia (~10 %, ruidoso). La pone la cascada de umbrales. | El peldaño es zona-relativo; ritmos por umbral. | **Coincide.** |
| **Repetir tal cual** | 19 % (natación 26 %), rachas de 1-2 semanas. | Repite al final de la escalera y en Z1/Z2; si no, avanza **cada** semana de carga. | **La app no lo tiene** como opción deliberada: avanza cada semana. |
| **Descarga: cuándo** | 3+1 en invierno; 6+1 en pretemporada; ninguna en competición. | Por calendario: ciclo N+1 o patrón de fase. | **Coincide** en la forma 3+1 si se configura el ciclo. **La app no tiene** pretemporada larga sin descarga ni «sin descargas en competición» salvo a mano. |
| **Descarga: cuánto** | 70-76 % de las horas; **mantiene el número de sesiones de calidad (88 %)**; quita alguna sesión (80 %) y acorta (84 %). | 3+1 = 0,70 en horas. En la escalera, −1 peldaño. En «Pide un entreno», el tiempo en zona al 40-60 %. | **Coincide en las horas.** El **recorte de la calidad (40-60 %) es más duro** que el suyo (68 % de horas de Z≥4 y casi todas las sesiones). |
| **Frontera de bloque** | La marca la fuerza estable (fechas comunes) y la descarga. La consolidación **no** la anuncia [R]. | Reinicio de la progresión por orden en cada mesociclo. El motor **arrastra el cursor** entre mesociclos. | La progresión por orden **coincide**. El motor **hace otra cosa**. |
| **Por disciplina** | Natación sube reps; bici y carrera alargan la pieza. Natación repite más. | Una sola doctrina para las tres (salvo natación en «Pide un entreno»). | **La app no lo tiene.** |
| **Rodajes** | El regenerativo **no progresa** (69-97 % igual). El largo sube +7-8 %. El de tras otra sesión sube. El de progresivos rota. | El entreno no progresa; la **duración sí**, si no está fijada: absorbe la rampa del mapa. No hay tipo de rodaje. | **La app hace otra cosa**: no distingue el regenerativo del largo, y la rampa estira lo que él deja quieto. |

## 4. Qué mantener, qué está mal medido y qué cambiaría (priorizado, sin implementar)

**Innegociable** (es su ley, y lo generado debe respetarlo):
- El volumen en zona es la palanca y la intensidad la pone el umbral.
- La descarga ronda el 70-75 % de las horas, manteniendo las sesiones de calidad.
- El regenerativo no crece.
- El paso no supera ~+50 % del bloque ni ~+15-18 % de la sesión entera (P75).
- Ningún mando nuevo por descanso de una semana a otra.

**Variación** (que sea de la familia, no idéntico):
- Qué palanca concreta se gira (reps, largo o diagonal).
- Cuándo repetir una semana.
- La forma de la rotación en Z7-Z8.
- Él no quiere calcos.

Mantener:
- La **progresión por orden** (+1 peldaño suyo por semana de carga, reinicio en mesociclo).
- El **0,70 del 3+1**.
- La política de **rotación**.
- Z1/Z2 sin escalera.

Cambiaría, por prioridad:
1. **La rampa intra-bloque 0,82→1,18 → casi plana** (~1,00 / 1,03 / 1,07, según sus 11 ciclos). Es la discrepancia de más peso, porque mueve **todas** las horas de la Foto, del mapa y de «Poner la semana». Debe ser un parámetro configurable, no una constante nueva.
2. **El motor no debería subir por dureza o densidad semana a semana.** Debería subir por **volumen en zona**, con la palanca por disciplina: natación +reps; bici y carrera +largo, y diagonal cuando la pieza toca techo. La dureza sirve para elegir dentro de la familia, no como dosis. De paso, reiniciar `ladderCursor` en cada mesociclo, como ya hace la progresión por orden.
3. **Medir el +10 % sobre la sesión entera, no sobre el bloque.** En `escalera-del-bloque.ts` el `SALTO_MINIMO` del 10 % sobre el tiempo en zona es la mitad de su paso típico. Su +25 % del bloque ≈ +6-11 % de la sesión. Mover el aviso (`principles.ts`) de semanal a **por sesión**: la regla semanal está refutada (Buist 2008).
4. **Tipo de rodaje en la mini semana:** regenerativo / base / largo / tras otra sesión / con progresivos.
   - Regenerativo: duración fija que no absorbe la rampa.
   - Largo: +7-8 % por paso hasta el techo de la carrera.
   - Hoy un regenerativo sin duración fija se estira con la rampa.
5. **Permitir «repite esta semana»** (racha de 1-2) como parte del avance. Él repite el 19 % de las veces; nuestro avance es obligatorio en cada semana de carga.
6. **Descarga en la escalera:** él mantiene casi todas las sesiones de calidad y recorta más el aeróbico. El 40-60 % del tiempo en zona de «Pide un entreno» es más duro que el suyo (~70 %).
7. **Pretemporada y competición:** ofrecer «rampa larga sin descarga, 5-6 semanas» y «temporada de carreras sin 3+1» como formas de bloque.
8. **Retirar del discurso la «consolidación anuncia el cierre».** No usarla como detector de frontera hasta medirla con un detector que no rompa la cadena (§1.5).

Está mal medido:
- `progression_mechanic` sigue sin poder ver el volumen (memoria del 12-ago).
- El aviso del 10 % es semanal.
- La memoria de la descarga de la escalera dice 0,67 en `NUCLEO-PERIODIZACION.md` y el código dice 0,70.

## 5. Preguntas para el entrenador (encuesta)

1. **Dentro de un 3+1, ¿cuánto quieres que suban las horas de la semana 1 a la 3?**
   - (a) Casi nada, +5-10 %, como sale de tus planes. **← recomiendo**
   - (b) Moderado, +20 %.
   - (c) Como ahora, +44 % (0,82→1,18).
   - (d) Plano y que suba solo el bloque principal.
2. **Cuando un entreno progresa de una semana a otra, ¿qué tiene que girar la app?**
   - (a) El volumen en zona con tu palanca por deporte: natación +reps; bici y carrera +largo, y diagonal en el techo. **← recomiendo**
   - (b) La dureza, como ahora.
   - (c) Que lo elija la familia (su escalera manda).
3. **El tamaño del paso.**
   - (a) Hasta +25 % del bloque, que en la sesión entera es ~+10 %. **← recomiendo**
   - (b) +10 % del bloque.
   - (c) Libre, solo con techo.
4. **Rodajes: ¿cuáles NO deben progresar nunca?**
   - (a) Regenerativo y regenerativo tras un día duro. Sube el largo (+7-8 %) y el de tras otra sesión. **← recomiendo**
   - (b) Ninguno progresa; solo cambia con la fase.
   - (c) Todos siguen la rampa de la semana.
5. **¿Puede la app proponer «repetir la misma sesión» una o dos semanas antes de subir?**
   - (a) Sí, es parte de tu forma (19 %). **← recomiendo**
   - (b) No, que suba siempre en carga.
6. **En descarga, ¿qué recorta la app?**
   - (a) Quita alguna sesión aeróbica y acorta, mantiene las de calidad, ~70 % de horas. **← recomiendo**
   - (b) Baja también el bloque de calidad al 40-60 %.
   - (c) Solo horas, misma estructura.
7. **¿Apretar el descanso (densidad) es una forma tuya de progresar de semana a semana?**
   - (a) No, el descanso es de la escalera, no de la semana. **← recomiendo, por los datos**
   - (b) Sí, a veces.
   - (c) Solo en natación.
8. **La consolidación (`7x600`→`6x700`→`5x800`): ¿te avisa a ti de que el bloque se acaba?**
   - (a) No, es una forma más. **← los datos apuntan aquí**
   - (b) Sí, la uso para cerrar.
   - (c) Solo en natación.
9. **Pretemporada y temporada de carreras.**
   - (a) Que existan como formas de bloque: rampa de 5-6 semanas sin descarga, y competición sin 3+1. **← recomiendo**
   - (b) Lo pongo a mano.

---

## 6. Decisiones 22-oct y plan

La encuesta se le pasó el 22-oct con las preguntas 1-5 de §5. Sus respuestas
y lo que se hizo con cada una (23-oct). Orden de trabajo: **1 → 3 → 4 → 2**,
cada una cerrada con su test antes de la siguiente; la 2 es de arquitectura y
queda en diseño (§6.4).

### 6.1 La rampa de un 3+1 (pregunta 1) — HECHO

**Su respuesta:** (a) casi nada, +5-10 % de la semana 1 a la 3.

- **Una sola rampa**, `lib/periodization/rampa-del-ciclo.ts`: cada racha de
  cargas seguidas sube **+7 % de la primera a la última** (parámetro
  `SUBIDA_DEL_CICLO_POR_DEFECTO = 0,07`, acotado a 0-0,5; `mesocycleWeekPlan`
  acepta `subidaDelCiclo`). Un 3+1 sale 1,00 · 1,035 · 1,07 antes de re-anclar.
- **Se retiran las tres rampas que había:** 0,82→1,18 (`singlePeakBlockSlots`),
  0,7/0,85/1,0 (`cicloCycleSlots`) y el `intensity_multiplier` de
  `lib/planning/peak-weeks.ts` (ya solo da tipos), y los «1,15» de las IMPACTO
  pegadas a un afinamiento o re-etiquetadas. Prueba: `git grep` de `0.82`,
  `1.18` e `intensity_multiplier` en esos dos ficheros solo deja comentarios de historia.
- **Ejemplo** (3+1 de 4 semanas con 12,8 h de media): antes 10,5 · 12,8 · 15,1 · 9,0 h; ahora **12,4 · 12,8 · 13,2 · 9,0 h**.
- **Los tipos de semana no cambian** (comprobado en los cinco escenarios del mapa, código viejo contra nuevo) y las horas de la temporada se conservan (348,8 → 348,2 h en el de ejemplo).
- **Dónde la toca él (26-oct-2026):** por PLAN, en la barra del mapa («Subida»: Suave 2 % · La tuya 4 % · Rápida 6,5 % o el porcentaje a mano), en `periodizations.load_ramp_per_week` (migración 20261026120000, aditiva). Y el parámetro pasa a ser la subida **por semana de carga** (§1.4b), no la del ciclo entero.
- **La semana de ENTRADA** sigue en 0,82 (`FACTOR_SEMANA_DE_ENTRADA`), pero ese número salía del suelo de la rampa vieja: queda como valor propio, por confirmar.

**La descarga: 0,70, no 0,67.** `NUCLEO-PERIODIZACION.md` decía 0,67; la
verdad es el código, `factor-de-descarga.ts` (3+1 → 0,70; 1+1 0,80 · 2+1 0,75
· 4+1 0,65), por su decisión del 17-oct. El 0,67 es su dato medido (P8) y
vive aparte como `VOLUMEN_DESCARGA_MEDIDO_P8`. El documento ya está corregido.

### 6.2 Rodajes que no progresan (pregunta 4) — HECHO · interpretación CONFIRMADA el 23-oct

**Su respuesta:** marcó «Regenerativos», «Rodajes de base» y «Ninguno fijo».

**La interpretación, confirmada por él el 23-oct:**
- **Por defecto, el regenerativo y el rodaje de base NO progresan.** Su duración es fija: no se estira con la rampa ni con las horas que sobren al poner la semana.
- **El largo SÍ progresa**, +7-8 % por paso.
- **Nada está grabado a fuego:** él puede cambiarlo.

Lo hecho:
- **No hay tipo nuevo.** Sus regenerativos y sus rodajes de base son la `suave` de la mini semana (`TIPOS_DE_SESION`).
- **Parámetro `crecenConLaSemana`** (`mini-semana-horas.ts`): por defecto `suave: false`. Una suave sin duración propia dura cada semana del bloque lo que le toca en la **semana de carga media** (`referencia`, la calcula `reparto-de-la-semana.ts` con las horas ÷ `factor_horas`).
  - En descarga baja como sus duraciones fijas (decisión 6).
  - Si la semana no llega, cede en el orden aprobado (5a).
- **La larga lleva su propio paso:** `rampaDeLaLarga`, +7,5 % por semana de carga, centrado en 1 (0,925 · 1 · 1,075 en un 3+1).
  - Sale en `WeekPlan.factorLarga` → `SemanaMapa.factor_larga`.
  - Lo leen las dos cuentas de la larga: el sembrador (`seed-plan-volume-core.ts`) y el reparto de la mini semana.
  - El techo sigue siendo el de la distancia.
- **Ejemplo** (bici, 8 h de media, 3+1, larga + 2 suaves + series de 60′):

  | | Semana 1 | Semana 2 | Semana 3 | Descarga |
  |---|---|---|---|---|
  | Antes · horas | 6,6 h | 8,0 h | 9,4 h | 5,6 h |
  | Antes · suaves | 84′ | 113′ | 148′ | 80′ |
  | Antes · larga | 165′ | 195′ | 210′ | 135′ |
  | Ahora · horas | 7,7 h | 8,0 h | 8,3 h | 5,6 h |
  | Ahora · suaves | 112′ | 113′ | 113′ | 80′ |
  | Ahora · larga | 180′ | 195′ | 210′ | 135′ |

  En carrera (4 h): el regenerativo 33′ · 40′ · 55′ antes; **40′ · 40′ · 40′** ahora.
- **Queda:**
  - (a) El motor de catálogo (Completar/Rellenar) aún no pasa `referencia`; sin mini semana sus rodajes Z1/Z2 siguen repartiendo lo que queda (`duracion-al-presupuesto.ts`), ahora sobre una rampa de ±3,5 %.
  - (b) No hay un mando en la pantalla para marcar una suave concreta como «que crezca»; hoy se cambia el parámetro.

### 6.3 «Repite esta semana» (pregunta 5) — HECHO

**Su respuesta:** (a) sí.

- **Duplicar** ya lo tenía: sin «Progresar» copia tal cual, es decir, repite; con «Progresar», avanza.
- **Poner la semana:** nuevo «Avanza / Repite» encima de la tabla de peldaños.
  - Con «Repite», cada sesión toma el peldaño de la semana anterior del bloque (`semanaQueRepite`, `proyectar-semana.ts`).
  - La descarga baja igual.
  - Viaja en el resumen y en la escritura (`repetir`), con la misma firma.

### 6.4 Lo que sube al progresar (preguntas 2 y 3) — DISEÑO, sin implementar

**Su respuesta:**
- Pregunta 2: (a) el volumen en zona con la palanca de cada deporte (natación, más repeticiones; bici y carrera, trozo más largo), y nunca apretar el descanso.
- Pregunta 3: (a) hasta ~+25 % del bloque ≈ +10 % de la sesión, con techo +50 % / +15-18 % (P75).

**Es de arquitectura y no un ajuste.** Hoy deciden el peldaño tres piezas distintas, y ninguna mide el volumen en zona de un peldaño guardado:

| Pieza | Qué sube hoy |
|---|---|
| El motor (`assignCatalogWorkouts` → `selectRungBySemantics` / `selectRungByHardness`, con `ladderCursor` sin reiniciar entre mesociclos) | Sube por **dureza**, que incluye la densidad |
| La progresión por orden (`progresion-por-orden.ts`: Duplicar y progresar, Poner la semana, «＋») | Recorre **su** escalera +1, y sus escaleras de la biblioteca son mayoritariamente de volumen constante (13 % por descanso) |
| «Pide un entreno» (`escalera-del-bloque.ts`) | Ya genera por volumen en zona, pero con la palanca al revés en bici y carrera (+1 repetición antes que +minutos) y un `SALTO_MINIMO` del 10 % del bloque, la mitad de su paso |

Cambiarlo pide:
- Una **medida única** «volumen en zona de un peldaño» (persistida o calculada con el lector de `sesion-leida.ts`).
- Decidir **de dónde sale** el peldaño que sube: elegido de los suyos o generado con los operadores.
- Qué se hace con **sus escaleras de densidad**.

Las decisiones, en encuesta (la recomendada, primero):

1. **¿De dónde sale el entreno de la semana siguiente?**
   - (a) De sus peldaños, eligiendo el que sube ~+25 % el volumen en zona; si ninguno cuadra, se genera con su palanca. **← recomiendo**
   - (b) Siempre generado desde la sesión de la semana anterior (como «Pide un entreno»).
   - (c) Siempre de sus peldaños, en su orden (como hoy).
2. **Sus escaleras que progresan por descanso (13 %).**
   - (a) Se quedan para elegirlas a mano, pero el avance automático no las recorre. **← recomiendo, por su «nunca apretar el descanso»**
   - (b) Se recorren igual, en su orden.
3. **Cuando la pieza toca techo en bici o carrera.**
   - (a) Diagonal: más piezas y más cortas, mismo volumen o +10 % (su `2x14'`→`3x10'`). **← recomiendo**
   - (b) Meseta: se repite.
4. **El paso.**
   - (a) Objetivo +25 % del bloque, techo +50 % del bloque y +15-18 % de la sesión entera. Se mide sobre los dos. **← recomiendo**
   - (b) Solo sobre el bloque.
5. **El motor de Completar/Rellenar.**
   - (a) Deja de dosificar por dureza y usa la misma regla de volumen; la dureza solo para elegir dentro de la familia; `ladderCursor` se reinicia en cada bloque. **← recomiendo**
   - (b) Se queda como está (está en reserva) y solo cambian Duplicar, Poner y «Pide un entreno».
6. **«Pide un entreno».**
   - (a) Palanca por deporte: natación +1 repetición; bici y carrera, +minutos primero y +1 repetición después; `SALTO_MINIMO` al 20 %. **← recomiendo**
   - (b) Como está.
7. **La medida del volumen en zona de cada entreno.**
   - (a) Columna persistida y recalculada al guardar (migración que aplica él). **← recomiendo, la leen tres sitios**
   - (b) Calculada al vuelo con el lector.

Orden propuesto tras la encuesta:
1. La medida (pregunta 7).
2. «Pide un entreno» (pregunta 6, acotado).
3. La progresión por orden (preguntas 1-4).
4. El motor (pregunta 5).

### 6.5 Sus respuestas a la encuesta de §6.4 (23-oct-2026)

1. **De dónde sale el entreno de la semana siguiente:** de SUS peldaños, eligiendo el que sube ~+25 % el volumen en zona; si no hay ninguno, generado con la palanca de su deporte. *(Era la (a).)*
2. **Sus escaleras de densidad:** se RECORREN IGUAL, también en el avance automático (no solo a mano). *(La (b), no la recomendada.)*
3. **Techo de la pieza en bici y carrera**, en sus palabras: «todo lo que se pueda, como un entrenador; hay que tener en cuenta en qué tipo de semana estamos o mesociclo para saber desde dónde empezamos».
   - El PUNTO DE PARTIDA depende del tipo de semana (carga, impacto, descarga) y del mesociclo (base, específico, pico…).
   - El crecimiento sigue mientras tenga sentido de entrenador, sin una meseta fija.
4. **El paso:** no se le preguntó. Se aplica la recomendada: se mide sobre el bloque Y sobre la sesión.
5. **El motor:** «volumen en zona pero SIN reinicio y teniendo en cuenta la dureza; aplicar las dos para tener en cuenta volumen y densidad».
   - El criterio combina el volumen en zona con la dureza (densidad).
   - El cursor NO se reinicia entre bloques; el punto de partida lo pone el punto 3.
6. **«Pide un entreno»:** no se le preguntó. Se aplica la recomendada: palanca por deporte y salto mínimo del 20 %.
7. **La medida:** no se le preguntó. Recomendada: calculada al vuelo, salvo que medir diga otra cosa.
   - Midiendo, ya existe: `workouts.zone_amount` + `measure_unit`, persistidos por la migración 20260802121122 junto a `hardness`.
   - En BD (23-oct, solo lectura), los 3.001 peldaños suyos con índice la tienen todos, y solo hay 1 nivel con unidades mezcladas.
   - Se usa esa columna: no hay medida nueva.

**Lo que dicen sus peldaños reales** (BD, 23-oct, peldaños suyos, de un peldaño al siguiente en su orden):

| | Pasos | Sube volumen | Igual (±5 %) | De ellos, más duro | Baja | Subida P50 / P75 |
|---|---|---|---|---|---|---|
| Carrera | 1.430 | 465 (33 %) | 768 (54 %) | 540 | 197 (14 %) | +14 % / +20 % |
| Bici | 637 | 237 (37 %) | 296 (46 %) | 225 | 104 (16 %) | +14 % / +25 % |
| Natación | 581 | 223 (38 %) | 228 (39 %) | 41 | 130 (22 %) | +17 % / +29 % |

Dos cosas que matizan sus respuestas:
- **Sus escaleras suben menos por peldaño (+14-17 %) que sus semanas (+25 %, §1.3).** Elegir «el que sube ~+25 %» salta a menudo un peldaño suyo: es lo que pide, pero el avance ya no es «el siguiente en su orden».
- **Su orden no es monótono en volumen:** el 14-22 % de los pasos BAJAN el volumen.
  - Con el criterio por volumen, un peldaño que baja no se coge al avanzar: se coge en la descarga.
  - Si esas bajadas son a propósito (una forma más densa con menos volumen, hasta −20 %), se recorren cuando además suben la dureza (regla 2 de `siguientePeldano`, §6.6).


### 6.6 Lo hecho con sus respuestas (23-oct) — el criterio único

**Un solo criterio de «siguiente peldaño»:** `lib/periodization/siguiente-peldano.ts`. Lo usan los cuatro que progresan:

| Quién | Cómo lo usa |
|---|---|
| Duplicar y progresar, Poner la semana, el «＋» y Duplicar del grupo | `peldanoDeLaSemana` → `siguientePeldano` / `peldanoEnDescarga` |
| La partida de Poner la semana y del «＋» | `peldanoDePartida` |
| El motor de Completar/Rellenar | `peldanoDelMotor` |
| «Pide un entreno» | `elegirSalto` y `PASO_DE_VOLUMEN` |

**Retirados en el mismo paso:** `select-rung-by-hardness.ts`, `select-rung-by-semantics.ts` y sus tests, `hanging-spine-filter.test.ts` (cubierto en el test nuevo), y `UMBRAL_DE_SALTO` y `SALTO_MINIMO`. Prueba: `git grep "selectRungBy\|stepLadderByIndex\|UMBRAL_DE_SALTO"` solo deja comentarios de historia.

La regla. Todo son parámetros (`PASO_DE_VOLUMEN`, `PARTIDA_POR_FASE`, `VENTANA_POR_FASE`) y los calibra él:
1. **Su orden da la dirección:** solo los suyos por delante.
2. **Volumen:** el que suba lo más cerca de **+25 %** (techo +50 %) sin cambiar mucho la dureza (de −0,05 a +0,15).
3. **Densidad:** si no hay, mismo volumen (o hasta −20 % si consolida) con la dureza siguiente.
4. **Si tampoco:**
   - volumen, aunque la dureza salte;
   - si la dureza no distingue (saturada en 1), el siguiente en su orden.
5. **Descarga:** el suyo con menos volumen más cerca de **× el factor de su ciclo** (el de las horas, 0,70 en un 3+1). En su escalera de densidad, un escalón de dureza por debajo.
6. **Partida:** al 0 / 30 / 50 % de su escalera en base / específico / pico (antes, siempre el primero).
7. **El motor:**
   - no reinicia el cursor entre bloques;
   - la descarga no lo mueve;
   - la fase lo mete entre su partida y su techo (60 / 85 / 100 %, el de antes).
8. **Rotación:** las celdas de rotación a volumen clavado rotan por su orden.

**«Pide un entreno»:** la palanca de su deporte.
- **Natación:** +1 repetición.
- **Bici y carrera:** +1’ o +2’ por repetición y, después, +1 repetición.
- **El salto:** la primera que llegue al 20 %, sin pasar del 50 %.

**Ejemplos con sus peldaños reales** (BD, nivel 6 salvo el de bici):

| Su escalera | Antes (+1 en su orden) | Ahora |
|---|---|---|
| Carrera Z4 progresión (563), desde 3x7’ | 3x7’ → 3x8’ → 3x9’ | 3x7’ → **3x9’** (+29 %) → **2x16’** (+19 %, y no el 35’ continuo) |
| Carrera Z4 activar (28): 12x3’ con el descanso de 2’ a 30” | r=1’30 → r=1’20 → r=1’10 | igual: su escalera de densidad se recorre igual |
| Carrera Z4 mantenimiento (48), desde 2x(4’+3’+2’+1’) | → 6x3’30 → 5x4’ | → **5x4’** → **6’+5’+4’+3’+2’+1’** (densidad, volumen casi igual) |
| Carrera Z5 progresión (565), desde 8x1’ | 9x1’ → 4x2’ | **5x2’** (+25 %) → **3x4’30** (+35 %) |
| Bici Z4 subiendo puerto N10 (21), desde 6x8’ | 4x12’ → 3x17’ | **6x10’** (+25 %) → 4x15’ |
| Descarga del 3x7’ (563) | 3x6’ | **3x5’** (×0,71) |
| Partida en un específico (563) | 3x4’ | **3x7’** |

**Lo que contradice algo, medido:**
- **Su orden no es monótono en volumen** (§6.5): con el criterio por volumen, «Duplicar y progresar» a veces SALTA peldaños suyos.
  - En la bici Z4 del puerto (21), 6x8’ → 6x10’ se salta su consolidación 4x12’ → 3x17’ → 2x25’ → 50’, porque esos tienen el mismo volumen y su dureza está saturada en 1,0.
  - Es lo que pidió («el que sube ~+25 %»), pero conviene que lo vea.
- **Sus escaleras suben menos por peldaño (+14-17 %) que sus semanas (+25 %).**
- **Su techo de salto del 16-oct era 35 %;** la recomendada era 50 % y es la que manda ahora.
- **El motor no genera:** cuando llega al último suyo, se repite.

**Queda:**
1. **Generar cuando no hay peldaño suyo** en Duplicar, Poner y el motor (hoy se repite y se dice; «Pide un entreno» sí genera).
2. **El techo de la SESIÓN entera** (+15-18 %): ningún llamante conoce aún la duración de la sesión del peldaño, así que solo se mide el bloque.
3. **El otro selector de peldaños**, `lib/orchestrator/peldano-selection.ts`, del camino de IA `generate-week-v2`: no usa este criterio.
