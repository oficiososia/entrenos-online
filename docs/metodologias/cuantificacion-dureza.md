# Cuantificación de dureza y densidad de sesión — brief de evidencia (base de `lib/workouts/hardness.ts`)

**Ámbito:** brief de evidencia — NO es una metodología de periodización (eso lo cubren
`cejuela.md`, `polarized_80_20.md`, `friel.md`) ni doctrina de contenido de una zona concreta
(eso lo cubre `umbral-natacion-z4.md`). Responde a una pregunta muy concreta: **¿existe en la
literatura un índice validado para ORDENAR POR DIFICULTAD sesiones que ya comparten el mismo
volumen-en-zona pero cambian de forma** (más o menos fraccionadas, más o menos descanso)? Es la
base científica de `lib/workouts/hardness.ts` (densidad + continuidad) y de
`lib/workouts/level-volume.ts` (el eje hermano, comparación ENTRE niveles).

> **Naturaleza de este documento.** Sigue la misma convención que
> `monitorizacion-carga-dia-a-dia.md` y `estructura-sesion-validez.md`: cada afirmación distingue
> **dato medido** `[evidencia]` de **convención/heurística** `[heuristica]` de **inferencia
> propia** `[inferencia]`. Producido por el agente `investigador-cientifico` (2026-08-11) a
> petición directa del coordinador para fundamentar el rediseño de la métrica de dureza, que
> hasta entonces saturaba (ciclismo quedaba en 1,000 durante 16 semanas seguidas y en el taper),
> empataba sesiones de nado Z3 claramente distintas (62,7 % de familias con empate; natación
> 94,3 %) y era ciega al volumen (`2x14' Z3` → `3x14' Z3` no cambiaba la puntuación). Ninguna cita
> de este documento fue inventada; el grado de verificación de cada una se indica donde no es
> fetch directo.

---

## 0. Resumen ejecutivo (para quien tenga 2 minutos)

| Pregunta | Certeza | Conclusión en una frase |
|---|---|---|
| ¿Existe un índice validado para ordenar por dificultad sesiones de la MISMA zona? | **Muy baja / no existe** | No. Ningún método publicado (TRIMP, TRIMPc, sRPE, ECO...) fue diseñado para esa pregunta; todos miden DOSIS (cuánto), no DIFICULTAD-A-DOSIS-IGUAL (qué forma cuesta más). |
| ¿Multiplicar intensidad × duración de sesión sirve para ordenar por densidad? | **Alta (en contra)** | No — Desgorces et al. 2020 muestra que esa familia de métricas **invierte el orden** cuando sube la densidad: la sesión más densa (menos descanso, más exigente por lactato/FC) puntúa MÁS BAJO porque el atleta agota antes y acumula menos minutos. |
| ¿El volumen debe entrar en la métrica? | **Alta** | Sí, sin excepción — todas las métricas publicadas lo llevan (TRIMP, Edwards, Lucia, iTRIMP, TSS, sRPE, ECO). Omitirlo es el único defecto donde la literatura es unánime. |
| ¿El descanso debe pesar aparte del trabajo? | **Alta (dirección)** | Sí — es el único matiz que distingue TRIMPc de TRIMP, y las guías de diseño HIIT (Buchheit & Laursen) dedican 4 de 9 variables de prescripción solo a la recuperación. |
| ¿La relación descanso→estímulo es lineal? | **Alta (en contra)** | No — Seiler & Hetlelid 2005 y Raimundo et al. 2022 (en nado) muestran que **satura**: de un punto en adelante, más descanso ya no cambia el estímulo real. |
| ¿Hay un mecanismo publicado para comparar peldaños DENTRO de una misma familia/escalera? | **Moderada** | El NeWER de Desgorces normaliza la carga como % del agotamiento **para esa construcción concreta** — es, literalmente, un dispositivo para ordenar intra-familia. Es la pieza más transferible de todo el brief. |
| ¿El ECO de Cejuela (ya en el repo) mide lo mismo que "dureza"? | **Alta (que NO)** | No — es una métrica de DOSIS pura (minutos × valor de zona × factor de disciplina), sin término de densidad ni de forma. Responde una pregunta distinta y no debe fusionarse con dureza sin decidirlo explícitamente. |

---

## 1. El hallazgo central: multiplicar por duración invierte el orden con densidad

**Desgorces F, et al. (2020).** "From Iso-Effort to Iso-Performance..." *PLoS ONE*
15(8):e0237027. DOI: 10.1371/journal.pone.0237027 `[evidencia, verificado]`.

