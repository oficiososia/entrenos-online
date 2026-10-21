# Doctrina Cejuela como metodologia por defecto del motor de triatlon

> Estado: **brief de doctrina con evidencia verificada**. Fecha: 2026-07-01.
> Proposito: fijar la escuela **Cejuela / Esteve-Lanao / Muñoz** como doctrina POR DEFECTO del
> motor de periodizacion de triatlon, con cada regla del motor atada a su fuente real y a su grado
> de confianza. Cierra el rojo **R3** del gate de veracidad reatribuyendo la direccion de intensidad
> por distancia a la fuente correcta (Muñoz 2014 / Sellés-Pérez 2019), no a Laursen 2002.
>
> **Como se relaciona con lo que ya existe (NO duplica):**
> - `docs/metodologias/cejuela.md` es el documento canonico de la metodologia (zonas, ECO, TID, fuentes).
>   Todas las fuentes de aqui salen de alli y se han **re-verificado** contra PubMed/PMC (ver §6).
> - `docs/metodologias/z1-base-clasificacion.md` fija la regla funcion×volumen para Z1/Z2 (macro-Z1).
> - `docs/_archivo/specs/copiloto-individualizacion/veracidad-datos.md` es el ledger de veracidad del motor;
>   este documento **cierra su ROJO #3** (`zone_templates_distance`, cita "Laursen 2002" mal atribuida).
> - `foundation.md` y `parametros-y-variables.md` definen el vector de perfil y los parametros; aqui
>   solo se añade la capa doctrinal Cejuela por encima de esos parametros.
>
> **Regla de oro (heredada del gate).** Ningun numero de este documento se ha inventado: o esta
> **MEDIDO** en un estudio citado con DOI/URL real, o esta marcado como **HEURISTICA / practica del
> entrenador** o **CONVENCION de disciplina**. Los `target_pct` por zona y las magnitudes de shift NO
> llevan etiqueta `[evidencia]`: son plantilla de ingenieria coherente con la direccion medida.

---

## 0. Por que Cejuela es el default (y no Friel ni Seiler puro)

El motor ya usa `cejuela` como **metodologia ancla** y el **ECO como moneda de carga**. Esta eleccion
tiene fundamento y no es arbitraria:

1. **El ECO es la unica moneda que suma natacion + bici + carrera de forma fisiologicamente honesta.**
   El TSS es mono-disciplina por diseño (cada deporte tiene su umbral; sumarlos entre deportes es
   problematico). El ECO nace multidisciplina: el factor de disciplina permite una sola cifra de carga
   para el triatleta. Es la ventaja estructural para este producto. *(Cejuela-Anta & Esteve-Lanao 2011.)*

2. **La escuela Cejuela esta MEDIDA en triatletas reales**, incluido un world-class olimpico (Tokio
   2020), Half-Ironman, Ironman completo y U23 femeninas. La mayoria de la doctrina de taper/rampa del
   resto del motor viene de corredores o esquiadores de fondo (Bosquet, Nielsen, Filipas, Stöggl):
   Cejuela es la fuente **especifica de triatlon** que corrige esa extrapolacion.

3. **Su firma doctrinal — base piramidal que evoluciona a polarizada con el macrociclo — es
   defendible y distinta** de Friel (menos cuantitativo en TID) y de Seiler (polarizado desde la
   semana 1). Encaja con el hallazgo de `foundation.md` (Filipas 2022): la **secuencia** piramide→
   polarizacion importa mas que la etiqueta.

**Limite honesto:** la eleccion de Cejuela como default es una **decision del entrenador respaldada por
la mejor evidencia de triatlon disponible**, NO una demostracion de que su reparto cause mas rendimiento
que otro (no existe RCT que lo pruebe; los estudios clave son observacionales de n bajo). Ver §5.

---

## 1. ECO — Indice de Esfuerzo/Carga Objetiva (Objective Load Scale)

### Que es

El **ECO** ("Equivalentes de Carga Objetiva" / *objective load*) es el sistema de cuantificacion de
carga de entrenamiento que Cejuela-Anta y Esteve-Lanao propusieron en 2011 especificamente para
triatlon. Resuelve el problema de que en un deporte combinado no se pueden sumar horas ni kilometros
entre disciplinas de coste fisiologico distinto.

### Como se calcula

```
ECO = Σ_zona [ tiempo (min) en la zona × valor de la zona (escala 1–50) × factor de disciplina ]
```

**Factores de disciplina (verificados en el paper original 2011):**

| Disciplina | Factor | Estado |
|---|---|---|
| Carrera a pie | **1,00** | **MEDIDO** (paper 2011) |
| Natacion | **0,75** | **MEDIDO** (paper 2011) |
| Ciclismo | **0,50** | **MEDIDO** (paper 2011) |

Estos tres factores **se han verificado literalmente** contra el paper de 2011 (ver §6, cita 1). La
logica: la carrera es la referencia (maximo daño muscular excentrico + demanda cardiovascular); 1 h de
carrera ≈ 2 h de bici en estres equivalente.

