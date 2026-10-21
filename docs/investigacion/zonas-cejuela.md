# Zonas de entrenamiento de Cejuela: lo que dicen las fuentes y propuesta para `zone_definitions`

> Brief de evidencia, 21-oct-2026. No se ha tocado código ni BD. Cada cifra lleva su
> fuente. Las etiquetas son **[PUBLICADO]**: está escrito en una fuente de Cejuela o de su
> grupo; **[CALCULADO]**: es aritmética mía sobre datos medidos que esas fuentes publican;
> **[INTERPOLADO]**: es una decisión de diseño mía y no viene de ninguna fuente.

## 0. Resumen en seis líneas

1. **Las 8 zonas de Cejuela son públicas** y coinciden una a una con nuestras Z1-Z8. Z2 = umbral
   aeróbico (VT1), Z4 = umbral anaeróbico (VT2), Z6 = VO2max (PAM o VAM). Z1, Z3, Z5, Z7 y Z8 son
   las zonas que van de un hito al siguiente o quedan por fuera. Esto confirma lo que dice el
   entrenador: **Z2, Z4 y Z6 son los hitos**.
2. Cejuela **no define las zonas de carrera y bici como % del umbral**. Las saca de cada atleta
   con una prueba de gases: un rango de FC y otro de potencia o velocidad alrededor de VT1, VT2 y
   VO2max. **No he encontrado el «Z4 de carrera = 98-102 %» en ninguna fuente accesible**, así que
   queda sin verificar. Es coherente con el modelo (Z4 es una zona estrecha centrada en VT2), pero
   la cifra no está publicada en ningún sitio que haya podido leer.
3. **Natación sí tiene tabla en %**. Es un % del TIEMPO por 100 m del test de 800 m (Z4 = 100 %),
   y está publicada en la tesis que dirigió Cejuela. Pasada a % de velocidad: Z2 = 0,833 y
   Z6 = 1,25.
4. Dónde caen los hitos en sus atletas, medido y en % de VT2. Carrera: VT1 ≈ 0,80-0,90 y
   vVO2max ≈ 1,06-1,18. Bici: VT1 ≈ 0,66-0,79 y PAM ≈ 1,21-1,32. Natación por lactato:
   LT1 ≈ 0,92-0,95 y velocidad máxima aeróbica ≈ 1,05-1,07.
5. **La tabla de puntos ECO también es pública**: Z1-Z8 = 1, 2, 3, 4, 6, 9, 15, 50. El repo dice
   que no lo es, y el motor usa otra escala (1, 2, 4, 8, 12, 20, 30, 45). Ver §5.
6. «VT1 = techo de Z2, VT2 = techo de Z4» **no cuadra con la fuente**. En Cejuela, VT1 está
   DENTRO de Z2 (la zona *es* el umbral) y VT2 DENTRO de Z4. El techo de Z2 es donde empieza
   «entre umbrales» (Z3).

---

## 1. Pregunta y contexto

- **Pregunta.** Los bordes de las zonas de la metodología Cejuela (Universidad de Alicante,
  escala ECO con Esteve-Lanao) en carrera, bici y natación, como % del umbral (velocidad o
  potencia) y % de FC si los da. Hay que comprobar el «Z4 carrera = 98-102 %», mapearlo a las
  Z1-Z8 de la app y situar VT1 y VO2max.
- **Población de las fuentes.** Triatletas españoles entrenados por Cejuela o su grupo: uno de
  clase mundial (Tokio 2020), tres U23 élite femeninas y triatletas populares de media
  distancia (n=13-15). Ninguna fuente es de corredores o ciclistas puros.
- **Cómo guarda la app las zonas.** Carrera y natación como fracción de la VELOCIDAD de umbral,
  bici como fracción de la potencia de umbral. Hoy los tres deportes tienen la misma tabla
  (consultada en `zone_definitions` el 21-oct):

| Zona | Etiqueta | pct_low | pct_high |
|---|---|---|---|
| Z1 | Recuperación | 0,600 | 0,750 |
| Z2 | Aeróbico base | 0,750 | 0,850 |
| Z3 | Tempo | 0,850 | 0,940 |
| Z4 | Umbral | 0,940 | 1,050 |
| Z5 | Sobre-umbral | 1,050 | 1,120 |
| Z6 | VO2max | 1,120 | 1,200 |
| Z7 | Anaeróbico | 1,200 | 1,350 |
| Z8 | Neuromuscular | 1,350 | 1,600 |