n=10 corredores. 5 sesiones llevadas a **fallo** a la velocidad de referencia de 800 m: un tirón
único de 800 m, tres formatos de 400 m con ratio trabajo:recuperación 2:1 / 1:1 / 1:2, y uno de
200 m a 1:1. Resultado clave: los métodos clásicos que multiplican intensidad por duración
(TRIMP, TRIMPc, sRPE, WER) puntuaron **MÁS BAJO** la sesión 400 m-2:1 (la más densa, la de menos
descanso) **pese a que fue la que dio la FC y el lactato de trabajo MÁS ALTOS** — porque esa
sesión agota al atleta antes, así que acumula menos minutos totales. La variación entre sesiones
llegó a 48-76 % según el método, y la correlación entre el método original y sus alternativas fue
solo ligera-moderada ("not interchangeable").

**Consecuencia directa para cualquier métrica de dureza que multiplique por duración de sesión**:
si se recorta el descanso de una serie (más densa, más dura de verdad), la sesión dura MENOS
tiempo total, así que una métrica dosis = intensidad × duración la puntúa como MÁS FÁCIL — el
signo contrario al real. Con una métrica de dosis pura (p.ej. ECO), `8x50 r=10"` puntuaría IGUAL
o MENOS que `8x50 r=30"` (menos minutos totales), que es exactamente lo opuesto a lo que muestra
la fisiología (ver §5, Raimundo 2022).

---

## 2. Los tres ingredientes que la literatura SÍ da (aunque no dé un índice de dificultad)

### 2.1 El volumen es innegociable — omitirlo es el defecto más claro

**Sanders D, et al. (2017).** "Predicting Fatigue in Elite Cyclists..." *Int J Sports Physiol
Perform* 12(5):668-675. DOI: 10.1123/ijspp.2016-0454 `[evidencia, verificado]`. n=15 ciclistas,
10 semanas. iTRIMP y TSS (ambos con volumen en su fórmula) tuvieron mejor relación con cambios
aeróbicos que las alternativas sin volumen (r=0,75-0,81); iTRIMP y luTRIMP predijeron mejor el
resultado de un contrarreloj (r=0,63-0,70).

TRIMP, Edwards, Lucia, iTRIMP, TSS, sRPE y el ECO de Cejuela **todos** llevan el volumen (minutos
o distancia) como término explícito. `[evidencia — consenso sin excepción encontrada]`. La
métrica de dureza previa del proyecto (solo densidad + continuidad, ambas en [0,1] sin volumen)
era ciega a que `2x14' Z3` y `3x14' Z3` cuestan distinto — es el hueco donde la literatura es más
unánime de todo el brief.

### 2.2 El descanso debe pesar como término de primera clase, no como "resto implícito"

**García-Ramos A, et al. (2015).** "TRIMPc: adjusted training impulse method..." *Eur J Sport
Sci* 15(2):85-93. DOI: 10.1080/17461391.2014.922621. PMID: 24942164 `[evidencia, verificado]`.
17 nadadores de élite, 328 sesiones. TRIMPc pondera trabajo y descanso POR SEPARADO y da
sistemáticamente ~9 % más que el TRIMP clásico (117±53 vs 107±47, p<0,001); ambos correlacionan
con sRPE (r=0,724 y 0,702) — TRIMPc es, hasta donde encontró esta búsqueda, el único método
establecido que separa explícitamente trabajo de descanso en su fórmula.

**Buchheit M, Laursen PB (2013).** "High-Intensity Interval Training, Solutions to the
Programming Puzzle" (Parte I y II). *Sports Med* 43(5):313-338 y 43(10):927-954. DOI:
10.1007/s40279-013-0029-x / 10.1007/s40279-013-0066-5 `[evidencia, verificado — ya citado en
`umbral-natacion-z4.md` §5]`. De las 9 variables que definen un HIIT según esta referencia
estándar del campo, **4 son de recuperación** (intensidad y duración del intervalo de alivio,
más duración e intensidad de la recuperación entre series) — el descanso no es "lo que sobra
entre repeticiones", es casi la mitad del diseño.

### 2.3 La relación descanso→estímulo NO es lineal: satura