- **Recargo de transicion (bici→carrera):** +0,10 (bici) y +0,15 (carrera). **CONFIRMADO** en el
  paper original (Cejuela-Anta & Esteve-Lanao 2011, Tabla 3; leido en el PDF el 21-oct-2026,
  `docs/investigacion/zonas-cejuela.md` §2). El motor aun no lo aplica (`TRANSITION_COST = 0`).

**La escala de valores de zona SI es publica** (corregido el 21-oct-2026; antes este documento decia
lo contrario). Esta en la Tabla 2 del paper original (Cejuela-Anta & Esteve-Lanao 2011, «Zones and
Zone Scores leading to rough Objective Load Equivalents»): **Z1=1, Z2=2, Z3=3, Z4=4, Z5=6, Z6=9,
Z7=15, Z8=50**. El motor (`ECO_ZONE_VALUE`, `lib/planning/zone-distribution.ts`) usa esa tabla desde
el 21-oct-2026; antes usaba una aproximacion inventada (1, 2, 4, 8, 12, 20, 30, 45) que duplicaba el
peso de Z3-Z6. → **MEDIDO** (dato publicado).

### Ventaja frente a TSS (por que es la moneda)

| | TSS (TrainingPeaks) | ECO (Cejuela) |
|---|---|---|
| Diseño | **Mono-disciplina**: cada deporte con su umbral | **Multidisciplina** por diseño |
| Sumar entre deportes | Problematico (sumar TSS de nado + bici + carrera no es fisiologicamente limpio) | El factor de disciplina lo resuelve: una sola cifra |
| Ponderacion de intensidad | Cuadratica sobre %FTP | Exponencial por zona (escala 1–50) |
| Poblacion de origen | Ciclismo (Coggan) | **Triatlon** (Cejuela/Esteve-Lanao) |

**Variante subjetiva (ECS).** Existe un "Equivalente de Carga Subjetiva" que contrasta el RPE
percibido con el ECO objetivo; su divergencia señala fatiga/mala recuperacion. Presente en el marco
Cejuela; util como validacion futura (readiness), no como palanca de v1.

### El doble lenguaje tiempo vs carga (dato clave y verificado)

En el caso **Tokio 2020** (world-class, medido), el mismo entrenamiento se lee de dos formas radicalmente
distintas segun la moneda:

- **Por TIEMPO:** Z1 **81,93 % ±6,74** · Z2 **7,16 % ±2,03** · Z3 **10,91 % ±6,90**.
- **Por CARGA (ECO):** Z1 **50,6 % ±15,5** · Z3 **40,7 % ±16,8**.

Es decir: por tiempo el plan "parece" muy facil; **por carga, la intensidad alta pesa casi tanto como
todo el volumen facil**. Ambos numeros estan **MEDIDOS** y verificados (Cejuela & Sellés-Pérez 2022,
DOI 10.3389/fphys.2022.835705). Esto justifica que el motor exponga el toggle ECO↔horas: **son dos fotos
distintas del mismo plan** y el entrenador necesita ver las dos.

---

## 2. Zonas, umbrales y distribucion de intensidad por fase y distancia

### 2.1 Modelo de zonas y anclaje a umbrales

Cejuela prescribe con **8 zonas operativas** y analiza la TID colapsandolas en **3 macro-zonas** ancladas
en umbrales fisiologicos **medidos**, no en %FCmax:

| Macro-zona | Frontera | Anclaje del motor (8 bandas) |
|---|---|---|
| **Macro-Z1** | ≤ VT1 / LT1 | Z1 (y la parte baja de Z2, que **rodea** VT1) |
| **Macro-Z2** ("entre umbrales", zona gris) | VT1–VT2 | Z3 (con las partes de Z2 y Z4 que caen dentro) |
| **Macro-Z3** | ≥ VT2 / LT2 | Z5–Z8 (y la parte alta de Z4) |

**Corregido el 21-oct-2026.** La frase de antes («VT1 = techo de Z2, VT2 = techo de Z4») no cuadra con
la fuente: en Cejuela-Anta & Esteve-Lanao (2011, Tabla 2) Z2 **es** el umbral aerobico (VT1 esta
DENTRO de Z2), Z4 **es** el umbral anaerobico (VT2 dentro de Z4) y Z6 **es** el VO2max (VAM/PAM). Las
`zone_definitions` siguen ese modelo desde la migracion `20261021120000_zonas_cejuela_por_deporte.sql`
(Z2, Z4 y Z6 estrechas alrededor del hito, bordes propios de cada deporte). «Macro-Z1 = Z1+Z2» pasa a
ser una aproximacion: el rodaje facil de Cejuela es **Z1**.

