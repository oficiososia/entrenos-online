# Variar la distribución de intensidad entre bloques — brief de evidencia

**Ámbito:** brief de evidencia. **NO** es una metodología ni sustituye a
[`cejuela.md`](cejuela.md), [`polarized_80_20.md`](polarized_80_20.md),
[`pyramidal.md`](pyramidal.md) ni [`friel.md`](friel.md). Responde a una pregunta que ninguno de
esos docs responde: **¿tiene respaldo cambiar la FORMA de la distribución de un bloque a otro
dentro de la misma temporada, en vez de fijarla para todo el plan?** Y las cuatro preguntas
satélite: qué se sabe de la periodización en bloques, cómo varía la distribución por fase en
atletas reales, si hay literatura sobre entrenadores que mezclan modelos, y qué queda como
decisión estable de una metodología si la forma varía.

> **Naturaleza de este documento.** Misma convención que
> [`cuantificacion-dureza.md`](cuantificacion-dureza.md),
> [`monitorizacion-carga-dia-a-dia.md`](monitorizacion-carga-dia-a-dia.md) y
> [`estructura-sesion-validez.md`](estructura-sesion-validez.md): cada afirmación distingue
> **dato medido** `[evidencia]` de **doctrina de autor** `[doctrina]` de **convención/heurística**
> `[heuristica]` de **inferencia propia** `[inferencia]`. Producido por el agente
> `investigador-cientifico` (2026-08-13) a partir de una frase literal del entrenador:
> *"Me baso en los principios de Cejuela, pero luego las planificaciones no son piramidales
> siempre, van variando."* Ninguna cita fue inventada; todas se recuperaron por fetch directo a
> PubMed/Europe PMC/Crossref/PMC o al PDF del propio artículo. Donde una cifra viene de una
> fuente secundaria y no se pudo confirmar en la primaria, está marcado.

**Población de interés declarada:** age-groupers de triatlón (no élite). Casi toda la evidencia de
este brief es de **otras poblaciones** (corredores y ciclistas entrenados, remeros junior, élite
de resistencia). Cada hallazgo lleva su población explícita; la transferencia se discute en §7.

---

## 0. Resumen ejecutivo (para quien tenga 2 minutos)

| Pregunta | Certeza | Conclusión en una frase |
|---|---|---|
| ¿Está **demostrado** que variar la distribución entre bloques bata a mantenerla fija? | **Muy baja / NO** | No. Existe **un solo** experimento que lo probó de frente (Filipas 2022) y sus propios autores avisan de que casi todas las diferencias significativas quedan **por debajo del cambio mínimo detectable**. No hay réplica. |
| ¿Hay evidencia en contra? | **Moderada** | Sí, dos ensayos limpios y con más n que el positivo: Sylta 2016 (n=63 ciclistas) y Almquist 2022 (n=30 ciclistas) **no** encontraron diferencia al cambiar el orden o la concentración, con carga igualada. |
| ¿Los que ganan **de hecho** varían la forma por fase? | **Alta (descriptivo)** | Sí, y es robusto: 175 distribuciones de 437 atletas de élite (Sperlich 2023) muestran cambios de prep→competición en todos los deportes; los remeros de Guellich 2009 se polarizan al acercarse la competición. Es **descripción de práctica**, no prueba de superioridad. |
| ¿Los entrenadores mezclan modelos en vez de seguir uno? | **Alta** | Sí, es la norma documentada: **94 %** de 117 entrenadores de ciclismo cambian la distribución según la fase (Smith 2026); la estrategia más frecuente es exactamente **piramidal → polarizado** hacia la carrera. |
| Periodización en bloques: ¿funciona? | **Baja** | Efecto pequeño y frágil. El meta-análisis (Mølmen 2019, ya en casa) da SMD 0,40 en VO₂max con **6 estudios** y calidad metodológica media **PEDro 3,7/10**. La revisión de ciclismo (Galán-Rioja 2023) concluye que **no hay evidencia que favorezca ningún modelo** a 8–12 semanas. |
| El "bloque" que se ha probado, ¿es el ATR de Issurin? | **Alta (que NO)** | No. En los estudios positivos el bloque es un **microciclo de 3–11 días con 4–5 sesiones HIT concentradas**, no un mesociclo ATR de 2–4 semanas. Cuando se probó a 4 semanas (Almquist 2022), el efecto desapareció. |
| ¿Cuánto debe durar un bloque para que "cuaje"? | **Muy baja** | No hay respuesta medida. Los efectos residuales de Issurin (30±5 días aeróbico, etc.) son **doctrina**, no un hallazgo replicado; Kiely los ha criticado formalmente dos veces en *Sports Medicine*. |
| ¿Hay algo de esto medido en **triatletas**? | **Muy baja** | Prácticamente nada. Cero triatletas en el meta-análisis de bloques; los dos estudios de TID en triatlón (Neal 2011, Muñoz/Cejuela 2014) son de n=10 y n=9 y **no reportan la distribución fase a fase**. |
| Entonces, ¿su práctica es defendible? | — | Sí, pero **por su propia evidencia, no por la literatura**. Ver §5 y §8. |

---

## 1. La pregunta central: ¿variar bate a no variar?

### 1.1 El único experimento que lo prueba de frente — y su letra pequeña

**Filipas L, Bonato M, Gallo G, Codella R (2022).** "Effects of 16 weeks of pyramidal and polarized
training intensity distributions in well-trained endurance runners." *Scand J Med Sci Sports*
32(3):498-511. DOI: 10.1111/sms.14101. PMID: 34792817. `[evidencia, verificado por fetch]`

Es, hasta donde llega esta búsqueda, **el único ECA publicado que manipula el ORDEN de la
distribución** en vez de compararla como constante.

- **Diseño:** ECA paralelo de 4 brazos, 16 semanas partidas en **dos mesociclos de 8 semanas**.
  Aleatorización 1:1:1:1 por ordenador, con bloqueo ponderado sobre edad, VO₂pico y 5 km basal.
- **Población:** 60 reclutados, **56 completaron**. Corredores **varones** bien entrenados,
  37 ± 6 años, VO₂pico **68 ± 4 ml·kg⁻¹·min⁻¹**, >5 sesiones/semana, >2 años de experiencia,
  compitiendo con regularidad. **No son age-groupers de triatlón: son corredores de nivel alto.**
- **Los cuatro brazos:** PYR-PYR / POL-POL / **PYR→POL** / **POL→PYR**. Carga total **igualada
  por TRIMP** entre grupos — el único factor que cambia es la forma y su orden.

**Resultados (cambio pre-post, % y d de Cohen):**

| Variable | PYR | POL | **PYR→POL** | POL→PYR | Interacción grupo×tiempo |
|---|---|---|---|---|---|
| VO₂pico relativo | +1,3 % (d=0,21) | +2,1 % (d=0,40) | **+3,0 %** (d=0,40) | **+3,0 %** (d=0,47) | p<0,0001; ηp²=0,19 |
| 5 km contrarreloj | −0,6 % (d=0,11) | −1,1 % (d=0,24) | **−1,5 %** (d=0,28) | −0,9 % (d=0,16) | p=0,0001; ηp²=0,22 |
| v @ 4 mmol/L | +0,6 % | +1,2 % | **+1,5 %** | +0,9 % | p<0,0001; ηp²=0,23 |
| v @ 2 mmol/L | +0,6 % | +1,3 % | **+1,7 %** | +0,9 % | p<0,0001; ηp²=0,27 |