**Seiler S, Hetlelid KJ (2005).** "The impact of rest duration on work intensity and RPE during
interval training." *Med Sci Sports Exerc* 37(9):1601-1607. DOI:
10.1249/01.mss.0000177560.18014.d8. PMID: 16177614 `[evidencia, verificado]`. n=9 corredores bien
entrenados, 6x4min con descansos de 1/2/4 min. La velocidad sostenida sube de 14,4 a 14,7 km/h al
pasar de 1 a 2 min de descanso (p=0,02), pero **de 2 a 4 min NO cambia**. El descanso autoelegido
por los sujetos fue 118±23 s — cerca del punto donde la curva ya se aplana. `[evidencia, certeza
alta — n pequeño pero diseño controlado y replicado en la literatura de HIIT]`.

**Implicación de diseño**: una métrica que trate "más descanso = menos dureza" de forma lineal
sin techo se equivocará en el extremo — pasado cierto punto, alargar el descanso ya no cambia el
estímulo real, solo la duración total de la sesión.

---

## 3. Natación específicamente: el caso que motivó esta búsqueda

**Raimundo A, et al. (2022).** "Effect of interval structure on time to exhaustion in trained
swimmers." *Front Physiol* 13:952818. DOI: 10.3389/fphys.2022.952818 `[evidencia, verificado]`.
n=13 nadadores entrenados. Repeticiones de 50 m a velocidad constante, comparando descanso
18±1 s (ratio ~2:1) contra 9±1 s (ratio ~4:1). Tiempo hasta el agotamiento: **856±355 s vs
301±72 s — 2,8× más largo con el doble de descanso**, pese a que la velocidad de la repetición
era IDÉNTICA en ambas condiciones. D' reconstituido: 105±63 m vs 20±17 m. **El descanso, por sí
solo y sin tocar la intensidad de la repe, cambia radicalmente el estímulo real** — es
exactamente el caso `8x50 r=30"` vs `8x50 r=10"` que motivó revisar la métrica.

Modelo base: **Wakayoshi K, et al. (1992).** "A simple method for determining critical speed as
swimming fatigue threshold." *Eur J Appl Physiol* 64:153-157. DOI: 10.1007/BF00717953
`[evidencia]`. El marco de velocidad crítica / D' (capacidad anaeróbica finita) es, hasta donde
llegó esta búsqueda, **el único marco publicado que integra volumen, intensidad y descanso en
una sola ecuación** — y ya está validado en nado.

**Feijen S, et al. (2020).** "Sport-specific monitoring of internal load..." *Scand J Med Sci
Sports* 30(11):2037-2043. DOI: 10.1111/sms.13798. PMID: 32767794 `[evidencia, verificado —
mecanismo general, no magnitud]`. En nado la carga externa se toma casi siempre como
volumen/distancia porque el agua distorsiona la FC (mayor presión hidrostática → mayor volumen
sistólico → FC más baja a igual esfuerzo); el lactato sigue siendo lo más preciso a alto nivel.
No se verificó una magnitud concreta del sesgo de FC — solo el mecanismo. `[heuristica —
magnitud no encontrada]`.

---

## 4. La pieza más transferible: normalizar contra el techo de la propia familia (NeWER)

El mismo Desgorces (§1) propone, dentro del mismo paper, el índice **NeWER**: expresa la carga de
una sesión como **% del agotamiento PARA ESA CONSTRUCCIÓN concreta** (no un valor absoluto
comparable entre familias distintas). `[evidencia, certeza moderada — el paper lo valida para SU
protocolo de 5 formatos, no para escaleras de 10 peldaños de coach]`.

Es, literalmente, un dispositivo de **ordenación intra-familia**: no pretende decir "esta sesión
de Z4 es tan dura como aquella de Z6" (pregunta distinta, sin índice publicado que la responda —
ver §6), pero sí encaja de forma natural con el problema real del catálogo: una escalera de 10
peldaños que **comparten volumen-en-zona y familia**, donde lo único que cambia es la forma
(fragmentación/densidad). Normalizar contra el propio techo de la familia (el peldaño más
continuo/denso como referencia de "100 %") es la idea más transferible de toda la búsqueda al
caso concreto del proyecto.

---

## 5. Lo que la MISMA dosis puede esconder: tres lentes, tres órdenes

**Fleckenstein D, et al. (2025).** "Same training impulse, different physiological response."
*Front Sports Act Living* 6:1507957. DOI: 10.3389/fspor.2024.1507957. PMID: 39835194
`[evidencia, verificado]`. n=12 mediofondistas. Comparó `4x3min@95%vVO2max r=3min` contra
`24x30s@100% r=30s` — mismo trabajo total (12 min) y MISMO ratio 1:1. Resultado, midiendo con
tres instrumentos distintos sobre la MISMA pareja de sesiones:

| Lente | Sesión CORTA (24x30s) | Sesión LARGA (4x3min) | Diferencia |
|---|---|---|---|
| Tiempo >90 % VO2max | 201,3±268,4 s | 327,9±146,8 s | LARGA gana (p=0,05) |
| Tiempo >90 % FCmax | 820±249 s | 545±131 s | CORTA gana (p<0,001) |
| Lactato pico | 7,59±2,01 mmol/L | 9,69±1,82 mmol/L | LARGA gana (p<0,001) |
| RPE | sin diferencia | sin diferencia | (p=0,26) |

**Tres lentes distintas dan tres órdenes distintos para el MISMO par de sesiones** — no hay un
único "cuál es más dura" objetivo fuera del instrumento que se elija para medirlo. Coherente con
**Festa L, et al. (2020).** *Front Sports Act Living* 1:70. DOI: 10.3389/fspor.2019.00070
`[evidencia]`: n=38 corredores, TRIMP igualado entre grupos (2464±124 vs 2558±11) con
distribuciones internas distintas → adaptaciones distintas. **Dosis igual no implica efecto
igual**, ni tampoco "más dosis" implica siempre "más duro" bajo cualquier lente.

---

## 6. El ECO de Cejuela (ya en el repo): dosis pura, no dureza — no fusionar sin decidirlo

Verificado **verbatim** en **Cejuela R, Selles-Perez S (2022).** *Front Physiol* 13:835705. DOI:
10.3389/fphys.2022.835705 (pág. 3) `[evidencia, verificado]`: el ECO se define como
`minutos_en_zona × valor_zona(1–50) × factor_disciplina(1,0 correr / 0,75 nadar / 0,5 bici)`. La
expresión "effort densities" aparece en el paper **solo** para justificar el factor de
DISCIPLINA (por qué nadar "cuesta" distinto que correr a igual RPE) — nunca como un término de
densidad intra-sesión. Origen: **Cejuela R, Esteve-Lanao J (2011).** *J Hum Sport Exerc*
6(2):218-232. DOI: 10.4100/jhse.2011.62.03. Capítulo de libro: *Triathlon Medicine*, Springer
2020, pp. 291-316. DOI: 10.1007/978-3-030-22357-1_18.

**El ECO responde "¿cuánta dosis recibió el atleta?" — dureza responde "¿qué tan difícil fue
sostener esa dosis en ESTA forma?".** Son preguntas distintas y el ECO, tal como está definido y
usado en `cejuela.md`, no lleva ningún término de densidad/forma que pueda hacer ese trabajo.
Cualquier fusión de ambas métricas debe ser una decisión explícita del coach, no un accidente de
implementación — precaución ya señalada por el propio informe original.

---

## 7. Regla del 10 % y descargas — la evidencia que las respalda es débil

(Compartido con `monitorizacion-carga-dia-a-dia.md` §2.1, no re-verificado aquí de nuevo salvo
donde se indica; se incluye porque es relevante para cualquier progresión semana-a-semana de la
misma familia de dureza.)

- **Buist I, et al. (2008).** *Am J Sports Med* 36(1):33-39. DOI: 10.1177/0363546507307505
  `[evidencia, verificado por DOI]`. ECA, n=532 corredores novatos: programa graduado 13 semanas
  con regla del 10 % vs estándar 8 semanas — lesiones 20,8 % vs 20,3 %, χ²=0,016, p=0,90. **SIN
  EFECTO.** *(Nota: el PMID de esta cita difiere entre dos observaciones internas de este
  proyecto — se cita solo por DOI, inequívoco en ambas, para no propagar un posible error de
  dígito.)*
- **Nielsen RØ, et al. (2014).** *J Orthop Sports Phys Ther* 44(10):739-747. DOI:
  10.2519/jospt.2014.5164. PMID: 25155475 `[evidencia, verificado]`. n=874 novatos: progresión
  semanal >30 % vs <10 % → HR=1,59 (IC95 % 0,96-2,66), p=0,07. **NO significativo.** El umbral que
  sugiere el propio estudio es 30 %, no 10 %.