- **Ciclismo/carrera:** VT1, VT2 por gases (prueba incremental). **MEDIDO**.
- **Natacion:** por lactato, test **7×200 m**; LT1 = +0,5 mmol/L sobre linea base, LT2 = +1,0 mmol/L.
  **MEDIDO** (marco Cejuela).

### 2.2 Distribucion por FASE (la firma: piramidal → polarizada)

La doctrina central: **la base es PIRAMIDAL (Z2 sustancial), y solo evoluciona a POLARIZADA en la fase
especifica/competitiva** (sube Z3, vacia Z2). La polaridad **emerge con el macrociclo**, no se impone
desde la semana 1 (esto es lo que la distingue de Seiler).

| Fase | Distribucion | Fuente / certeza |
|---|---|---|
| **Ultra-base** (sem 1–4) | > 90 % Z1 | **MEDIDO** (Tokio 2020: "4 semanas >90% Z1"). Alta (n=1) |
| **Base / preparatorio general** | **PIRAMIDAL**: Z2 sustancial (~10 %), Z3 minima | **MEDIDO como practica** (Tokio 2020, U23). Alta interna, baja generalizacion |
| **Especifico / competitivo** | **POLARIZADO**: sube Z3, baja Z2 | **MEDIDO** (Tokio 2020: transicion a polarizado en sem 15–30). Alta (n=1) |
| **Taper** | exponencial: volumen cae rapido, intensidad y frecuencia se preservan | **MEDIDO** (Tokio 2020) + consenso taper (Bosquet). Alta |

### 2.3 Distribucion por DISTANCIA — el corazon del cierre de R3

**Numeros MEDIDOS y verificados** (todos re-comprobados contra PMC/PubMed en esta pasada, ver §6):

| Poblacion / distancia | Z1 | Z2 | Z3 | Fuente | Certeza |
|---|---|---|---|---|---|
| **Corta (world-class, Tokio)** temporada completa | **81,9 %** | **7,2 %** | **10,9 %** | Cejuela & Sellés-Pérez 2022 | **Alta (medido, n=1)** |
| **Corta (U23 fem elite)** | ~82 % | ~6 % | ~12 % | Sellés-Pérez et al. 2024 | **Alta (medido, n=3)** |
| **Half-Ironman, grupo PIRAMIDAL** | **77,9 %** | **18,8 %** | **3,3 %** | Sellés-Pérez et al. 2019 | **Alta (medido, n=7)** |
| **Half-Ironman, grupo POLARIZADO** | **84,5 %** | **4,2 %** | **11,3 %** | Sellés-Pérez et al. 2019 | **Alta (medido, n=6)** |
| **Ironman, temporada** | **68 % ±14** | **28 % ±13** | **4 % ±3** | Muñoz et al. 2014 | **Alta (medido, n=9)** |

**Lectura de la direccion por distancia (esto es lo que el motor codifica):**

- **CORTA (sprint/olimpico):** TID mas **polarizada / con punta en Z3** — Z3 ~11–13 %, Z2 baja (~6–8 %).
  La velocidad y la potencia neuromuscular pesan; la "zona gris" se mantiene fina.
- **LARGA (Half / Ironman):** TID mas **piramidal, con Z2 (entre umbrales / tempo) SUSTANCIAL** — hasta
  **18,8 %** (Half piramidal) o **28 %** (temporada Ironman). El grueso sigue en Z1; el **peso relativo
  se desplaza de Z3 hacia Z2/tempo** conforme sube la distancia.

**Direccion codificable:** *a mayor distancia objetivo, el motor desplaza peso desde el extremo alto
(Z3/VO2/anaerobico) hacia la banda "entre umbrales" (Z2 macro = tempo/umbral, ≈ Z3–Z4 de 8 bandas), y
mantiene o eleva Z1.* A menor distancia, mas peso en el extremo alto (Z3, ≈ Z5–Z6). Esta es la
**direccion MEDIDA** en la escuela Cejuela/Esteve-Lanao/Muñoz.

**Matiz honesto imprescindible (no ocultarlo en el rationale):** la evidencia de larga distancia tiene
**dos lecturas que hay que conciliar**, y no se puede simplificar a "mas Z2 siempre mejor":

- **Muñoz 2014 (Ironman, elite):** mas **tiempo en Z1** correlaciona con **mejor** rendimiento
  (r = −0,92 con el tiempo de meta), y mayor **% relativo de Z2** correlaciona con **peor** rendimiento
  (r = +0,94 con el tiempo de meta; recordar: tiempo de meta menor = mejor). → soporte a **minimizar la
  zona gris** y maximizar Z1.
- **Sellés-Pérez 2019 (Half-Ironman, RECREACIONALES):** el grupo **PIRAMIDAL** (Z2 = 18,8 %) rindio
  **mejor**; conclusion textual: *"el tiempo en zona 2 se relaciono con mejor rendimiento en Half-Ironman
  en triatletas recreacionales"*. → soporte a **NO despreciar Z2/tempo** en larga distancia amateur.