Conclusión de los autores: cambiar de piramidal a polarizado tras 8 semanas fue **más eficaz para
maximizar la mejora de rendimiento** que las otras tres formas de periodización, y lo alinean
explícitamente con *"el enfoque tradicional de los atletas de resistencia de élite"*.

> **La letra pequeña, y es grande.** Los propios autores escriben en las limitaciones que **la
> mayoría de los cambios significativos del estudio están por debajo del cambio mínimo detectable
> (SDC)** y quedan dentro de la magnitud del error técnico de medida. En cristiano: la ventaja del
> PYR→POL en 5 km es de **~5 segundos**, y el estudio no puede distinguirla con confianza del
> ruido del propio test. `[evidencia — limitación declarada por los autores]`
>
> Añádase: todos varones, una sola distancia (5 km, muy aeróbica — los autores avisan de que en
> otras distancias el resultado puede ser otro), y el propio índice de polarización no distingue
> subtipos de distribución no polarizada.

**Sin réplica.** La búsqueda de estudios 2023–2026 que repliquen este diseño de secuenciación no
encontró ninguno. `[evidencia negativa de búsqueda]`

### 1.2 Los dos contrapesos — más n, y ambos nulos

**(a) Sylta Ø, Tønnessen E, Hammarström D, Danielsen J, Skovereng K, Ravn T, Rønnestad BR,
Sandbakk Ø, Seiler S (2016).** "The Effect of Different High-Intensity Periodization Models on
Endurance Adaptations." *Med Sci Sports Exerc* 48(11):2165-2174.
DOI: 10.1249/MSS.0000000000001007. PMID: 27300278. `[evidencia, verificado]`

- **n = 63 ciclistas**, 12 semanas, 24 sesiones de intervalos + alto volumen de baja intensidad.
  Tres grupos con **la misma carga total**, distinta progresión: creciente (n=23: 4×16' en sem
  1-4, 4×8' en sem 5-8, 4×4' en sem 9-12), decreciente, y mixta.
  *(El reparto exacto de n de los dos grupos restantes no se pudo confirmar en el abstract.)*
- **Resultado:** los tres grupos mejoraron **5–10 %** en potencia media de 40' a tope, potencia
  pico y VO₂pico. **Ninguna diferencia entre grupos.**
- **Conclusión textual de los autores:** organizar las sesiones de intervalos en un orden
  mesocíclico periodizado concreto, o mezcladas, tiene **poco o ningún efecto** sobre la
  adaptación cuando la carga total es la misma.

**(b) Almquist NW, Eriksen HB, Wilhelmsen M, et al. (2022).** "No Differences Between 12 Weeks of
Block- vs. Traditional-Periodized Training in Performance Adaptations in Trained Cyclists."
*Front Physiol* 13:837634. DOI: 10.3389/fphys.2022.837634. PMID: 35299664.
`[evidencia, verificado]`

- **n = 30 ciclistas entrenados** (26 hombres, 4 mujeres), VO₂pico **58 ± 8 ml·kg⁻¹·min⁻¹** —
  población más cercana a un age-grouper fuerte que la de Filipas. BP n=14 (11 completaron),
  TP n=16 (15 completaron).
- **Diseño:** 12 semanas = 3 mesociclos de 4 semanas, **carga igualada** (mismas sesiones y
  repeticiones totales de HIT y MIT en ambos brazos).
  - **BP (bloques):** sem 1 = 4 MIT · sem 2 = 3 LIT · sem 3 = 4 HIT · sem 4 = recuperación.
  - **TP (tradicional):** HIT/MIT/LIT alternados y repartidos, con incremento cíclico progresivo
    (HIT 4→5→6 repeticiones; MIT 3→4→5), sem 4 = recuperación.
- **Resultado:** **sin diferencia entre grupos** en contrarreloj de 5' (p=0,940) ni de 40'
  (p=0,612). Los dos mejoraron: +9 ± 9 % en CRI de 5' y **+8 ± 9 % en CRI de 40'** (ambos
  p<0,001), +6 ± 7 % Wmax, +10 ± 12 % potencia a 4 mmol/L. VO₂pico sin cambio (p>0,11).
- Sí hubo divergencia **fisiológica** sin traducción en rendimiento: volumen de glóbulos rojos
  +10 ± 16 % más en BP (p=0,029); capilares alrededor de fibras tipo I +20 ± 12 % más en TP
  (p=0,002).
- **Conclusión textual:** los datos **no apoyan** que la periodización en bloques sea superior a
  una periodización tradicional de "buena práctica" con carga cíclica progresiva.

### 1.3 Veredicto de la pregunta central

`[inferencia, explícita]` **No existe evidencia sólida de que variar la forma entre bloques bata a
no variarla.** El estado real es:

- **A favor:** 1 ECA (n=56, corredores varones de nivel alto), con efectos que sus propios autores
  sitúan por debajo del umbral de detección, y sin réplica.
- **En contra / nulo:** 2 ensayos con carga igualada (n=63 y n=30, ciclistas), uno de ellos
  probando exactamente la manipulación de orden.
- **Meta-nivel:** la revisión sistemática de ciclismo (§2.1) concluye literalmente que **no hay
  evidencia disponible que favorezca ningún modelo de periodización** a 8–12 semanas en ciclistas
  entrenados.

Traducido a lo que él preguntó: **variar no está demostrado como mejor, pero tampoco está
demostrado como peor.** Lo que sí está sólidamente documentado es que **variar es lo que hacen
todos** — atletas de élite (§3) y entrenadores (§4). Eso es un argumento de práctica convergente,
no de causalidad, y conviene decirlo con esas palabras. Ver §8 para cómo redactarlo sin
sobrevender.

---

## 2. Periodización en bloques: qué está medido y qué es doctrina

### 2.1 Los dos meta-niveles

**Mølmen KS, Øfsteng SJ, Rønnestad BR (2019).** "Block periodization of endurance training — a
systematic review and meta-analysis." *Open Access J Sports Med* 10:145-160.
DOI: 10.2147/OAJSM.S180408. PMID: 31802956. `[evidencia, ya verificado en el proyecto; aquí se
añade el detalle de su Tabla 1, leída del PDF]`

Ya está en casa el titular (SMD 0,40 en VO₂max con solo 6 estudios agrupados). Lo que **no** estaba
y sí cambia una decisión es lo siguiente:

- 2.905 registros cribados → **20 estudios** en síntesis cualitativa → **solo 6** en meta-análisis
  (los de diseño paralelo BP vs TRAD).
- **VO₂max: SMD 0,40 (IC 95 % 0,02–0,79). Wmax: SMD 0,28 (IC 95 % 0,01–0,54).** Ambos intervalos
  **rozan el cero**.
- **Calidad metodológica media: PEDro 3,7/10** — "baja" según la propia escala que usan.
- Duración media de las 6 intervenciones meta-analizadas: **4,9 ± 4,0 semanas (rango 1–12)**.
- Deportes de los 6: **ciclistas (3), esquiadores de fondo (1), hockey (1), esquiadores alpinos
  (1)**. **Cero triatletas.**
- Los autores definen BP como bloques de **≥1 semana**, lo que mete en el mismo saco el ATR de
  Issurin (mesociclos de 2–4 semanas) y el modelo alternativo de microciclos de ~1 semana, más
  cercano a Verkhoshansky. Son cosas distintas metidas en la misma bolsa.

**Galán-Rioja MÁ, González-Ravé JM, González-Mohíno F, Seiler S (2023).** "Training Periodization,
Intensity Distribution, and Volume in Trained Cyclists: A Systematic Review." *Int J Sports Physiol
Perform* 18(2):112-122. DOI: 10.1123/ijspp.2022-0302. `[evidencia, verificado en PDF]`