**Búsquedas hechas** (se pueden repetir): el PDF del paper ECO 2011 en Redalyc, el texto
completo en Europe PMC de PMC9065268 (Tokio), PMC10892950 (U23), PMC6714369 (Half 2019) y
PMC13229765 (2026), JSSM 2019 (texto completo), la tesis de Sellés-Pérez 2017 (RUA, API
DSpace), y WebSearch en castellano e inglés («Cejuela zonas % umbral», «98 % 102 %»,
«eight training zones», AIYM y Esteve-Lanao). **Sin acceso:** el capítulo de Springer de 2020
(*Triathlon Medicine*), el artículo de SJMSS 2023, su libro y la app AIYM.

---

## 2. Las 8 zonas de Cejuela (mapeo directo con Z1-Z8 de la app)

**[PUBLICADO]** Cejuela-Anta & Esteve-Lanao (2011), Tabla 2 («Zones and Zone Scores leading to
rough Objective Load Equivalents»). Leída en el PDF original:

| Zona Cejuela = Z app | Carrera | Bici | Natación | Puntos ECO por minuto |
|---|---|---|---|---|
| **Z1** | < umbral aeróbico («Ext. Training») | < umbral aeróbico | A0 | 1 |
| **Z2** (hito) | **umbral aeróbico (VT1)** | umbral aeróbico | A1 | 2 |
| **Z3** | entre umbrales («Moderate») | entre umbrales | A2 | 3 |
| **Z4** (hito) | **umbral anaeróbico (VT2)** | umbral anaeróbico | umbral anaeróbico | 4 |
| **Z5** | > umbral anaeróbico (de VT2 a PAM/VAM) | > umbral anaeróbico | > umbral anaeróbico | 6 |
| **Z6** (hito) | **VAM** (velocidad aeróbica máxima) | **PAM** (potencia aeróbica máxima) | A3 | 9 |
| **Z7** | capacidad láctica | capacidad láctica | capacidad láctica | 15 |
| **Z8** | potencia láctica (glucolítica) | potencia láctica | potencia láctica | 50 |

Factores por deporte: carrera 1,0 · natación 0,75 · bici 0,5. Recargo de transición en el
segundo segmento: +0,10 (bici) y +0,15 (carrera) (misma fuente, Tabla 3). Esto confirma el
recargo, que el repo tenía marcado como «a confirmar».

**Qué más dice la fuente**
- Las zonas deben ser *«narrow enough to allow us to weight transition across them»*
  (Cejuela & Esteve-Lanao 2011). El modelo **descarta a propósito** el modelo de 3 fases y
  añade zonas «en el umbral».
- **[PUBLICADO]** En la tesis de Sellés-Pérez (2017, dirigida por Cejuela), Tabla 11, adaptada
  de Esteve-Lanao, Cejuela & Luarca, en Naclerio 2010. Da el tiempo límite y el tiempo de una
  sesión en cada zona:

| Zona | Hito | Tiempo límite | Tiempo neto en una sesión |
|---|---|---|---|
| Z1 | < VT1 | 6 h | 1-6 h |
| Z2 | VT1 | — | 1-4,5 h |
| Z3 | VT1-VT2 | — | 1-3 h |
| Z4 | VT2 | 60 min | 30-60 min |
| Z5 | > VT2 | — | 15-35 min |
| Z6 | VAM (VO2max) | 6 min | 6-15 min |
| Z7 | capacidad láctica | 60 s | 8-15 min |
| Z8 | potencia láctica | — | 3-4 min |

- **[PUBLICADO]** RPE por zona (misma tesis, Tabla 22): Z1 1-2 · Z2 3-4 · Z3 5-6 · **Z4 7** ·
  Z5 8-9 · **Z6 10**.
- **[PUBLICADO]** En carrera y bici, *«la zona 6 se corresponde con la FC máxima obtenida…
  con la potencia máxima alcanzada en el test en ciclismo (PAM) y con la velocidad máxima
  alcanzada en el test de carrera (VAM)»* (misma tesis, §3.5).