**Conciliacion (la doctrina que el motor debe seguir):** el eje real no es "polarizado vs piramidal"
sino **nivel + distancia**:
- En **larga distancia**, la TID es **mas piramidal que en corta**: Z2/tempo (entre umbrales) tiene
  presencia real, mayor cuanto **mas larga la prueba** y **mas recreacional** el atleta.
- El **elite de larga** exprime el maximo Z1 y afina Z2 con diseño (evita la zona gris "acumulada sin
  proposito"); el **recreacional de larga** se beneficia de un tempo Z2 sustancial porque su ritmo de
  competicion cae justo ahi.
- Lo que la doctrina condena en AMBOS casos es la **Z2 acumulada sin diseño** ("ir un poco mas rapido"
  sin objetivo), no la Z2 prescrita como tempo estructural.

Por eso el default del motor para larga distancia es **piramidal con Z2 estructural**, modulado por
nivel (mas Z1 puro y menos zona gris en el atleta de mayor nivel).

### 2.4 Natacion (el punto mas debil de evidencia)

- **Direccion MEDIDA (González-Ravé et al. 2021, revision sistematica, DOI 10.1123/ijspp.2020-0906,
  verificada):** por **modelo de evento**, los **esprinters → polarizado/umbral**, **media distancia →
  umbral/piramidal**, **larga distancia → piramidal**. Coincide con la direccion por distancia de §2.3.
  **Esto SI esta en el abstract y es citable como direccion.**
- **Cifras concretas de Z1 por volumen vs frecuencia:** el "Z1 > 90 % por volumen / ~75 % por
  frecuencia" y el "55–70 % bajo 2 mmol/L" **NO estan en el abstract** de González-Ravé. Tratarlos como
  **secundario / a verificar en full-text**. → en natacion, no asumir plantilla 80/20 generica y marcar
  la incertidumbre en el rationale.

---

## 3. Estructura de periodizacion e individualizacion

### 3.1 Macro / meso / micro (MEDIDO en el caso olimpico)

Macrociclo tipo de **43 semanas** (Tokio 2020, verificado):

1. **Preparatorio general (sem 1–14) — PIRAMIDAL.** Arranca con 4 semanas >90 % Z1 (ultra-base) +
   fuerza + tecnica; luego piramidal. Volumen alto, intensidad contenida.
2. **Preparatorio especifico (sem 15–30) — POLARIZADO.** Sube Z3, baja Z2. Incluye **altitud**.
3. **Competitivo (sem 31–35).** Mantenimiento de forma; afinado de ritmos.
4. **Especifico olimpico (sem 36–40).** Nuevo pico de carga (pico ECO en sem 37: **1.757 ECOs**).
5. **Taper final (sem 41–42) — exponencial.** Volumen cae rapido y se aplana; intensidad y frecuencia
   preservadas.

**Micro/carga-descarga:** el detalle de descargas periodicas (3+1 / 2+1) **NO es un dato de los papers
de Cejuela**; es **CONVENCION de disciplina** (ver `friel.md`, `pyramidal.md`). No atribuir cifras de
descarga a Cejuela. El motor ya usa `LOADING_PATTERN` como convencion — mantener asi, etiquetado.

**ATR en U23 (MEDIDO, Sellés-Pérez 2024):** hibrido de periodizacion tradicional (sem 1–26) + bloques
**ATR** (Acumulacion sem 35–37 → Transmutacion sem 38–40) tomados de Issurin. No es ATR puro; es la
tradicional con un bloque concentrado al final. Util como **variante para temporadas comprimidas**.

### 3.2 Como individualiza

- **Por NIVEL del atleta = volumen (horas/ECOs) y frecuencia, no el reparto de zonas.** Lo que escala
  con el nivel es cuanto volumen soporta y cuantas sesiones, no "que zonas". Volumenes MEDIDOS:
  world-class ~14,7 h/sem (picos ~19 h) y ~1.186 ECOs/sem (pico 1.757); U23 fem 10–12 h/sem; populares
  Half ~11,9 h/sem. → alimenta `weekly_hours_target` y el techo de rampa, no el vector de zonas.
- **Por DISTANCIA = énfasis de zona** segun §2.3 (piramidal-con-Z2 en larga, punta en Z3 en corta).
- **Z1/base por FUNCION × VOLUMEN, no objetivo × nivel** (doctrina de `z1-base-clasificacion.md`,
  anclada en Cejuela): la macro-Z1 (catalogo Z1+Z2) es **sustrato de volumen**, se prescribe por
  duracion/frecuencia; el nivel es **multiplicador de volumen**, no escalera de objetivos. Las zonas de
  calidad (Z3–Z8) si mantienen `objetivo × nivel`.
- **Reparto de volumen por disciplina (fase base, populares, MEDIDO como practica):** nat ~26–28 % /
  bici ~31–38 % / carrera ~34–43 %. **Coherente con la moneda ECO** (donde la carrera pesa el doble que
  la bici). **CUIDADO:** no mezclar con la tabla generica de horas de
  `docs/REPARTO-disciplinas-investigacion.md` (nat 18 / bici 52 / carrera 30 para 70.3), que es
  sintesis multi-fuente por horas, no por ECO. Si se usa el reparto Cejuela, usarlo con ECO.
- **Secuenciacion intra-semana:** natacion **a primera hora, con poca fatiga previa** (interaccion
  negativa con el tren inferior fatigado). Regla de colocacion, no de volumen. **MEDIDO como practica.**

---

## 4. Fuerza / concurrencia

- **La escuela Cejuela integra fuerza y tecnica en la base** (fase preparatoria general: "base aerobica
  amplia, fuerza y tecnica"), pero **sus papers no cuantifican dosis ni esquema de fuerza** ni miden la
  interferencia. → tratar como **practica del entrenador (integra fuerza en base), sin cifra Cejuela**.
- La **evidencia cuantitativa de concurrencia** que debe gobernar el motor **NO es de Cejuela**, es de
  `foundation.md` §2 (Huiberts et al. 2023, DOI 10.1007/s40279-023-01943-9): la interferencia atenua la
  fuerza de tren inferior en hombres (SMD −0,43) pero **no en mujeres (+0,08)** ni en atletas de fuerza
  entrenados; el VO2max no se interfiere en entrenados; la carrera interfiere mas que el ciclismo, la
  natacion menos. → el modulo de fuerza (`includes_gym`, Fase 4) se rige por Huiberts, con el sexo como
  modulador, **no por Cejuela**. La contribucion de Cejuela aqui es solo la **colocacion** (fuerza en
  base, integrada) como practica.

---

## 5. Mapeo EVIDENCIA MEDIDA vs HEURISTICA / practica

Para respetar la regla de oro del gate, cada pieza de la doctrina se clasifica:

### EVIDENCIA MEDIDA (citable, lleva `[evidencia]` en rationale)

| Afirmacion | Fuente | n / poblacion |
|---|---|---|
| Factores ECO carrera 1,0 / nat 0,75 / bici 0,5 | Cejuela-Anta & Esteve-Lanao 2011 | propuesta metodologica |
| TID corta Z1 82 / Z2 7 / Z3 11 | Cejuela & Sellés-Pérez 2022; Sellés-Pérez 2024 | n=1 world-class; n=3 U23 |
| TID Half piramidal 78/19/3 y polarizado 84/4/11 | Sellés-Pérez et al. 2019 | n=7 / n=6 recreacionales |
| TID Ironman temporada Z1 68 / Z2 28 / Z3 4 | Muñoz et al. 2014 | n=9 |
| Mas Z1 → mejor (r=−0,92); mas %Z2 → peor (r=+0,94) en Ironman | Muñoz et al. 2014 | n=9 |
| Z2/tempo se relaciono con mejor Half en recreacionales | Sellés-Pérez et al. 2019 | n=13 |
| Direccion natacion por evento (sprint→polar, larga→piramidal) | González-Ravé et al. 2021 | revision sistematica |
| Doble lenguaje tiempo vs ECO (Z1 82 %→50,6 %; Z3 11 %→40,7 % por carga) | Cejuela & Sellés-Pérez 2022 | n=1 |
| Macrociclo 43 sem piramidal→polarizado→taper exponencial | Cejuela & Sellés-Pérez 2022 | n=1 |
| Anclaje VT1=techo Z2 / VT2=techo Z4 consistente con el app | `z1-base` + `zone_definitions` | interno, verificado |

### HEURISTICA / practica del entrenador (lleva `[heuristica]`, NO `[evidencia]`)

| Afirmacion | Por que es heuristica |
|---|---|
| Tabla exacta de valores de zona 1–50 del ECO | **Propietaria, no publica**; el motor usa aproximacion exponencial de ingenieria |
| Los `target_pct` concretos por zona del motor | Plantilla de ingenieria coherente con la direccion medida, no valores de un estudio |
| Magnitudes de shift piramidal↔polarizado (+X% / −Y%) | La **direccion** esta medida; las magnitudes exactas no salen de ningun estudio |
| Recargo de transicion ECO +0,10 / +0,15 | En el marco Cejuela; no re-verificado en abstract → secundario hasta full-text |
| Reparto disciplina base nat 26–28 / bici 31–38 / car 34–43 | Practica de populares, no RCT; usar solo con moneda ECO |
| Natacion a primera hora | Practica de secuenciacion, no medicion |
| Fuerza integrada en base | Practica; la dosis/interferencia la gobierna Huiberts 2023, no Cejuela |
| Cifras natacion "Z1>90% por volumen" y "55–70% bajo 2 mmol" | **NO en el abstract** de González-Ravé; secundario hasta full-text |

### CONVENCION de disciplina (ni Cejuela ni RCT; etiquetar como convencion)

| Afirmacion | Nota |
|---|---|
| Descarga periodica 3+1 / 2+1 | Convencion (Friel/pyramidal), no dato de los papers de Cejuela |
| Constantes PMC CTL 42d / ATL 7d | Estandar de industria (Coggan), no fisiologia Cejuela |

---

## Tabla resumen: regla del motor → fuente → confianza (lista para codificar)

| Regla del motor (default Cejuela) | Fuente | Tipo | Confianza | Etiqueta en rationale |
|---|---|---|---|---|
| Moneda de carga = ECO (Σ min×valor_zona×factor_disciplina) | Cejuela-Anta & Esteve-Lanao 2011 | MEDIDO (metodo) | Alta (metodo establecido en triatlon) | `[evidencia]` |
| Factores disciplina carrera 1,0 / nat 0,75 / bici 0,5 | Cejuela-Anta & Esteve-Lanao 2011 | MEDIDO | Alta | `[evidencia]` |
| Valores por zona Z1..Z8 = 1, 2, 3, 4, 6, 9, 15, 50 | Cejuela-Anta & Esteve-Lanao 2011, Tabla 2 | MEDIDO (publicado) | Alta | `[evidencia]` |
| Hitos: Z2 = VT1, Z4 = VT2, Z6 = VO2max (dentro de la zona, no en su techo) | Cejuela-Anta & Esteve-Lanao 2011, Tabla 2 | MEDIDO | Alta | `[evidencia]` |
| Bordes en % del umbral por deporte (`zone_definitions`) | decision del entrenador 21-oct-2026 sobre hitos medidos en su grupo | INTERPOLADO | Moderada | `[practica]` |
| Base = PIRAMIDAL (Z2 sustancial ~10 %) | Cejuela & Sellés-Pérez 2022; Sellés-Pérez 2019 (grupo PYR) | MEDIDO (practica) | Alta interna / baja generalizacion | `[evidencia, n bajo]` |
| Especifico = POLARIZADO (sube Z3, baja Z2) | Cejuela & Sellés-Pérez 2022 | MEDIDO | Alta (n=1) | `[evidencia, n=1]` |
| Larga distancia → mas peso en Z2/tempo (piramidal) | **Muñoz 2014 + Sellés-Pérez 2019** | MEDIDO (direccion) | Moderada-Alta (dos estudios, direccion consistente; matiz elite vs recreacional) | `[evidencia, direccion]` |
| Corta distancia → mas peso en Z3 (punta alta) | Cejuela & Sellés-Pérez 2022; Sellés-Pérez 2024; González-Ravé 2021 (sprint) | MEDIDO (direccion) | Moderada-Alta | `[evidencia, direccion]` |
| Magnitud exacta del shift por zona (`target_pct`, +X/−Y%) | plantilla de ingenieria | HEURISTICA | Baja | `[heuristica]` |
| Minimizar zona gris (Z2 acumulada sin diseño) | Muñoz 2014 (r=−0,92 Z1; r=+0,94 %Z2) | MEDIDO | Alta (para elite Ironman) | `[evidencia]` |
| Z1/base por funcion×volumen (nivel = multiplicador de volumen) | `z1-base-clasificacion.md` + Cejuela | MEDIDO (doctrina) | Alta | `[evidencia]` |
| Individualizar por nivel = horas/ECOs y frecuencia | Cejuela & Sellés-Pérez 2022; Sellés-Pérez 2024 | MEDIDO (rangos) | Moderada (rangos de casos, no norma) | `[evidencia, rango]` |
| Reparto disciplina base nat 26–28 / bici 31–38 / car 34–43 | practica populares (via ECO) | HEURISTICA | Baja-Moderada | `[heuristica]` |
| Natacion a primera hora (secuenciacion) | practica Cejuela | HEURISTICA | Moderada | `[heuristica]` |
| Taper exponencial: baja volumen, preserva intensidad/frecuencia | Cejuela & Sellés-Pérez 2022 + Bosquet 2007 | MEDIDO | Alta | `[evidencia]` |
| Descarga 3+1 / 2+1 | convencion de disciplina | CONVENCION | n/a | `[convencion]` |
| Fuerza integrada en base; dosis/interferencia por sexo | practica (colocacion) + Huiberts 2023 (interferencia) | HEURISTICA (Cejuela) / MEDIDO (Huiberts) | Moderada-Alta (Huiberts) | colocacion `[heuristica]`, interferencia `[evidencia]` |

---

## Cierre de R3 (reatribucion correcta)

**ROJO #3 del ledger de veracidad** (`veracidad-datos.md`): la migracion `zone_templates_distance` citaba
**"Laursen 2002"** como respaldo de la direccion "larga distancia enfatiza mas Z3/tempo". **Es una cita
mal atribuida.**

- **Laursen & Jenkins 2002** ("The scientific basis for HIT in endurance athletes", *Sports Medicine*)
  es una revision de **HIIT**, no un estudio de distribucion de intensidad en Ironman. **No contiene**
  la direccion de reparto Z1/Z2/Z3 por distancia en triatlon. Usarla como fuente de ese numero es
  incorrecto.

- **Fuente correcta de la direccion por distancia = escuela Cejuela / Esteve-Lanao / Muñoz:**
  - **Muñoz I, Cejuela R, Seiler S, Larumbe E, Esteve-Lanao J (2014).** *Training-Intensity Distribution
    During an Ironman Season.* IJSPP 9(2):332–339. **DOI 10.1123/ijspp.2012-0352** · PMID 23921084.
    → temporada Ironman con **Z2 = 28 %** (mucho mayor que en corta); mas Z1 → mejor, mas %Z2 → peor.
  - **Sellés-Pérez S, Fernández-Sáez J, Cejuela R (2019).** *Polarized and Pyramidal TID: Relationship
    with a Half-Ironman Competition.* J Sports Sci Med 18(4):708–715. → el grupo **PIRAMIDAL (Z2 = 18,8 %)**
    rindio mejor en Half-Ironman recreacional; **"Z2 no debe despreciarse"**.
  - **González-Ravé JM et al. (2021).** *TID in Elite Swimmers: A Systematic Review.* IJSPP
    16(7):913–926. DOI 10.1123/ijspp.2020-0906. → **larga distancia → piramidal**, sprint → polarizado
    (direccion por evento, en natacion).

**Redaccion corregida para el codigo / rationale** (reemplaza la cita Laursen):

> *"La direccion 'a mayor distancia, mas peso relativo en la banda entre umbrales (Z2/tempo) y base
> piramidal; a menor distancia, mas peso en el extremo alto (Z3)' esta MEDIDA en la escuela
> Cejuela/Esteve-Lanao/Muñoz (Muñoz et al. 2014, Ironman; Sellés-Pérez et al. 2019, Half-Ironman;
> González-Ravé et al. 2021, natacion por evento). Las magnitudes exactas de los `target_pct` por zona
> son plantilla de ingenieria coherente con esa direccion, NO valores derivados de un estudio."*

**Que cambia en `veracidad-datos.md` fila 16 y ROJO #3:** sustituir "Laursen 2002, Friel Triathlete"
por las tres citas de arriba como respaldo de la **direccion**; mantener el etiquetado de los
`target_pct` como **heuristica de ingenieria** (eso no cambia: los porcentajes exactos siguen sin salir
de ningun estudio). La direccion pasa de "mal atribuida" a **`[evidencia, direccion]`**.

---

## 6. Fuentes verificadas (re-comprobadas contra PubMed/PMC el 2026-07-01)

Todas con DOI/URL real y verificadas en esta pasada salvo donde se indica.

1. **Cejuela-Anta R, Esteve-Lanao J (2011).** *Training load quantification in triathlon.* J Hum Sport
   Exerc 6(2):218–232. https://rua.ua.es/bitstream/10045/17808/1/jhse_Vol_VI_N_II_218-232.pdf ·
   https://dialnet.unirioja.es/servlet/articulo?codigo=4153182
   — **Verificado (busqueda):** factores disciplina carrera **1,0** / nat **0,75** / bici **0,5**;
   ECO = tiempo(min) × valor_zona(1–50) × factor_disciplina. Origen del modelo ECO. El PDF directo no
   renderizo en fetch; datos confirmados via resultados de busqueda y `cejuela.md`. Tabla exacta 1–50 no publica.
2. **Muñoz I, Cejuela R, Seiler S, Larumbe E, Esteve-Lanao J (2014).** *Training-Intensity Distribution
   During an Ironman Season.* IJSPP 9(2):332–339. **DOI 10.1123/ijspp.2012-0352** · PMID 23921084.
   https://pubmed.ncbi.nlm.nih.gov/23921084/
   — **Verificado (abstract):** n=9; Z1 68 % del entrenamiento; r=−0,92 (Z1 vs tiempo de meta);
   r=+0,94 (%Z2 vs tiempo de meta); "mejores rendimientos asociados a mas tiempo en Z1". Performance =
   tiempo de meta (menor = mejor). **DOI aportado**: `cejuela.md` y el ledger citaban este paper por
   PMID/URL sin DOI; el DOI real, verificado en esta pasada, es **10.1123/ijspp.2012-0352** (no
   confundir con 10.2519/jospt.2014.5164, que es el de Nielsen 2014, otra cita del ledger).
3. **Sellés-Pérez S, Fernández-Sáez J, Cejuela R (2019).** *Polarized and Pyramidal Training Intensity
   Distribution: Relationship with a Half-Ironman.* J Sports Sci Med 18(4):708–715. PMC6873141.
   https://pmc.ncbi.nlm.nih.gov/articles/PMC6873141/
   — **Verificado (abstract):** PYR (n=7) Z1 77,9 / Z2 18,8 / Z3 3,3; POL (n=6) Z1 84,5 / Z2 4,2 /
   Z3 11,3; ~11,9 h/sem ambos; conclusion: **Z2 se relaciono con mejor Half en recreacionales**.
4. **Cejuela R, Sellés-Pérez S (2022).** *Road to Tokyo 2020: Training Characteristics of a World Class
   Male Triathlete.* Front Physiol. **DOI 10.3389/fphys.2022.835705.** PMC9065268.
   https://pmc.ncbi.nlm.nih.gov/articles/PMC9065268/
   — **Verificado (texto):** TID tiempo Z1 81,93 / Z2 7,16 / Z3 10,91; carga ECO Z1 50,6 % / Z3 40,7 %;
   14,74 h/sem; 1.186 ECOs/sem (pico 1.757 sem 37); macrociclo 43 sem piramidal→polarizado→taper exponencial.
5. **Sellés-Pérez S, Arévalo-Chico H, Fernández-Sáez J, Cejuela R (2024).** *Training Characteristics,
   Performance and Body Composition of Three U23 Elite Female Triathletes.* Sports 12(2):53. **DOI
   10.3390/sports12020053.** PMC10892950. https://pmc.ncbi.nlm.nih.gov/articles/PMC10892950/
   — **Verificado (texto):** n=3; TID media Z1 ~82 / Z2 ~6 / Z3 ~12; 10–12 h/sem; hibrido tradicional +
   bloques ATR (Acumulacion sem 35–37, Transmutacion sem 38–40).
6. **González-Ravé JM, Hermosilla F, González-Mohíno F, Casado A, Pyne DB (2021).** *Training Intensity
   Distribution, Volume and Periodization Models in Elite Swimmers: A Systematic Review.* IJSPP
   16(7):913–926. **DOI 10.1123/ijspp.2020-0906.** PMID 33952709. https://pubmed.ncbi.nlm.nih.gov/33952709/
   — **Verificado (abstract):** sprint → polarizado/umbral; media → umbral/piramidal; larga → piramidal.
   Cifras Z1 por volumen vs frecuencia NO en el abstract → secundarias.

**Fuentes de apoyo (ya verificadas en otros docs del proyecto, no re-comprobadas aqui):** Bosquet et al.
2007 (taper); Filipas et al. 2022 (secuencia PYR→POL, DOI 10.1111/sms.14101); Huiberts et al. 2023
(concurrencia, DOI 10.1007/s40279-023-01943-9); Karsten et al. 2021 (FTP≠CP, DOI 10.3389/fphys.2020.613151).

**Fuentes NO publicas (no citables como numero):** app *All In Your Mind* y libro *Manual para Entrenar
Deportes de Resistencia* (Cejuela) — tabla exacta de valores ECO 1–50 y fichas de sesion.

---

## 7. Que de la doctrina Cejuela NO tiene respaldo publicado (marcar como practica)

Explicito para el gate de veracidad:

1. **Bordes de las zonas de carrera y bici en % del umbral** (incluido el «Z4 = 98-102 %») → no
   publicados en abierto; los de la app son decision del entrenador. (La tabla de puntos ECO y el
   recargo de transicion SI estan publicados: paper 2011, Tablas 2 y 3.)
2. *(retirado el 21-oct-2026: el recargo de transicion +0,10 / +0,15 esta confirmado en la Tabla 3.)*
3. **`target_pct` exactos por zona y magnitudes de shift** → plantilla de ingenieria; solo la
   **direccion** esta medida.
4. **Reparto de disciplina base (26–28 / 31–38 / 34–43)** → practica de populares, no RCT.
5. **Natacion a primera hora** → practica de secuenciacion.
6. **Descarga 3+1 / 2+1** → convencion de disciplina, NO dato de Cejuela.
7. **Cifras finas de natacion-Z1 por volumen y "bajo 2 mmol"** → no en abstract primario; secundario.
8. **Dosis/esquema de fuerza** → sus papers no lo cuantifican; la interferencia la gobierna Huiberts 2023.

**Ninguna de estas 8 debe emitirse con `[evidencia]` en el rationale del motor.** Todo lo demas de §5
(bloque MEDIDO) si es citable.

---

## 8. Que subiria la confianza (busquedas adicionales)

- ~~Full-text del paper ECO 2011~~ → leido el 21-oct-2026: tabla por zona (1, 2, 3, 4, 6, 9, 15, 50) y
  recargo de transicion confirmados (`docs/investigacion/zonas-cejuela.md`).
- **Full-text de González-Ravé 2021** para las cifras Z1 por volumen vs frecuencia en natacion y el
  umbral "bajo 2 mmol/L".
- **Estudios de intervencion (no observacionales)** que comparen piramidal-en-base vs
  polarizado-desde-inicio en triatletas, para zanjar la controversia doctrinal (hoy todo es
  observacional de n bajo).
- **Verificar el DOI de Sellés-Pérez 2019** (J Sports Sci Med no siempre asigna DOI; el PMC ID
  PMC6873141 es estable y suficiente como identificador).