- **7 estudios, 161 participantes (solo 10 mujeres)**, 18–41 años, VO₂max 60,8 ± 5,9 ml·kg⁻¹·min⁻¹.
- **Bloques de 1 a 8 semanas** de alta, media o baja intensidad; volumen 8,75–11,68 h/sem en BP
  frente a 7,5–10,76 h/sem en TP. En BP se usaron distribuciones **tanto piramidal como
  polarizada**; en TP, piramidal.
- **Conclusión textual:** *no hay evidencia actualmente disponible que favorezca un modelo de
  periodización concreto durante 8 a 12 semanas en ciclistas de carretera entrenados*; y añaden
  que **pocos estudios han examinado de forma sistemática el impacto estacional** de los distintos
  modelos. Ese segundo inciso es exactamente el hueco de la pregunta 1.

### 2.2 El bloque que funcionó no es el bloque que él imagina

Este es el hallazgo que **sí cambia una decisión de diseño**, y sale de cruzar la Tabla 1 de
Mølmen con los dos ensayos de §1.2. `[inferencia sobre datos verificados]`

El resultado positivo más fuerte de toda la literatura de bloques en resistencia es:

**Rønnestad BR, Hansen J, Ellefsen S (2014).** "Block periodization of high-intensity aerobic
intervals provides superior training effects in trained cyclists." *Scand J Med Sci Sports*
24(1):34-42. DOI: 10.1111/j.1600-0838.2012.01485.x. `[evidencia, verificado por Crossref +
Tabla 1 de Mølmen]`

- **n = 8 (BP) vs 7 (TRAD)** ciclistas entrenados, 12 semanas.
- **BP:** cada cuarta semana = **5 sesiones HIT concentradas en esa semana**, seguidas de 3
  semanas con **1 sesión HIT/semana**. **TRAD:** 2 sesiones HIT/semana durante las 12 semanas.
- **VO₂max: +8,8 ± 5,9 % (BP) vs +3,7 ± 2,9 % (TRAD).** Potencia a 2 mmol/L: +22 ± 14 % vs
  +10 ± 7 % (p=0,054). Tamaños de efecto medios 0,62–1,12 (superioridad moderada de BP).
- **Aviso de tamaño:** n=15 en total. Un efecto grande con n=15 es exactamente el perfil que
  Mølmen luego encoge a SMD 0,40 al agrupar.

Ahora la duración de los "bloques" en el resto de estudios incluidos (leído de la Tabla 1 del PDF
de Mølmen): Breil 2010 (esquí alpino) **3×3 días** con 5 HIT por bloque; Wahl 2013 (triatletas)
**3×3 días** con 4–5 HIT por bloque; Clark 2014 (ciclistas) **1 semana**; Fernández-Fernández 2015
(tenis) **5×2–3 días**; Rønnestad 2016 (esquí de fondo) **semana 1 con 5 HIT**, luego 1-3-1-1;
Rønnestad 2014 (arriba) **1 semana de 5 HIT** dentro de cada mesociclo de 4.

> **Conclusión operativa.** En la literatura de resistencia, el "bloque" que ha producido efectos
> positivos es un **microciclo de 3 a 7 días con 4–5 sesiones HIT concentradas**, seguido de
> semanas de mantenimiento a 1 HIT. **No** es el mesociclo ATR de 2–4 semanas dedicado a una
> cualidad. Y cuando la concentración se llevó a la escala de **4 semanas por cualidad** con carga
> igualada (Almquist 2022), **el efecto desapareció**. `[inferencia, certeza moderada — patrón
> consistente entre estudios, pero nunca contrastado en un ensayo que compare las dos escalas
> directamente]`

Las dos excepciones de mesociclo largo con resultado positivo son **García-Pallarés 2009 y 2010**
(11 y 10 piragüistas): 3 bloques de **5 + 5 + 2 semanas** (VT2 → VO₂max → ritmo de competición).
Son piragüismo, n pequeño, y uno de ellos es cruzado. `[evidencia, de la Tabla 1 de Mølmen —
no verificado contra el original]`

### 2.3 ¿Cuánto debe durar un bloque para que el estímulo cuaje? — no hay respuesta medida

La cifra que circula en todo el material de entrenamiento son los **efectos residuales de
entrenamiento** de Issurin: resistencia aeróbica 30 ± 5 días, fuerza máxima 30 ± 5, resistencia
anaeróbica glucolítica 18 ± 4, resistencia a la fuerza 15 ± 5, velocidad máxima 5 ± 3.

> **Issurin la llama «velocidad máxima (aláctica)»; aquí se cita sin la etiqueta.** No es
> maquillaje: «aláctico» está medido como falso a cualquier duración —tras UN sprint de 6 s
> el lactato muscular ya está en 28,6 mmol/kg de peso seco (**Gaitanos et al. 1993**, *J Appl
> Physiol* 75(2):712-719, n=8, biopsia)— y **Chamari & Padulo (2015)**, *Sports Med Open* 1:9,
> piden decir **«vía de los fosfágenos»**. El residual de 5 ± 3 días es de Issurin y no se
> toca; lo que se retira es el nombre del sistema energético. Ver
> `docs/metodologias/estructura-sesion-validez.md` §3.3.

> **Cautela de cifra, importante.** Esas duraciones **no se pudieron verificar en una fuente
> primaria revisada por pares**. El abstract de Issurin (2010) *Sports Med* 40(3):189-206 **no las
> menciona**; circulan atribuidas a una tabla de Issurin & Lustig (2004) y al libro *Block
> Periodization*. Trátense como **`[doctrina]` de autor, no como dato medido.** Si alguna vez se
> usan como parámetro del motor, márquense como tal (regla del proyecto: los parámetros de
> doctrina son variables, no constantes).

**Issurin VB (2019).** "Biological Background of Block Periodized Endurance Training: A Review."
*Sports Med* 49(1):31-39. DOI: 10.1007/s40279-018-1019-9. PMID: 30411234. `[doctrina + revisión
narrativa]` — es la defensa fisiológica del modelo ATR (homeostasis, estrés-adaptación,
supercompensación; acumulación → transmutación → realización con perfiles endocrinos y moleculares
distintos por bloque).

Y su contraparte formal, **dos veces en la misma revista**:

- **Kiely J (2010).** "Block periodization: new horizon or a false dawn?" *Sports Med*
  40(9):803-805. DOI: 10.2165/11535130-000000000-00000. PMID: 20806489.
- **Kiely J, Pickering C, Halperin I (2019).** "Comment on: 'Biological Background of Block
  Periodized Endurance Training: A Review'." *Sports Med* 49(9):1475-1477.
  DOI: 10.1007/s40279-019-01114-9. PMID: 31054093.

La revisión de ciclismo de Galán-Rioja resume así la crítica: Kiely y colaboradores cuestionan la
**falta de fundamento científico** del modelo de Issurin, señalando *"biological misconceptions"*
arraigadas en la propia terminología de acumulación/transmutación/realización.
`[evidencia — la caracterización procede del texto de Galán-Rioja 2023, leído en PDF; el contenido
íntegro de la carta de Kiely no se pudo recuperar por estar tras muro de pago]`

Esto **encaja con Kiely 2018**, ya verificado en el proyecto: la premisa fundacional de la
periodización no está demostrada. La periodización en bloques no es una excepción a esa crítica:
es uno de sus blancos explícitos.

---

## 3. Cómo cambia la distribución por FASE en atletas reales