- **[PUBLICADO]** Cómo se calculan las zonas en sus estudios: *«a range of HR and power or
  velocity for each training zone was established»* a partir de VT1, VT2 y VO2max medidos con
  gases (Cejuela & Sellés-Pérez 2022). La FC y el RPE controlan Z1-Z2, y la velocidad o la
  potencia controlan Z3-Z8 (Cejuela, Arévalo-Chico & Sellés-Pérez 2026). **Ninguna de estas
  fuentes publica bordes en % del umbral para carrera ni bici.**

**Certeza: Alta** para la estructura (8 zonas, qué hito marca cada una y los puntos ECO): es la
fuente primaria y la aplican igual todos los estudios posteriores del grupo. **No hay datos**
para los bordes en % de carrera y bici.

---

## 3. Dónde caen los hitos, en % de VT2 (= umbral = 1,00)

Cejuela no los da como regla. Salen de dividir los valores medidos que publican sus estudios
**[CALCULADO]**. Cada par es test 1 y test 2.

### Carrera (velocidad)
| Atleta o grupo | vVT1 / vVT2 | vVO2max / vVT2 | Fuente |
|---|---|---|---|
| Clase mundial (Tokio) | 0,814 · 0,802 | 1,062 · 1,119 | Cejuela & Sellés-Pérez 2022, Tabla 3 |
| U23 A / B / C | 0,881·0,853 / 0,897·0,864 / 0,878·0,850 | 1,139·1,110 / 1,166·1,156 / 1,182·1,150 | Sellés-Pérez et al. 2024, Tabla 1 |
| Populares POL / THR (medias) | 0,889·0,888 / 0,890·0,891 | 1,149·1,117 / 1,130·1,114 | Tesis de Sellés-Pérez 2017, Tabla 28 |
| **Rango (mediana)** | **0,80-0,90 (0,88)** | **1,06-1,18 (1,135)** | |

### Bici (potencia)
| Atleta o grupo | P VT1 / P VT2 | PAM / P VT2 | Fuente |
|---|---|---|---|
| Clase mundial (Tokio) | 0,658 · 0,691 | 1,315 · 1,222 | Cejuela & Sellés-Pérez 2022 |
| U23 A / B / C | 0,775·0,791 / 0,729·0,750 / 0,696·0,760 | 1,300·1,302 / 1,208·1,212 / 1,261·1,260 | Sellés-Pérez et al. 2024 |
| Populares POL (medias) | 0,759 · 0,790 | 1,261 · 1,249 | Tesis de Sellés-Pérez 2017, Tabla 26 |
| **Rango (mediana)** | **0,66-0,79 (0,755)** | **1,21-1,32 (1,26)** | |

### Natación (velocidad, umbrales de lactato)
| Atleta o grupo | v LT1 / v LT2 | v máx. aeróbica / v LT2 | Fuente |
|---|---|---|---|
| Clase mundial (Tokio) | 0,940 · 0,940 | 1,047 · 1,066 | Cejuela & Sellés-Pérez 2022 |
| U23 A / B / C | 0,953·0,947 / 0,928·0,915 / 0,953·0,925 | 1,070·1,053 / 1,080·1,069 / 1,102·1,075 (*) | Sellés-Pérez et al. 2024 |
| **Rango (mediana)** | **0,92-0,95 (0,94)** | **1,05-1,10 (1,07)** | |

(*) En las U23 es la velocidad de la última repetición del 7×200, no una velocidad máxima
aeróbica en sentido estricto.

**FC.** Cejuela no publica un % de FC por zona: cada atleta tiene su rango de FC medido. Como
ejemplo **[CALCULADO]** con el atleta de Tokio, la FC en VT1 es el 88 % de la FC en VT2 en
carrera (152/172), el 82-83 % en bici (140/170 y 140/168) y el 91 % en natación (155/170). La
FC en VT2 es ≈ 90-91 % de la FC máxima en carrera y bici. Es un único atleta: **no sirve como
regla**.

**Lo que hay que tener en cuenta**
- **No transfiere entre deportes.** En bici VT1 está mucho más abajo en % de VT2 (≈ 0,75) que en
  carrera (≈ 0,88) o natación (≈ 0,94). Una sola tabla para los tres deportes, que es lo que
  hay hoy, no refleja ninguna fuente.
- n pequeño (1 + 3 élite y 13-15 populares), todos triatletas. **Certeza: Moderada** para el
  orden de magnitud y Baja para un valor exacto.

---