- Ambos estudios son en corredores **novatos** — transferencia dudosa a un triatleta entrenado.
- **Bosquet L, et al. (2007).** "Effects of tapering on performance: a meta-analysis." *Med Sci
  Sports Exerc* 39(8):1358-1365. DOI: 10.1249/mss.0b013e31806010e0. PMID: 17762369 `[evidencia,
  verificado]`. Meta-análisis de 27 estudios: taper óptimo ≈ 2 semanas, volumen −41 a −60 %
  exponencial, intensidad y frecuencia MANTENIDAS (TE 0,72±0,36, p<0,001). Es taper de
  competición, no semana de descarga intra-bloque — no debe extrapolarse sin más.
- **No se encontró ninguna literatura** sobre progresar la MISMA sesión semana a semana ("mismo
  entreno, más dosis") — hueco real, sin estudio que lo mida directamente.

---

## 8. Consenso vs. controversia

**Consenso razonablemente sólido:**
- El volumen debe estar en cualquier métrica de carga/dureza — omitirlo es el error que ninguna
  fuente comete (§2.1).
- El descanso debe pesar como variable propia, no como resto pasivo — está en el diseño de TRIMPc
  y en el marco de referencia de HIIT (§2.2).
- Multiplicar dosis por duración TOTAL invierte el orden cuando sube la densidad — demostrado
  directamente, no solo teorizado (Desgorces 2020, §1).
- La relación descanso→estímulo satura; no es lineal sin techo (Seiler & Hetlelid 2005, §2.3;
  confirmado en nado por Raimundo 2022, §3).

**Controversia / huecos genuinos (no zanjados por la literatura):**
- **No existe un índice publicado que ordene por "dificultad" sesiones de la MISMA zona y MISMO
  volumen** — es la pregunta central del brief y la respuesta honesta es que la ciencia no la
  responde; la decisión de CÓMO ponderar densidad/continuidad sigue siendo del coach, informada
  por esta evidencia, no derivada de ella.
- **La regla del 10 % y los ratios de descarga concretos** tienen respaldo débil o nulo en la
  mejor evidencia disponible (§7).
- **Tres instrumentos de medida distintos pueden dar tres órdenes distintos** para el mismo par
  de sesiones (Fleckenstein 2025, §5) — cualquier métrica única es, por construcción, una lente
  entre varias posibles, no LA verdad fisiológica.

---

## 9. Huecos y cautelas

- **Ningún estudio mide directamente "dificultad percibida/fisiológica" de escaleras de 10
  peldaños con volumen-en-zona constante** — el caso de uso exacto del catálogo no tiene
  literatura dedicada; toda la evidencia de arriba es indirecta (protocolos de 3-5 formatos, no
  10 peldaños).
- **Población de la mayoría de estudios**: corredores/ciclistas/nadadores entrenados en
  protocolos agudos (una sola sesión a fallo), no series longitudinales de temporada.
- **Verificación desigual**: Desgorces 2020, Sanders 2017, García-Ramos 2015, Seiler & Hetlelid
  2005, Raimundo 2022, Wakayoshi 1992, Fleckenstein 2025, Festa 2020, Nielsen 2014, Bosquet 2007
  y Cejuela & Selles-Perez 2022 se verificaron por DOI/fetch directo. Buchheit & Laursen 2013 y
  Feijen 2020 se reutilizan de briefs previos ya verificados del proyecto. La cita de Buist 2008
  tiene una discrepancia de PMID entre dos observaciones internas (ver §7) — se cita solo por DOI.
- **No se encontró** literatura sobre progresar la misma sesión semana a semana (§7) ni sobre
  comparar dureza ENTRE zonas distintas (p.ej. "¿un Z4 de dureza 0,6 es tan duro como un Z6 de
  dureza 0,6?") — ambas preguntas quedan fuera del alcance de lo publicado.

---

## 10. Estado del código a fecha de este brief (descriptivo, no prescriptivo)

Esta sección **describe** lo que ya existe; no elige valores ni pesos — esa decisión sigue siendo
del coach.

- `lib/workouts/hardness.ts` mide **densidad** (fracción del tiempo total en zona) y
  **continuidad** (fracción del trabajo en el tramo más largo), ambas en [0,1], combinadas sin
  volumen. Los pesos se contrastan contra el orden que el propio coach dio a 255 escaleras
  reales (`scripts/eval/hardness-validate.ts`) — no se calibran a ojo.
- `lib/workouts/level-volume.ts` (añadido 2026-08-11, "eje C") mide un eje DISTINTO — volumen
  comparado ENTRE niveles de una misma familia (`workout_blocks.level_id`) — precisamente para
  cubrir el hueco de §2.1 (el volumen que la dureza pura no capturaba). Es un eje NUEVO Y
  SEPARADO de `hardness.ts`, no una sustitución.
- Ninguno de los dos módulos implementa hoy el mecanismo de §4 (normalización contra el techo de
  la propia familia, NeWER) ni pondera el descanso como término aparte del trabajo (§2.2) más
  allá de lo que ya captura la densidad. Si se decide dar ese paso, esta es la evidencia que lo
  respalda — la elección de cuándo y cómo sigue siendo del coach.

---

## 11. Referencias

**Hallazgo central (inversión del orden):**
- Desgorces F, et al. (2020). From Iso-Effort to Iso-Performance... *PLoS ONE* 15(8):e0237027.
  DOI: 10.1371/journal.pone.0237027.

**Volumen y descanso como términos de la dosis:**
- Sanders D, et al. (2017). Predicting Fatigue in Elite Cyclists... *Int J Sports Physiol Perform*
  12(5):668-675. DOI: 10.1123/ijspp.2016-0454.
- García-Ramos A, et al. (2015). TRIMPc: adjusted training impulse method for swimming. *Eur J
  Sport Sci* 15(2):85-93. DOI: 10.1080/17461391.2014.922621. PMID: 24942164.
- Buchheit M, Laursen PB (2013). HIIT, Solutions to the Programming Puzzle, Parte I/II. *Sports
  Med* 43(5):313-338 / 43(10):927-954. DOI: 10.1007/s40279-013-0029-x / 10.1007/s40279-013-0066-5.

**Saturación del descanso:**
- Seiler S, Hetlelid KJ (2005). The impact of rest duration on work intensity and RPE. *Med Sci
  Sports Exerc* 37(9):1601-1607. DOI: 10.1249/01.mss.0000177560.18014.d8. PMID: 16177614.

**Natación específico:**
- Raimundo A, et al. (2022). Effect of interval structure on time to exhaustion in trained
  swimmers. *Front Physiol* 13:952818. DOI: 10.3389/fphys.2022.952818.
- Wakayoshi K, et al. (1992). A simple method for determining critical speed... *Eur J Appl
  Physiol* 64:153-157. DOI: 10.1007/BF00717953.
- Feijen S, et al. (2020). Sport-specific monitoring of internal load. *Scand J Med Sci Sports*
  30(11):2037-2043. DOI: 10.1111/sms.13798. PMID: 32767794.

**Múltiples lentes, mismo estímulo:**
- Fleckenstein D, et al. (2025). Same training impulse, different physiological response. *Front
  Sports Act Living* 6:1507957. DOI: 10.3389/fspor.2024.1507957. PMID: 39835194.
- Festa L, et al. (2020). *Front Sports Act Living* 1:70. DOI: 10.3389/fspor.2019.00070.

**ECO de Cejuela (ya en el repo, contraste):**
- Cejuela R, Selles-Perez S (2022). *Front Physiol* 13:835705. DOI: 10.3389/fphys.2022.835705.
- Cejuela R, Esteve-Lanao J (2011). *J Hum Sport Exerc* 6(2):218-232. DOI:
  10.4100/jhse.2011.62.03.
- Triathlon Medicine. Springer (2020), pp. 291-316. DOI: 10.1007/978-3-030-22357-1_18.

**Regla del 10 % y descargas (compartidas con `monitorizacion-carga-dia-a-dia.md` §2.1):**
- Buist I, et al. (2008). *Am J Sports Med* 36(1):33-39. DOI: 10.1177/0363546507307505. *(PMID
  discrepante entre observaciones internas — citar por DOI.)*
- Nielsen RØ, et al. (2014). *J Orthop Sports Phys Ther* 44(10):739-747. DOI:
  10.2519/jospt.2014.5164. PMID: 25155475.
- Bosquet L, et al. (2007). Effects of tapering on performance: a meta-analysis. *Med Sci Sports
  Exerc* 39(8):1358-1365. DOI: 10.1249/mss.0b013e31806010e0. PMID: 17762369.

> **Nota de proceso.** Este brief lo produjo el agente `investigador-cientifico` (2026-08-11) a
> petición del coordinador, para fundamentar el rediseño de la métrica de dureza del motor.
> Búsqueda con verificación por DOI/fetch directo; ninguna fuente fue inventada. La decisión de
> qué hacer con esta evidencia (§10) es del coach — este documento la informa, no la sustituye.