Aquí la evidencia **descriptiva es fuerte y el consenso es claro**. Ojo: describe lo que hacen, no
prueba que sea lo que hay que hacer.

### 3.1 La foto grande: 437 atletas de élite, 175 distribuciones

**Sperlich B, Matzka M, Holmberg H-C (2023).** "The proportional distribution of training by elite
endurance athletes at different intensities during different phases of the season." *Front Sports
Act Living* 5:1258585. DOI: 10.3389/fspor.2023.1258585. `[evidencia, verificado]`

Revisión de literatura **no sistemática** de 34 artículos: **175 distribuciones de intensidad de
437 atletas de élite** (371 hombres, 66 mujeres) en ciclismo, remo, carrera, esquí de fondo,
natación, **triatlón**, patinaje de velocidad y biatlón.

**Mediana global (todas las fases):** Z1 **85 %** (RIC 77–90), Z2 **7 %** (4–11), Z3 **6 %** (4–11).

**Preparatorio → competición, por deporte (medias, % del tiempo):**

| Deporte | Fase | Z1 | Z2 | Z3 |
|---|---|---|---|---|
| **Ciclismo** | Preparatorio | 69,8 | 27,0 | 3,2 |
| | Competición | 55,6 | 36,6 | 7,7 |
| **Carrera** | Preparatorio | 82,3 | 11,9 | 5,8 |
| | Competición | 83,3 | 6,3 | 10,4 |
| **Remo** | Preparatorio | 88,7 | 8,5 | 2,8 |
| | Competición | 79,3 | 13,4 | 7,2 |
| **Esquí fondo / biatlón** | Preparatorio | 91,1 | 3,5 | 5,3 |
| | Competición | 88,8 | 2,5 | 10,5 |

**Patrones encontrados:** **51 % piramidal** (n=89), **37 % polarizado** (n=65), **5 % umbral**
(n=8). Es decir: en la foto agregada de la élite, **el piramidal es el patrón más frecuente**, no
el polarizado.

**Cautelas declaradas por los autores, y son duras:** decidieron **no hacer comparaciones
estadísticas** por la heterogeneidad; **el 49 % de las distribuciones son estudios de caso único**;
solo el 15 % de los participantes son mujeres; el método de cuantificación cambia el resultado
hasta en **17,6 puntos de Z1** (meta de sesión vs tiempo en zona por FC); y reconocen que dividir
la temporada en solo dos fases *"puede no haber capturado el ajuste fino de las TID"*. Su
conclusión: la literatura existente **no permite sacar conclusiones generales**.

`[inferencia]` Lo relevante para él: **el patrón del cambio no es el mismo en todos los deportes.**
En carrera y esquí, Z1 se mantiene y lo que sube es Z3 a costa de Z2 → se polariza. En ciclismo y
remo, Z1 **baja** y sube Z2 → se aplana hacia umbral. Un motor que aplique "en la fase específica
se polariza" por igual a las tres disciplinas del triatlón estaría contradiciendo estos datos en
la bici.

### 3.2 El caso limpio: remeros junior de clase mundial

**Guellich A, Seiler S, Emrich E (2009).** "Training methods and intensity distribution of young
world-class rowers." *Int J Sports Physiol Perform* 4(4):448-460. DOI: 10.1123/ijspp.4.4.448.
PMID: 20029096. `[evidencia, verificado]`

- **n = 36 remeros alemanes varones** (31 finalistas internacionales júnior, 5 nacionales),
  19,2 ± 1,4 años, **10,9 ± 1,6 sesiones/semana**, diario de entrenamiento durante **37 semanas**.
- Reparto del tiempo total: **52 % remo, 23 % fuerza, 17 % entrenamiento alternativo, 8 %
  calentamiento**.
- Del remo: **95 % por debajo de 2 mmol/L**, 2 % entre 2 y 4, 3 % por encima de 4.
- **El hallazgo de forma:** énfasis **constante** en el continuo de baja intensidad y una
  **polarización progresiva en el periodo de competición** — dentro de la baja intensidad se
  desplazan a intensidades **aún más bajas**, y a la vez sube el trabajo cerca del VO₂max.
- Los que 3 años después llegaron a éxito sénior tenían *"volúmenes ligeramente mayores en ambos
  márgenes"* de la escala de intensidad.

> **Cautela de cifra.** La cifra concreta *"en las últimas 6 semanas antes del Mundial, Z1+Z3
> suman el 90-95 %"* que circula en revisiones secundarias **NO está en el abstract de la fuente
> primaria** y no se pudo confirmar. Lo verificado es cualitativo: *polarización progresiva en el
> periodo de competición*. No usar la cifra sin ir al texto completo.

### 3.3 Triatlón: el hueco es casi total

Los dos estudios de distribución de intensidad en triatlón que se localizaron **no reportan la
distribución fase a fase**, que es justo lo que haría falta.

**Neal CM, Hunter AM, Galloway SD (2011).** "A 6-month analysis of training-intensity distribution
and physiological adaptation in Ironman triathletes." *J Sports Sci* 29(14):1515-1523.
DOI: 10.1080/02640414.2011.596217. PMID: 21967604. `[evidencia, verificado]`
**n = 10** triatletas de Ironman, 43 ± 3 años, 6 meses en **tres periodos de ~2 meses**. Reparto
global **≈69 % Z1 / 25 % Z2 / 6 % Z3** (zonas por umbrales de lactato). Adaptación fisiológica
**modesta**, tamaños de efecto de pequeños a moderados como mucho; correlaciones débiles entre
volumen y mejora. **No se pudo obtener el desglose por periodo** — el abstract da solo el
agregado.

**Muñoz I, Cejuela R, Seiler S, Larumbe E, Esteve-Lanao J (2014).** "Training-intensity distribution
during an Ironman season: relationship with competition performance." *Int J Sports Physiol Perform*
9(2):332-339. DOI: 10.1123/ijspp.2012-0352. PMID: 23921084. `[evidencia, verificado]`
**n = 9** triatletas, **18 semanas**, todos con la misma periodización, mismo Ironman. **68 ± 14 %
del tiempo en Z1**; la competición se corre mayoritariamente en **Z2 (59 ± 22 %)**. Más tiempo total
y más Z1 se asociaron a **mejor** marca; más Z2 en bici, a **peor**. *(Este estudio ya está citado
en [`z1-base-clasificacion.md`](z1-base-clasificacion.md) como "r = −0,92, Ironman 2014" — es el
mismo. Se recoge aquí solo porque **Cejuela es coautor**, lo que lo hace la fuente de TID en
triatlón más cercana a su ancla doctrinal.)*

Y el retrato más grande de **su población exacta**, que confirma que los age-groupers periodizan
la CARGA aunque no sepamos qué hacen con la FORMA:

**Wells LA, Hoffmann SM, Bruce L, Kremer P, Dwyer DB (2026).** "Training load and intensity in
triathlon: objective differences between sex, age, race distance preference and training phase
across a cohort of 95 age-group triathletes over six months." *Front Sports Act Living* 8:1798702.
DOI: 10.3389/fspor.2026.1798702. `[evidencia, verificado]`

- **n = 95 age-groupers** (77 H, 18 M; 48,0 ± 12,2 años), **34.731 sesiones** agregadas en 2.177
  semanas-atleta, usuarios de TrainingPeaks de 25 países, 6 meses retrospectivos.