## 4. Natación: su tabla en % (y la diferencia entre % de tiempo y % de velocidad)

**[PUBLICADO]** Tesis de Sellés-Pérez (2017, dirigida por Cejuela), §3.5, Tabla 21 «Cálculo de
las zonas de natación por ritmo». *«Se calculó el tiempo parcial medio por cada 100 metros [del
test de 800], considerándose este resultado como el ritmo del deportista en la zona 4»*. El %
es **de TIEMPO por 100 m** sobre ese ritmo. Paso a % de velocidad con v = 1/t **[CALCULADO]**:

| Zona | % de tiempo /100 (fuente) | **% de velocidad** |
|---|---|---|
| Z1 | 125 % | 0,800 |
| Z2 | 120 % | 0,833 |
| Z3 | 110 % | 0,909 |
| Z4 | 100 % | 1,000 |
| Z5 | 90 % | 1,111 |
| Z6 | 80 % | 1,250 |
| Z7 | 75 % | 1,333 |
| Z8 | 70 % | 1,429 |

Son **valores puntuales** (uno por zona), no bandas. Lo confirma un artículo revisado por pares
(Sellés-Pérez, Fernández-Sáez & Cejuela 2019, JSSM): el ritmo medio por 100 del 800 m se
considera *«the pace associated with VT2»* y *«120% of that medium pace… the pace associated
with VT1»*. Por tanto **en natación VT1 = 0,833 de la velocidad de umbral y es Z2**.

**Lo que hay que tener en cuenta**
- **Las dos fuentes no cuadran.** La regla del 120 % pone VT1 en 0,833, pero el lactato medido
  en sus propios élite lo pone en 0,92-0,95 (§3). Y su Z6 (1,25) queda muy por encima de la
  velocidad máxima aeróbica medida (≈ 1,05-1,10). La tabla es una regla práctica para
  populares de 25 m. Los élite tienen la curva más comprimida.
- **El ancla es distinta.** Su Z4 = 100 % es el ritmo del T800, no el CSS. Si la app guarda en
  natación un umbral que no es el T800, estos % no se pueden aplicar tal cual.
- **% de tiempo frente a % de velocidad.** Cerca del 100 % casi coinciden (102 % de tiempo =
  0,980 de velocidad). A partir de ±10 % se separan: 120 % de tiempo = 0,833 de velocidad, no
  0,80. **No hay que copiar los % de tiempo como pct_low/pct_high.**

---

## 5. Lo que esto corrige en el repo (solo lo digo; no he tocado nada)

1. `docs/metodologias/cejuela.md` (líneas 8 y 112-115) y
   `docs/specs/copiloto-individualizacion/cejuela-doctrina.md` (líneas 82-87) dicen que la tabla
   de valores por zona «NO se publica en abierto». **Es falso: está en la Tabla 2 del paper de
   2011.** Los valores reales son **1, 2, 3, 4, 6, 9, 15, 50**. Los del motor
   (`lib/planning/zone-distribution.ts`) son 1, 2, 4, 8, 12, 20, 30, 45. Coinciden en Z1-Z2, el
   motor duplica el peso de Z3-Z6 respecto a Cejuela, y Z8 se queda corta (45 frente a 50).
   Afecta a todos los ECO que calcula el motor.
2. «VT1 = techo de Z2, VT2 = techo de Z4» (`cejuela-doctrina.md` §2.1 y la memoria). En la
   fuente, VT1 está **dentro** de Z2 y VT2 **dentro** de Z4. Hoy el Z4 de la app (0,94-1,05)
   tiene el umbral más o menos en el centro, así que en la práctica cuadra mejor con Cejuela
   que la frase. Lo que falla es la frase. Ojo con lo que se deriva de ella: si Z2 rodea VT1,
   la parte alta de Z2 ya queda por encima de VT1, y «macro-Z1 = Z1+Z2» es una aproximación.
3. El recargo de transición (+0,10 / +0,15) queda **confirmado** con la Tabla 3 de 2011.

---

## 6. Propuesta para `zone_definitions` (8 zonas por deporte, sin huecos ni solapes)

Método, siguiendo la indicación del entrenador:

- Primero se fijan los tres hitos con banda estrecha. **Z4 = 0,98-1,02** es la cifra del
  entrenador y queda **sin verificar**. A Z2 y Z6 les doy la misma anchura de ±2 % alrededor de
  la mediana medida del hito (§3), y esa anchura es **[INTERPOLADO]**.
- Las zonas de transición son lo que queda entre los hitos.
- Z1 conserva el suelo actual (0,60) y Z8 se cierra con un techo de seguridad **[INTERPOLADO]**:
  Cejuela no da cifras por encima de VAM/PAM.

### Carrera (fracción de la velocidad de umbral)
| Zona | Nombre (Cejuela) | pct_low | pct_high | Origen del borde |
|---|---|---|---|---|
| Z1 | < umbral aeróbico | 0,60 | 0,86 | suelo actual; techo = borde de Z2 |
| **Z2** | **umbral aeróbico (VT1)** | 0,86 | 0,90 | mediana medida de VT1 = 0,88 [CALCULADO] ± 2 % [INTERPOLADO] |
| Z3 | entre umbrales | 0,90 | 0,98 | lo que queda entre hitos |
| **Z4** | **umbral anaeróbico (VT2)** | 0,98 | 1,02 | cifra del entrenador (sin verificar) |
| Z5 | > umbral anaeróbico | 1,02 | 1,11 | lo que queda entre hitos |
| **Z6** | **VAM** | 1,11 | 1,16 | mediana medida de vVO2max = 1,135 [CALCULADO] ± 2 % [INTERPOLADO] |
| Z7 | capacidad láctica | 1,16 | 1,30 | [INTERPOLADO] |
| Z8 | potencia láctica | 1,30 | 1,60 | [INTERPOLADO]; techo actual |

### Bici (fracción de la potencia de umbral)
| Zona | Nombre | pct_low | pct_high | Origen |
|---|---|---|---|---|
| Z1 | < umbral aeróbico | 0,60 | 0,73 | suelo actual |
| **Z2** | **VT1** | 0,73 | 0,78 | mediana 0,755 [CALCULADO] ± ~2,5 pts [INTERPOLADO] |
| Z3 | entre umbrales | 0,78 | 0,98 | lo que queda |
| **Z4** | **VT2** | 0,98 | 1,02 | la cifra del entrenador aplicada a bici por analogía (sin verificar) |
| Z5 | > VT2 | 1,02 | 1,23 | lo que queda |
| **Z6** | **PAM** | 1,23 | 1,29 | mediana 1,26 [CALCULADO] ± ~2,5 % [INTERPOLADO] |
| Z7 | capacidad láctica | 1,29 | 1,50 | [INTERPOLADO] |
| Z8 | potencia láctica | 1,50 | 2,00 | [INTERPOLADO]; la potencia de sprint pasa con creces de 1,6×, pero el modelo ECO deja fuera los esfuerzos puros de ATP-PCr |

### Natación (fracción de la velocidad de umbral = ritmo del T800)
Se construye sobre la **tabla publicada de Cejuela** (§4): cada valor puntual queda dentro de su
banda.

| Zona | Nombre | pct_low | pct_high | Valor puntual de la fuente |
|---|---|---|---|---|
| Z1 | < umbral aeróbico (A0) | 0,60 | 0,82 | 0,800 |
| **Z2** | **VT1 (A1)** | 0,82 | 0,85 | **0,833** (= 120 % de tiempo; también en JSSM 2019) |
| Z3 | entre umbrales (A2) | 0,85 | 0,98 | 0,909 |
| **Z4** | **umbral anaeróbico** | 0,98 | 1,02 | 1,000 |
| Z5 | > umbral anaeróbico | 1,02 | 1,22 | 1,111 |
| **Z6** | **A3 / VO2max** | 1,22 | 1,28 | 1,250 |
| Z7 | capacidad láctica | 1,28 | 1,38 | 1,333 |
| Z8 | potencia láctica | 1,38 | 1,60 | 1,429 |

**Variante de natación por lactato** (por si el entrenador prefiere los hitos medidos a la regla
del T800): Z1 0,60-0,92 · Z2 0,92-0,96 · Z3 0,96-0,98 · Z4 0,98-1,02 · Z5 1,02-1,05 ·
Z6 1,05-1,09 · Z7 1,09-1,20 · Z8 1,20-1,60. Toda **[INTERPOLADO]** sobre las medianas de §3.
Deja Z3 casi vacía y una Z1 enorme, que es lo que pasa en élite pero no encaja con el material de
nado que ya existe. **Esta decisión es del entrenador.**