- **Carga por fase, frente a la fase General:** Específica **+21 %**, Taper/Carrera/Post **−14 %**,
  Off-season **−38 %** (todas p<0,05). La fase es el factor con **mayor efecto** de todos los
  estudiados (Cohen's f = 0,14 para TSS; F = 20,5; p<0,001) — por encima de sexo, edad y distancia.
- Valores absolutos en fase Específica: **556 min/sem, 166 km/sem, 620 TSS/sem**.
- **Sin efecto de sexo ni de edad** en ninguna métrica de carga.
- **NO reportan desglose por zona de intensidad.** La FC media no se vio afectada por ningún
  factor, y los autores lo señalan como limitación: promediar FC por semana borra las diferencias
  de intensidad. Sesgo de auto-selección (usuarios de TrainingPeaks) y diseño transversal.

`[inferencia]` Lo que sí demuestra este estudio es que **los age-groupers periodizan de verdad**:
la fase de la temporada es el predictor más fuerte de la carga semanal, más que la edad o el sexo.
Lo que **no** hay es el equivalente para la forma de la distribución. Es el hueco número uno.

### 3.4 Lo que dicen los que ganan

**Sandbakk Ø, Tønnessen E, Bucher Sandbakk S, Losnegard T, Seiler S, Haugen T (2025).**
"Best-Practice Training Characteristics Within Olympic Endurance Sports as Described by Norwegian
World-Class Coaches." *Sports Med Open* 11:45. DOI: 10.1186/s40798-025-00848-3.
`[evidencia — descriptivo de práctica experta, verificado]`

**12 entrenadores noruegos**, 8 deportes (fondo, biatlón, remo, esquí de fondo, patinaje, ciclismo
en ruta, natación y **triatlón**), con cerca de **400 medallas** olímpicas/mundiales/europeas
acumuladas. Metodología seria: cuestionario + contraste con **diarios históricos** de atletas
exitosos + entrevistas semiestructuradas de **120–180 minutos** + revisión negociada con los
entrenadores.

**Lo que mantienen fijo:**
- **85–95 %** del entrenamiento total es resistencia aeróbica.
- **80–90 %** de esa resistencia a baja intensidad (Z1–Z2); **10–15 %** de moderada a alta.
- **2–3 "días duros" por semana** con **3–5 sesiones intensivas clave**.
- **Semana de recuperación cada 3–4 semanas** con **25–35 % de reducción de volumen**.

**Lo que cambian:** *"un desplazamiento gradual hacia menor volumen total y más entrenamiento
específico de competición conforme se acerca el periodo competitivo"*; fases tempranas de alto
volumen, fases tardías de menos volumen, más intensidad y más especificidad. Y sobre bloques:
*"algunos bloques de entrenamiento que enfatizan componentes fisiológicos o técnicos concretos se
aplicaron en ciertas partes del año, en algunos deportes"* — es decir, **el bloque como herramienta
puntual, no como arquitectura del plan**.

Esto **converge con Tønnessen 2014** (ya en casa): las sesiones HIT aumentan de la fase general a
la específica y en el peaking lo que sube es la **frecuencia** (40 ± 27 %), no la dosis.

---

## 4. ¿Hay literatura sobre entrenadores que NO siguen un modelo único? — sí, y dice que es la norma

Su descripción —*"todo un poco sin respetar todo del todo"*— tiene nombre en la literatura:
**periodización híbrida** y **programación flexible**. No solo está documentada: es lo mayoritario.

**Smith PA, Berger NJA, Taylor JM (2026).** "A survey exploring the programming practices of cycling
coaches: How are intensity zones and intensity distribution models used?" *Int J Sports Sci Coach*
21(1):64-74. DOI: 10.1177/17479541251362199 (online 29-jul-2025). `[evidencia, verificado por
Crossref + SAGE]` **— es la cita más directamente aplicable a su pregunta 4.**

- **117 entrenadores de ciclismo** (103 H, 14 M), **13,2 ± 7,7 años** de experiencia, ~13 ciclistas
  cada uno. Reino Unido 29,9 %, EE. UU. 12,8 %, Francia 6,8 %, **España 6 %**. El **94,9 %** tiene
  titulación de entrenador o de ciencias del deporte.
- **El 94 % ajusta la distribución de intensidad según la fase de la temporada.**
- **La estrategia más frecuente es pasar de piramidal a polarizado al acercarse la competición** —
  literalmente lo que él describe, y lo mismo que salió mejor en Filipas 2022 y lo mismo que hacen
  los remeros de Guellich 2009 y los U23 de la escuela Cejuela.
- El polarizado fue "el modelo más común en conjunto".
- **Dato incómodo y útil:** los entrenadores **no coinciden** en cómo definir los modelos. Sus
  definiciones medias: polarizado 80,8 ± 4,6 / 3,3 ± 6,1 / 17,4 ± 4,7; **umbral 44,5 ± 16,7 /
  44,0 ± 13,8 / 13,2 ± 7,6**; piramidal 67,5 ± 10,4 / 23,4 ± 8,6 / 9,1 ± 4,0. Las desviaciones del
  modelo umbral (±16,7 puntos en Z1) indican **falta de consenso** sobre qué significa la etiqueta.

**Cano-Cuartero C, López-Hernández A, Rodríguez-Barbero S, González-Ravé JM (2025).** "Swimming
coaches' perceptions and practices on periodization, performance monitoring, and training
management." *Front Sports Act Living* 7:1642020. DOI: 10.3389/fspor.2025.1642020.
`[evidencia, verificado]`

- **18 entrenadores de natación españoles** de nivel nacional y superior.
  *(El desglose por nivel que devolvió la extracción era internamente inconsistente — no se
  reporta aquí.)*
- Modelo declarado: **tradicional 35,3 % · bloques 35,3 % · híbrido/mixto 11,1 % · bloques inverso
  5,6 %**. Es decir, **ningún modelo domina** ni siquiera dentro de un mismo país y deporte.
- **83,3 %** modifica la sesión según mediciones previas; **88,9 %** ajusta las sesiones siguientes
  según el desfase entre lo planeado y lo realizado. Cita de un participante:
  la planificación es esencial pero **rara vez se sigue al pie de la letra**.

**Washif JA, James C, Pagaduan J, Lim J, Lum D, Raja Azidin RMF, Mujika I, Beaven CM (2025).**
"Current Periodization, Testing, and Monitoring Practices of Strength and Conditioning Coaches."
*Int J Sports Physiol Perform* 20(9):1239-1252. DOI: 10.1123/ijspp.2025-0051. PMID: 40681169.
`[evidencia, verificado — pero población de FUERZA, no de resistencia]`

- **58 preparadores físicos**, 25 deportes, 9 países del sudeste y este de Asia.
- **La periodización híbrida (múltiple) se prefirió a un modelo único** para objetivos distintos:
  **39–45 %**. Programación flexible: **43 %**.
- Los ajustes del programa los guían el **feedback del atleta (90 %)**, la observación propia
  (78 %) y la ejecución técnica (74 %).
- **Cautela de transferencia:** es fuerza y acondicionamiento, no resistencia. Sirve para mostrar
  que "híbrido" es un patrón transversal en la práctica profesional, no para inferir nada sobre
  distribución de intensidad en triatlón.

`[inferencia]` **Los cuatro estudios apuntan al mismo sitio:** el modelo único y estable durante
toda la temporada es un artefacto de los libros y de las metodologías codificadas, no una
descripción de la práctica. La práctica documentada es híbrida, y se ajusta sobre la marcha con
información del atleta.

---

## 5. La pregunta de sistema: si la forma varía, ¿qué queda de la metodología?

La literatura **no responde esto de frente** — no hay un paper titulado "qué es invariante en un
método de entrenamiento". Lo que sí hay son dos piezas que, cruzadas, dan una respuesta defendible.

**Pieza 1 — Kiely: lo que distingue a los modelos es superficial.**
**Kiely J (2012).** "Periodization paradigms in the 21st century: evidence-led or tradition-driven?"
*Int J Sports Physiol Perform* 7(3):242-250. DOI: 10.1123/ijspp.7.3.242. PMID: 22356774.
`[evidencia — artículo conceptual, no dato empírico]`
Su tesis: los modelos de planificación **parecen diferir sustancialmente en la superficie**, pero
a un nivel más profundo comparten una herencia cultural común y un conjunto de supuestos
fundacionales que **ya no están científicamente justificados** y cuya influencia sigue
profundamente arraigada. Junto con **Kiely 2018** (ya en casa), forma la crítica de referencia.

`[inferencia]` Si lo que distingue a los modelos es superficial, entonces **la forma de la
distribución es mala candidata a "identidad del método"**. Es el parámetro más visible y el menos
sustentado.

**Pieza 2 — Sandbakk 2025: lo que los mejores entrenadores mantienen fijo es otra cosa.**
Releyendo §3.4 con esta pregunta en la mano, lo que los 12 entrenadores noruegos **no negocian** no
es la forma de la pirámide, sino:

1. **El suelo de baja intensidad** (80–90 % de la resistencia por debajo del umbral).
2. **La proporción de resistencia aeróbica sobre el total** (85–95 %).
3. **La frecuencia de días duros** (2–3/semana, 3–5 sesiones clave).
4. **El ritmo de descarga** (cada 3–4 semanas, −25/35 % de volumen).
5. **La dirección del cambio a lo largo del año** (volumen alto → especificidad, no al revés).

Lo que **sí** se mueve: el reparto exacto Z2/Z3 dentro del 10–15 % de calidad, la presencia o no
de bloques concentrados, y el detalle de cada mesociclo.

Y esto es literalmente lo mismo que ya dice **Cejuela** en casa: *la polarización **emerge** con el
macrociclo, no se impone desde la semana 1*. Su doctrina **ya contempla que la forma cambia**; lo
que le da identidad es la moneda (ECO), el anclaje fisiológico (VT1/VT2), la función de Z1 y el
orden intra-semana (natación primero). Ninguno de esos cinco es un porcentaje de distribución.

> **Respuesta propuesta a su pregunta 5 `[inferencia, explícita — es una posición, no un
> hallazgo]`:** la metodología decide **los invariantes y la dirección**; el bloque decide **la
> forma**. Concretamente, un método queda definido por (a) la moneda con que se mide la carga,
> (b) cómo se anclan las zonas fisiológicamente, (c) el suelo de baja intensidad y la función que
> se le asigna, (d) la frecuencia de días duros y el ritmo de descarga, (e) la dirección del
> macrociclo, y (f) las reglas duras que nunca se rompen (p. ej. la ley del detector, los máximos
> continuos en umbral de [`umbral-natacion-z4.md`](umbral-natacion-z4.md)). El reparto %Z1/%Z2/%Z3
> de un bloque concreto es **salida** del sistema, no entrada — es lo que resulta de aplicar los
> invariantes a la fase, la disciplina y el atleta.
>
> Esto tiene una consecuencia de diseño en el motor: si el reparto es salida y no entrada,
> **almacenar un "modelo de distribución" fijo por metodología es modelar la cosa equivocada**. Lo
> que hay que almacenar por metodología son los invariantes; el reparto se calcula. Esa decisión
> es suya, pero la evidencia de §1 (variar no está demostrado como mejor) y §4 (nadie mantiene la
> forma fija) apunta en esa dirección.

---

## 6. Consenso vs controversia

**Dónde la literatura está de acuerdo:**

- La distribución de intensidad **cambia** entre fases en atletas de élite reales. Descriptivo,
  robusto, múltiples deportes y décadas (Sperlich 2023; Guellich 2009; Tønnessen 2014;
  Sandbakk 2025).
- Los entrenadores **cambian** la distribución por fase, y lo hacen mayoritariamente en el sentido
  piramidal → polarizado hacia la carrera (Smith 2026: 94 %).
- **El volumen de baja intensidad es el invariante.** Mediana de Z1 del 85 % sobre 175
  distribuciones de élite (Sperlich 2023); 80–90 % en la práctica noruega de mejor nivel
  (Sandbakk 2025); 95 % del remo en Guellich 2009; 68–69 % en los dos estudios de triatlón
  (Neal 2011; Muñoz 2014 — más bajo, coherente con lo que ya dice `cejuela.md` sobre triatlón).
- Con **carga total igualada**, las diferencias entre organizaciones son pequeñas o nulas
  (Sylta 2016; Almquist 2022; Galán-Rioja 2023).

**Dónde no lo está:**

- **Si variar bate a no variar.** Un estudio a favor con efectos bajo el umbral de detección
  (Filipas 2022) contra dos nulos con más n (Sylta 2016; Almquist 2022).
- **Si la periodización en bloques es superior.** Meta-análisis con efecto pequeño y calidad baja
  (Mølmen 2019) contra revisión sistemática que no encuentra evidencia a favor de ningún modelo
  (Galán-Rioja 2023) y contra el ensayo nulo del propio grupo noruego (Almquist 2022).
- **Si el fundamento biológico del ATR se sostiene.** Issurin 2019 lo defiende, Kiely lo ha
  refutado formalmente en 2010 y 2019 en la misma revista. La disputa está abierta y publicada.
- **Qué patrón de cambio corresponde a cada deporte.** Sperlich 2023 muestra que carrera y esquí
  se polarizan mientras ciclismo y remo se aplanan hacia umbral. No hay una regla única.

---

## 7. Huecos y cautelas

- **Triatlón, y sobre todo age-group, es el hueco mayor.** Cero triatletas en el meta-análisis de
  bloques. El único estudio de triatlón dentro de Mølmen (Wahl 2013, 8+8 triatletas) compara
  recuperación activa vs pasiva **dentro** de bloques, no bloques vs tradicional. Los dos estudios
  de TID en triatlón son n=10 y n=9 y no dan desglose por fase. El estudio grande de age-groupers
  (Wells 2026, n=95) **no reporta zonas de intensidad**.
- **Sesgo de sexo generalizado.** Filipas 2022: solo hombres. Guellich 2009: solo hombres.
  Sandbakk 2025: los 12 entrenadores son hombres. Sperlich 2023: 15 % de mujeres. Galán-Rioja
  2023: 10 mujeres de 161. No hay base para afirmar nada específico sobre atletas femeninas.
- **El método de cuantificación cambia el resultado.** Sperlich 2023 documenta hasta **17,6 puntos
  de diferencia en Z1** entre "meta de sesión" y "tiempo en zona por FC". Cualquier comparación de
  porcentajes entre estudios (o entre su histórico y un paper) arrastra ese ruido. Conecta
  directamente con lo que ya dice [`cuantificacion-dureza.md`](cuantificacion-dureza.md) sobre
  métricas no intercambiables.
- **Los tamaños de muestra de la literatura positiva de bloques son diminutos**: n=15
  (Rønnestad 2014), n=13+8 (Breil 2010), n=8+8 (Wahl 2013). Los efectos grandes con n<20 son
  precisamente los que encogen al agruparse.
- **Cifras que NO se pudieron verificar y no deben usarse sin ir a la primaria:** (a) las
  duraciones de efectos residuales de Issurin (§2.3); (b) el "90-95 % en las últimas 6 semanas" de
  los remeros de Guellich (§3.2); (c) el desglose por periodo de Neal 2011 (§3.3).
- **No se localizó** ningún estudio que compare directamente **la escala del bloque** (microciclo
  concentrado de 3–7 días vs mesociclo ATR de 2–4 semanas) con carga igualada. Es la pregunta
  experimental más obvia que la literatura no ha hecho.
- **No se localizó** ninguna réplica de Filipas 2022 en 2023–2026.
- **Acceso:** las cartas de Kiely (2010, 2019) están tras muro de pago; se citan por
  DOI/PMID verificados y su contenido se caracteriza a partir del resumen que hace Galán-Rioja
  2023 en el texto completo. La Tabla 1 de Mølmen 2019 se leyó directamente del PDF del artículo.

---

## 8. Frases listas para pegar (verificadas, con la cita puesta)

Redactadas en el tono de los docs de `docs/metodologias/`. **Solo llevan números que están
verificados en este brief.** Si alguna se usa, mantener la cautela que lleva incorporada.

**Para [`cejuela.md`](cejuela.md), sección "Periodización" — respaldar que la forma varía:**

> Que la distribución cambie de fase a fase no es una particularidad de esta escuela: es lo que
> describe la práctica documentada. En una revisión de 175 distribuciones de intensidad de 437
> atletas de élite de ocho deportes de resistencia, la forma cambia de la fase preparatoria a la
> competitiva en todos ellos —aunque no en la misma dirección: carrera y esquí de fondo se
> polarizan (Z3 sube del 5,8 % al 10,4 % y del 5,3 % al 10,5 % del tiempo), mientras ciclismo y
> remo bajan Z1 y suben Z2 (Sperlich et al., 2023, *Front Sports Act Living* 5:1258585). Los
> propios autores avisan de que no hicieron comparaciones estadísticas y de que el 49 % de las
> distribuciones son estudios de caso único: es descripción de práctica, no prueba de superioridad.

**Para [`pyramidal.md`](pyramidal.md), sección "Patrón de carga y recuperación" — corregir la
escala del bloque:**

> El principio de bloques de Issurin describe mesociclos de 2–4 semanas concentrados en una
> cualidad. Conviene distinguirlo de lo que se ha medido: en la literatura de resistencia, los
> bloques que han producido efectos positivos son **microciclos de 3 a 7 días con 4–5 sesiones de
> alta intensidad concentradas**, seguidos de semanas de mantenimiento a una sesión intensa —así
> es el diseño de Rønnestad et al. (2014, *Scand J Med Sci Sports* 24(1):34-42), donde el VO₂max
> subió 8,8 ± 5,9 % frente a 3,7 ± 2,9 % con dos sesiones intensas semanales repartidas, con n=8
> vs 7. Cuando la concentración se llevó a la escala de cuatro semanas por cualidad con carga
> igualada, el efecto desapareció (Almquist et al., 2022, *Front Physiol* 13:837634; n=30, sin
> diferencia en contrarreloj de 40 min, p=0,612).

**Para un doc nuevo o para el visor de metodologías — la honestidad sobre variar:**

> Variar la forma de la distribución entre bloques **no está demostrado** como superior a
> mantenerla fija. El único ensayo que lo probó de frente (Filipas et al., 2022, *Scand J Med Sci
> Sports* 32(3):498-511; n=56 corredores varones bien entrenados, 16 semanas, carga igualada por
> TRIMP) encontró que pasar de piramidal a polarizado tras 8 semanas dio la mayor mejora en 5 km
> (−1,5 % frente a −0,6 % del piramidal fijo), pero sus propios autores advierten de que casi
> todos los cambios significativos quedan **por debajo del cambio mínimo detectable**. Dos ensayos
> con más participantes y carga igualada no encontraron diferencia alguna al cambiar el orden
> (Sylta et al., 2016, *Med Sci Sports Exerc* 48(11):2165-2174; n=63) ni la concentración
> (Almquist et al., 2022; n=30).

**Para justificar la práctica sin sobrevenderla:**

> Lo que sí está bien documentado es que variar es lo que se hace. En una encuesta a 117
> entrenadores de ciclismo con 13,2 ± 7,7 años de experiencia, el **94 % ajusta la distribución de
> intensidad según la fase de la temporada**, y la estrategia más frecuente es exactamente pasar
> de piramidal a polarizado al acercarse la competición (Smith, Berger & Taylor, 2026, *Int J
> Sports Sci Coach* 21(1):64-74). En natación, 18 entrenadores españoles se reparten casi a partes
> iguales entre periodización tradicional (35,3 %) y en bloques (35,3 %), con un 11,1 % que declara
> un modelo híbrido (Cano-Cuartero et al., 2025, *Front Sports Act Living* 7:1642020). El modelo
> único y estable toda la temporada es un artefacto de los libros, no una descripción de la
> práctica.

---

## 9. Qué NO fija este documento

Siguiendo la regla del proyecto (los parámetros de doctrina son variables del entrenador, no
constantes que yo recalibre), este brief **no propone**: cuántos bloques tiene un macrociclo, qué
duración tiene cada uno, qué reparto %Z1/%Z2/%Z3 corresponde a cada fase, ni en qué orden van. La
evidencia de §1 dice explícitamente que la literatura no puede fijar esos valores por él —
y de §4, que ningún entrenador documentado los tiene fijos. Son decisiones suyas, y **dos años de
prescripciones propias con resultados observados son una base de decisión más específica para sus
age-groupers que cualquiera de los estudios citados aquí**, todos ellos en otras poblaciones.

---

## 10. Búsquedas que subirían la confianza

Si se quiere profundizar, en orden de rendimiento esperado:

1. **Texto completo de Neal 2011** (*J Sports Sci* 29(14):1515-1523) para extraer el desglose de
   distribución **por cada uno de los tres periodos** de 2 meses. Es el dato de triatlón fase-a-fase
   más cercano que existe y solo falta el full-text.
2. **Texto completo de Guellich 2009** para confirmar o descartar la cifra del 90-95 % en las
   últimas semanas antes del Mundial.
3. **Sellés-Pérez et al. 2024** (triatletas U23, ya citado en `cejuela.md` por los bloques ATR):
   comprobar si reporta distribución por bloque, lo que daría el dato ATR-en-triatlón que falta.
4. **Búsqueda dirigida a natación por fase** — es la disciplina con la literatura de TID más débil
   (ya señalado en `cejuela.md` §Natación) y donde su grieta de calentamientos y de Z4 ya está
   abierta.
5. **Alerta bibliográfica sobre réplicas de Filipas 2022.** Si aparece una réplica con n mayor,
   cambia el veredicto de §1.3 en cualquiera de las dos direcciones.
6. **Scholar Gateway / NotebookLM**: no estaban disponibles en esta sesión (no hay
   `.claude/knowledge-bases.json` en el repo y el MCP académico no estaba cargado). Con acceso a
   texto completo, los puntos 1-3 se cierran en una pasada.

---

## 11. Referencias

**La pregunta central — secuenciación de la distribución:**
- Filipas L, Bonato M, Gallo G, Codella R (2022). Effects of 16 weeks of pyramidal and polarized
  training intensity distributions in well-trained endurance runners. *Scand J Med Sci Sports*
  32(3):498-511. DOI: 10.1111/sms.14101. PMID: 34792817.
- Sylta Ø, Tønnessen E, Hammarström D, Danielsen J, Skovereng K, Ravn T, Rønnestad BR, Sandbakk Ø,
  Seiler S (2016). The Effect of Different High-Intensity Periodization Models on Endurance
  Adaptations. *Med Sci Sports Exerc* 48(11):2165-2174. DOI: 10.1249/MSS.0000000000001007.
  PMID: 27300278.
- Almquist NW, Eriksen HB, Wilhelmsen M, et al. (2022). No Differences Between 12 Weeks of Block-
  vs. Traditional-Periodized Training in Performance Adaptations in Trained Cyclists. *Front
  Physiol* 13:837634. DOI: 10.3389/fphys.2022.837634. PMID: 35299664.

**Periodización en bloques — síntesis y ensayos:**
- Mølmen KS, Øfsteng SJ, Rønnestad BR (2019). Block periodization of endurance training — a
  systematic review and meta-analysis. *Open Access J Sports Med* 10:145-160.
  DOI: 10.2147/OAJSM.S180408. PMID: 31802956.
- Galán-Rioja MÁ, González-Ravé JM, González-Mohíno F, Seiler S (2023). Training Periodization,
  Intensity Distribution, and Volume in Trained Cyclists: A Systematic Review. *Int J Sports
  Physiol Perform* 18(2):112-122. DOI: 10.1123/ijspp.2022-0302.
- Rønnestad BR, Hansen J, Ellefsen S (2014). Block periodization of high-intensity aerobic
  intervals provides superior training effects in trained cyclists. *Scand J Med Sci Sports*
  24(1):34-42. DOI: 10.1111/j.1600-0838.2012.01485.x.

**El debate doctrinal sobre bloques:**
- Issurin VB (2010). New horizons for the methodology and physiology of training periodization.
  *Sports Med* 40(3):189-206. DOI: 10.2165/11319770-000000000-00000. PMID: 20199119.
- Issurin VB (2019). Biological Background of Block Periodized Endurance Training: A Review.
  *Sports Med* 49(1):31-39. DOI: 10.1007/s40279-018-1019-9. PMID: 30411234.
- Kiely J (2010). Block periodization: new horizon or a false dawn? *Sports Med* 40(9):803-805.
  DOI: 10.2165/11535130-000000000-00000. PMID: 20806489.
- Kiely J, Pickering C, Halperin I (2019). Comment on: "Biological Background of Block Periodized
  Endurance Training: A Review". *Sports Med* 49(9):1475-1477. DOI: 10.1007/s40279-019-01114-9.
  PMID: 31054093.
- Kiely J (2012). Periodization paradigms in the 21st century: evidence-led or tradition-driven?
  *Int J Sports Physiol Perform* 7(3):242-250. DOI: 10.1123/ijspp.7.3.242. PMID: 22356774.

**Descriptivo por fase en atletas reales:**
- Sperlich B, Matzka M, Holmberg H-C (2023). The proportional distribution of training by elite
  endurance athletes at different intensities during different phases of the season. *Front Sports
  Act Living* 5:1258585. DOI: 10.3389/fspor.2023.1258585.
- Guellich A, Seiler S, Emrich E (2009). Training methods and intensity distribution of young
  world-class rowers. *Int J Sports Physiol Perform* 4(4):448-460. DOI: 10.1123/ijspp.4.4.448.
  PMID: 20029096.
- Sandbakk Ø, Tønnessen E, Bucher Sandbakk S, Losnegard T, Seiler S, Haugen T (2025). Best-Practice
  Training Characteristics Within Olympic Endurance Sports as Described by Norwegian World-Class
  Coaches. *Sports Med Open* 11:45. DOI: 10.1186/s40798-025-00848-3.

**Triatlón:**
- Neal CM, Hunter AM, Galloway SD (2011). A 6-month analysis of training-intensity distribution and
  physiological adaptation in Ironman triathletes. *J Sports Sci* 29(14):1515-1523.
  DOI: 10.1080/02640414.2011.596217. PMID: 21967604.
- Muñoz I, Cejuela R, Seiler S, Larumbe E, Esteve-Lanao J (2014). Training-intensity distribution
  during an Ironman season: relationship with competition performance. *Int J Sports Physiol
  Perform* 9(2):332-339. DOI: 10.1123/ijspp.2012-0352. PMID: 23921084.
- Wells LA, Hoffmann SM, Bruce L, Kremer P, Dwyer DB (2026). Training load and intensity in
  triathlon: objective differences between sex, age, race distance preference and training phase
  across a cohort of 95 age-group triathletes over six months. *Front Sports Act Living* 8:1798702.
  DOI: 10.3389/fspor.2026.1798702.

**Práctica ecléctica de los entrenadores:**
- Smith PA, Berger NJA, Taylor JM (2026). A survey exploring the programming practices of cycling
  coaches: How are intensity zones and intensity distribution models used? *Int J Sports Sci Coach*
  21(1):64-74. DOI: 10.1177/17479541251362199.
- Cano-Cuartero C, López-Hernández A, Rodríguez-Barbero S, González-Ravé JM (2025). Swimming
  coaches' perceptions and practices on periodization, performance monitoring, and training
  management. *Front Sports Act Living* 7:1642020. DOI: 10.3389/fspor.2025.1642020.
- Washif JA, James C, Pagaduan J, Lim J, Lum D, Raja Azidin RMF, Mujika I, Beaven CM (2025).
  Current Periodization, Testing, and Monitoring Practices of Strength and Conditioning Coaches.
  *Int J Sports Physiol Perform* 20(9):1239-1252. DOI: 10.1123/ijspp.2025-0051. PMID: 40681169.

**Contexto / revisión narrativa (usar con cautela, no es fuente primaria):**
- Sun Q, Yu Y, Cui J, Lin S, Wang X, Zhou T (2025). Recent advances in training intensity
  distribution theory for cyclic endurance sports: theoretical foundations, model comparisons, and
  periodization characteristics. *Front Physiol* 16:1657892. DOI: 10.3389/fphys.2025.1657892.
  *(Revisión narrativa sin protocolo preregistrado ni evaluación formal de riesgo de sesgo, según
  reconocen los propios autores. Se usó solo para localizar fuentes primarias; todos los datos
  citados en este brief proceden de las primarias.)*

**Ya verificados en el proyecto y referenciados aquí sin repetir su detalle:**
- Rosenblat 2025 (meta-análisis IPD polarizado vs piramidal, 348 participantes — el nivel modera).
- Tønnessen 2014 (11 medallistas; en el peaking sube la frecuencia de HIT 40 ± 27 %, no la dosis).
- Kiely 2018 (*Sports Med*: la premisa fundacional de la periodización no está demostrada).
- Cejuela (la polarización emerge con el macrociclo, no se impone) — ver
  [`cejuela.md`](cejuela.md).

> **Nota de proceso.** Brief producido por el agente `investigador-cientifico` (2026-08-13) a
> petición del coordinador, para responder a una afirmación del entrenador sobre su propia
> práctica. Estrategia de búsqueda: términos en inglés sobre *periodization of training intensity
> distribution*, *block periodization endurance*, *sequencing pyramidal polarized*, *coaches survey
> periodization practices*, *training intensity distribution by season phase*, más búsquedas
> dirigidas a triatlón y age-group. Verificación por fetch directo a PMC, Europe PMC (REST),
> Crossref y a los PDF de Mølmen 2019 y Galán-Rioja 2023. Ninguna fuente fue inventada; las tres
> cifras que no se pudieron confirmar en primaria están marcadas como tales en §7. El veredicto
> honesto es el de §1.3: **no hay evidencia de que variar bata a no variar**, y eso es un resultado
> útil, no un fracaso de la búsqueda.