### Antes de aplicarla (yo no la he aplicado)
- Las Z4 de la propuesta (0,98-1,02) son más estrechas que las actuales (0,94-1,05). Las sesiones
  ya catalogadas entre 0,94 y 0,98 pasarían a Z3, y las de 1,02 a 1,05 a Z5. Hay que medir
  cuántas cambian de zona antes de migrar.
- En carrera la Z2 queda mucho más arriba (0,86-0,90 frente a 0,75-0,85): una Z2 de Cejuela es
  un ritmo de umbral aeróbico, no un rodaje fácil. El rodaje fácil es su Z1. Esto choca con la
  etiqueta «Aeróbico base» y con la doctrina de Z1/Z2 del repo (`z1-base-clasificacion.md`).
- Los valores de doctrina son configurables. Esto es una propuesta para que la valide el
  entrenador, no una recalibración.

---

## 7. Consenso, controversia y huecos

- **Consenso (Alta):** 8 zonas, con hitos en Z2 (VT1), Z4 (VT2) y Z6 (VAM/PAM), y los puntos ECO
  1-2-3-4-6-9-15-50. Lo aplican igual todos los estudios del grupo de 2011 a 2026.
- **Sin publicar:** los bordes en % de carrera y bici, y el «98-102 %». Pueden estar en el
  capítulo de Springer de 2020, en su libro o en AIYM, que no he podido leer.
- **Contradicción interna en natación:** la regla del T800 (VT1 = 0,833) frente al lactato de sus
  élite (LT1 ≈ 0,94).
- **Qué subiría la confianza:** el capítulo Cejuela & Esteve-Lanao 2020 (DOI
  10.1007/978-3-030-22357-1_18), que es la referencia que citan para el rango de cada zona;
  Cejuela & Sellés-Pérez 2023 (SJMSS, de pago); y su libro. Si el entrenador tiene los apuntes
  del curso o el libro con la tabla del 98-102 %, sería la fuente directa y sustituiría a las
  bandas interpoladas de §6.

---

## Referencias (todas leídas en esta pasada)

- Cejuela-Anta R, Esteve-Lanao J (2011). Training load quantification in triathlon. *J Hum Sport
  Exerc* 6(2):218-232. DOI 10.4100/jhse.2011.62.03.
  https://www.redalyc.org/pdf/3010/301023466003.pdf (Tablas 2 y 3).
- Cejuela R, Sellés-Pérez S (2022). Road to Tokyo 2020 Olympic Games: Training characteristics of
  a world class male triathlete. *Front Physiol* 13:835705. DOI 10.3389/fphys.2022.835705.
  PMC9065268 (Métodos y Tabla 3).
- Sellés-Pérez S, Arévalo-Chico H, Fernández-Sáez J, Cejuela R (2024). Training characteristics,
  performance, and body composition of three U23 elite female triathletes. *Sports* 12(2):53.
  PMC10892950 (Tabla 1).
- Sellés-Pérez S, Fernández-Sáez J, Cejuela R (2019). Polarized and pyramidal training intensity
  distribution: relationship with a half-ironman distance triathlon competition. *J Sports Sci
  Med* 18:708 (página inicial, según la URL). https://www.jssm.org/jssm-18-708.xml%3EFulltext (anclas de natación).
- Sellés-Pérez S (2017). *Efectos de la distribución de la intensidad de entrenamiento en
  triatletas populares de larga distancia: modelo polarizado y modelo entre umbrales.* Tesis
  doctoral, Universidad de Alicante (dir. R. Cejuela). http://hdl.handle.net/10045/82787
  (Tablas 8, 11, 21, 22, 26 y 28).
- Cejuela R, Arévalo-Chico H, Sellés-Pérez S (2026). Dose-response to endurance training: a
  longitudinal study of training load and biomarkers in elite triathletes. *Front Physiol*
  17:1767378. DOI 10.3389/fphys.2026.1767378. PMC13229765 (control por FC en Z1-Z2 y por
  velocidad o potencia en Z3-Z8).
- Citada pero **no leída** (de pago): Cejuela R, Esteve-Lanao J (2020). Quantifying the training
  load in triathlon. En Migliorini S (ed.), *Triathlon Medicine*, Springer, pp. 291-316. DOI
  10.1007/978-3-030-22357-1_18.
