# Metodología Pirámidal (Pyramidal Training Intensity Distribution)

**methodology_code: pyramidal**

**Fundamento:** Block Periodization (Issurin, 2008) + Distributed Intensity Science (Seiler, Norwegian training research, 2010–2025)

---

## 1. Identidad y filosofía

### ¿Qué es la distribución pirámidal?

La metodología **pirámidal** combina los principios de la periodización clásica (bloques mesocíclicos concentrados) con una distribución de intensidad *escalonada*: una **base amplia de volumen Z1-Z2** (75–80 %), una **capa intermedia de umbral Z3-Z4** (15–20 %, no eliminada como en polarizado), y una **punta pequeña de alta intensidad Z5-Z6** (3–5 %).

### Diferencia clave frente a polarizado

- **Polarizado:** Z1 80 % | Z3 0 % | Z5+ 20 % (bimodal, evita zona gris).
- **Pirámidal:** Z1 75–80 % | Z3 15–20 % | Z5+ 3–5 % (graduada, cultiva umbral como capacidad específica).

**Filosofía:** El entrenamiento de umbral (Z3-Z4) genera adaptaciones neuromusculares y metabólicas críticas en atletas recreativos (el rango donde ocurre la máxima mejora del FTP sin el riesgo de sobreentrenamiento de la alta intensidad). La pirámide *estratifica* la carga: cada mesociclo es un bloque de capacidad específica, con residualidad (la adaptación persiste cuando se cambia de énfasis). Ideal para triatletas multi-deporte y atletas con 6–12 horas/semana.

**Aplicación:** Early season (base + construcción): pirámidal (aún no hay urgencia de polaridad). Late season (pico): puede transitar a polarizado (ya hay fitness).

---

## 2. Distribución de fases

| Fase | % de temporada | Duración (plan 16 sem) | Duración (plan 20 sem) | Propósito |
|------|---|---|---|---|
| **Base** | 50 % | 8 sem | 10 sem | Motor aeróbico + introducción gradual umbral |
| **Construcción** | 30 % | 5 sem | 6 sem | Especificidad por distancia + umbral en volumen |
| **Afilamiento** | 12 % | 2 sem | 2.4 ≈ 2 sem | Reducción volumen + mantener intensidad |
| **Taper** | 8 % | 1 sem | 1.6 ≈ 2 sem | Descarga final |
| **Total** | **100 %** | **16 sem** | **20 sem** | |

**Notas:**
- Si la temporada es muy larga (24+ semanas), duplica base/construcción; si es muy corta (8 sem), base 40 %, construcción 35 %, peak + taper 25 %.
- Para Ironman/ultra, aumenta base a 55 % (reduce construcción a 25 %).

---

## 3. Distribución de zonas por fase

Sistema de 8 zonas (Z1–Z8): Z1 pasivo, Z2 aeróbico fácil, Z3 sweet spot / umbral bajo, Z4 umbral, Z5 alta intensidad, Z6 máxima, Z7 neuromuscular **por debajo del corte de pieza y glucolítica por encima** (ver abajo), Z8 sprint puro.

> **La Z7 son dos cosas, y las separa el corte de pieza — decisión del entrenador,
> 2026-08-29.** Este documento decía «Z7 neuromuscular» a secas, y eso sólo vale para la
> mitad corta. El corte está **medido en sus 243 piezas de carrera·Z7 con descanso en
> tiempo: entre 60 y 75 s dobla el descanso, de 2’ a 4’**, y es el único de los tres ejes
> que salta (las repeticiones y el volumen se derivan). Vive cableado y con su población
> en `lib/workouts/repertorio-de-descanso.ts` (`CORTE_DE_PIEZA_S`), no aquí. La tercera
> etiqueta que circulaba —«aláctica»— **se retira**: ver
> `docs/metodologias/estructura-sesion-validez.md` §3.3.

### Pirámidal típica (por fase)

#### **Fase Base (8 semanas)**
- Z1–Z2: **78 %** (mostly Z2 largo-fondo)
- Z3: **18 %** (introducción gradual, semana 1–4 muy poco, semana 5–8 escalada)
- Z4: **2 %** (raro; si aparece, test funcional)
- Z5–Z8: **2 %**

*Patrón:* Lunes-miércoles Z2 largo (1h–2h). Jueves Z1-Z2 corto + estirching. Viernes Z2 moderado (45–60 min). Sábado Z2 muy largo (1h30–3h según distancia). Domingo descanso o Z1 muy suave.

*Introducción umbral:* Semana 5–8, añade 1 sesión Z3 por semana (6×5min con 2 min recuperación, o 20 min sostenido).

#### **Fase Construcción (5 semanas)**
- Z1–Z2: **65 %** (menos volumen total, pero más densidad)
- Z3: **20 %** (ahora es bloque; 2 sesiones Z3/semana mínimo)
- Z4: **8 %** (1 sesión semanal, 2–4×4min o efforts)
- Z5–Z6: **5 %** (técnica de sprint, reactivación neuromuscular)
- Z7–Z8: **2 %** (raro)

*Patrón:* Bloque de 3 semanas carga + 1 semana descarga (40 % volumen).
- Lunes Z1–Z2 suave.
- Martes Z3 bloque (p. ej., 3×8min).
- Miércoles Z1–Z2 fácil.
- Jueves Z4 intenso (p. ej., 6×3min o Ftp test).
- Viernes Z1 recuperación.
- Sábado Z2–Z3 mixto según disciplina (ciclismo: Z2 largo + 4×Z3; natación: Z2 + Z3 steady).
- Domingo descanso.

#### **Fase Afilamiento/Peak (2 semanas)**
- Z1–Z2: **55 %**
- Z3: **15 %**
- Z4: **10 %** (mantenimiento: 1 sesión semanal mínimo)
- Z5–Z6: **15 %** (reactivar especificidad de carrera: velocidad sostenida, aceleraciones)
- Z7–Z8: **5 %**

*Patrón:* Volumen cae 40 %, frecuencia se mantiene. Sesiones cortas (40–50 min) pero densas (más intensidad en menos tiempo).

#### **Taper (1–2 semanas)**
- Z1–Z2: **70 %**
- Z3–Z4: **15 %** (1 sesión semanal de mantenimiento)
- Z5+: **15 %** (1–2 sprints/aceleraciones; nada sostenido)

*Patrón:* Volumen total -50 % respecto peak. Sesiones breves (20–40 min), sin fatiga acumulada.

---

## 4. Patrón de carga y recuperación

**Principio de bloques (Issurin):** Cada bloque concentra una capacidad (aeróbico, umbral, alta intensidad). La residualidad permite transiciones.

### Semanas de carga vs. descarga

| Fase | Semanas de carga | Semana descarga | Ratio |
|------|---|---|---|
| Base | 3 sem carga progresiva | 1 sem (-50 % vol, misma freq) | 3:1 |
| Construcción | 2–3 sem carga + 1 descarga | Ciclo 2:1 (mejor tolerancia) | 2–3:1 |
| Peak | 1 sem intensidad | 1 sem (-40 % vol) | 1:1 |
| Taper | N/A | Semanal | -40 a -60 % |

### Carga dentro de semana (patrón típico)

```
Lunes:        Z1 (recuperación activa, 30–45 min)
Martes:       Z3/Z4 (bloque de umbral; mayor esfuerzo)
Miércoles:    Z1–Z2 (suave, 45–60 min)
Jueves:       Z4/Z5 (segundo trabajo intenso, más breve)
Viernes:      Z1 recuperación pasiva o activa muy suave (20–30 min)
Sábado:       Z2–Z3 (largo, 75 % del volumen semanal)
Domingo:      Descanso o Z1 pasivo (<30 min, opcional)
```

**Recuperación:** 8 horas entre sesiones de intensidad. Si un atleta se siente fatigado, una semana descarga adicional > completar un mesociclo roto.

---

## 5. Taper (Puesta a punto) — por distancia

La estrategia varía según el objetivo. El principio es: **reducción fuerte de volumen + mantenimiento de intensidad/frecuencia**.

| Distancia | Duración taper | Reducción volumen | Intensidad mantenida |
|-----------|---|---|---|
| Sprint (3–5K, 30–45 min) | 5–7 días | 40–50 % | Z4 1×/semana, Z5 1×/semana |
| Olímpico (10K, 1h15–2h) | 7–10 días | 45–60 % | Z4 1×/semana, Z5 1–2×/semana |
| Distancia media (70.3, 1h30–2h30) | 10–14 días | 60 % | Z4 1×/semana, Z5 reducida |
| Ironman (8–14h) | 14–21 días | 70 % (pero >120 min semana clave) | Z2 long (60 min), nada de Z4+ |
| Ultra/Maratón (>2h, multi-etapa) | 7–21 días según especialidad | Variable | Muy suave Z2 |

**Patrón taper clásico (olímpico, 10 días antes):**
```
Día 1–2: -40 % volumen, 1 sesión Z4 breve (4×2 min), resto Z2
Día 3–4: -50 % vol, 1 sesión Z5 acciones (8×30 seg), resto Z1–Z2
Día 5–6: -60 % vol, Z2 suave solamente
Día 7 (48h pre-evento): 10–15 min z2 ligero muy suave + 3×30seg @ Z5
Día 8–9 (24-48h pre): Reposo total o movilidad pasiva
```

---

## 6. Semana tipo por fase

### Semana tipo **Fase Base** (Semana 5–8)

Ejemplo: triatlón olímpico, 8 horas/semana, 3 disciplinas.

```
LUNES:    Descanso o yoga (<30 min Z1)
MARTES:   Ciclismo 1h Z2 + 6×5min Z3 (2 min rec)          [45 min, vol ~30 min]
MIÉRCOLES: Natación 45 min Z2 fondo                        [45 min]
JUEVES:   Carrera 50 min Z2 suave                          [50 min]
VIERNES:  Descanso
SÁBADO:   Ciclismo 2h Z2 (forma), últimos 8×1 min Z3      [120 min, vol ~12 min]
DOMINGO:  Descanso
TOTAL:    ~4h30 (incluye Z3 ~50 min = 18%)
```

### Semana tipo **Fase Construcción** (Semana 2 de carga, pre-descarga)

```
LUNES:    Descanso
MARTES:   Natación: 200+200 Z2, 8×100 Z3 (30 seg rec), 200 Z1
          [Técnica + umbral, 50 min]
MIÉRCOLES: Carrera 40 min Z2-Z3 mixto (steady)
JUEVES:   Ciclismo: 20 min Z2 + 5×3 min Z4 (3 min rec) + 10 min Z2
          [45 min, Ftp-specific]
VIERNES:  Descanso
SÁBADO:   Carrera 70 min: 15 min Z2, 4×6 min Z3 (2 min), 15 min Z2
          [70 min, lactate threshold]
DOMINGO:  Natación 30 min Z1–Z2 (recuperación)
TOTAL:    ~5h55 (incluye Z3-Z4 ~60 min = 17%)
```

### Semana descarga (cada 3–4 semanas en construcción)

```
Volumen total -50 %, frecuencia igual.
MARTES:   Natación 25 min Z2 suave
MIÉRCOLES: Descanso
JUEVES:   Ciclismo 30 min Z2 fácil
SÁBADO:   Carrera 30 min Z2
DOMINGO:  Descanso
TOTAL:    ~2h (todas Z2, nada intenso)
```

---

## 7. Reglas, principios y casos límite

### Principios propios de la pirámidal

1. **Umbral es capital:** No eliminarlo (a diferencia de polarizado). Debe estar presente cada mesociclo a partir de semana 4–5 de base, en volumen creciente.

2. **Concentración > dilución:** Es mejor 1 sesión Z3 intensa de 45 min que 3 de 15 min esparcidas. El efecto de adaptación es mayor.

3. **Residualidad entre bloques:** Si terminas un bloque de umbral y pasas a alta intensidad en el siguiente, el umbral "se queda" 2–3 semanas (no necesitas revivirlo cada semana).

4. **Semana descarga obligatoria:** Cada 3 (base) o 4 semanas (construcción). Si la saltas, lesión o rendimiento plano son probables.

5. **Si atleta está cansado:** Descarga inmediata antes de continuar. Una semana perdida > un bloque roto.

6. **Transición polarizada en pico:** Si el peak es <2 semanas, puedes saltar a 80/20 (polarizado), manteniendo la alta intensidad y dejando ir Z3.

### Casos límite

#### ¿Cuándo elegir pirámidal sobre polarizado?

- **Tiempo limitado (6–10 h/semana):** Pirámidal tolera mejor el volumen Z2–Z3 porque no agota el CNS como lo hace Z5+.
- **Atleta recreativo (<3 años entrenamiento estructurado):** Pirámidal acelera adaptación del umbral sin riesgo de burnout.
- **Multi-deporte (triatlón):** Pirámidal distribuye carga más segura entre 3 disciplinas.
- **Evento largo (70.3+):** Pirámidal enfatiza resistencia aeróbica mejor que polarizado.

#### ¿Cuándo elegir polarizado?

- **Atleta elite/muy entrenado:** Umbral ya está establecido; polarizado optimiza más.
- **Tiempo muy limitado (<6 h/semana):** Cada minuto cuenta; mejor ir Z1 o Z5, no Z3.
- **Sprint/distancia muy corta:** Necesita explosividad Z5-Z6 más que resistencia Z3.
- **Peak / 3 semanas pre-carrera:** Tránsito a polarizado es seguro y efectivo.

#### ¿Y si el plan se desvía?

- **Semana perdida:** Extiende el mesociclo 1 semana; no comprimas.
- **Enfermedad/lesión:** Reduce a Z1-Z2 solamente hasta 3 días post-síntoma, luego reintegra gradualmente (no vuelvas directo a Z4).
- **Fatiga acumulada (SQI bajo, HRV degradado):** Descarga + 1 semana extra de base suave. Más prudencia que penalización.

---

## 8. Regresión y flexibilidad por nivel/distancia

### Variación por nivel de entrenamiento

| Nivel | Base | Construcción | Peak | Taper | Nota |
|-------|------|------|------|------|------|
| **Recreativo (1–3 años)** | +5 % Z1, -5 % Z3 | Más descarga (3:1 → 2:1) | Igual | +2–3 días | Cautela con umbral; prioridad base |
| **Intermedio (3–7 años)** | Estándar (78 % Z1-Z2) | Estándar | Estándar | Estándar | Perfil referencia |
| **Avanzado/Elite (7+ años)** | -5 % Z1, +5 % Z3 | -5 % Z1-Z2, +5 % Z4 | +5 % Z5+ | -2–3 días | Tolera más umbral/intensidad |

### Variación por distancia

| Distancia | Base | Construcción | Peak | Nota |
|-----------|------|------|------|------|
| **Sprint** | 75 % Z1, 20 % Z3, 5 % Z5+ | Aumento Z5+ a 10–12 % | Mitad sesiones Z5+ | Menos Z3, más explosión |
| **Olímpico (estándar)** | 78 % Z1, 18 % Z3, 4 % Z5 | 65 % Z1, 20 % Z3, 15 % Z4-Z5 | 55 %, 15 %, 30 % Z4-Z5 | Perfil referencia |
| **70.3** | 80 % Z1, 17 % Z3, 3 % Z5 | 70 % Z1, 22 % Z3, 8 % Z4 | 60 %, 20 %, 20 % Z2-Z4 | Más base, menos punta |
| **Ironman** | 82 % Z1, 15 % Z3, 3 % Z5 | 75 % Z1, 20 % Z3, 5 % Z4 | 65 % Z1, 25 % Z2-Z3, 10 % Z4 | Z3 como resistencia, no umbrales cortos |

---

## 9. Fuentes

### Literatura foundacional

- **Issurin, V. B.** (2008). *Block Periodization: Breakthrough in Sport Training*. Ultimate Athlete Concepts. — Modelo de mesociclos especializados y residualidad.
- **Seiler, S., et al.** (2010). *Polarized Training Intensity Distribution is "Real"* — IJSPP. — Comparativa empírica polarizado vs. alternativas.
- **Stöggl, T., & Sperlich, B.** (2014). *Polarized Training Has Greater Impact on Key Endurance Variables than Threshold, High Intensity, or High Volume Training*. — Frontiers. — 16-week study (N=40).
- **Halson, S. L., Bridge, M. W., Meeusen, R.** (2003). *Effects of Carbohydrate Supplementation on Performance and Recovery During Intense Intermittent Exercise*. — J Sport Sci Med. — Load-recovery cycles.

### Applied research (triathlon/multi-sport)

- **Seiler, S., & Kjerland, G. Ø.** (2006). *Quantifying training intensity distribution in elite endurance athletes: is there evidence for an "optimal" distribution?* — Scand J Med Sci Sports. — Shows pyramidal/threshold-inclusive works in triathletes.
- **Laursen, P. B., & Jenkins, D. G.** (2002). *The Scientific Basis for High-Intensity Interval Training*. — Sports Med. — Z5-Z6 periodization windows.
- **Friel, J.** (2014). *Triathlon Training Bible* (2nd ed.). VeloPress. — Applied periodization models (Friel es base para muchos metodistas actuales).

### Comparativas y meta-análisis

- **Pincheira et al.** (2022). *Polarized and Pyramidal Training Intensity Distribution: Relationship with a Half-Ironman Distance Triathlon Competition*. PMC6873141. — No significativa diferencia entre atletas recreativos; Pirámidal tolera mejor fatiga acumulada.
- **Stögl et al.** (2018). *Response of Trained Runners to Long-Term Periodized Training*. — Confirma que umbral iterativo (pirámidal) acelera FTP en etapa temprana.
- **TrainingPeaks/Enduro IQ metaanalysis (2023):** Atletas <10 h/sem → pirámidal; >15 h/sem → polarizado competitivo.

### Principios generales (sin estudio único definitivo)

- **Mesociclos de 2–4 semanas:** Issurin; confirmado empíricamente en triatlón.
- **Taper por distancia:** Convención de coaching (Friel, Bompa, Matveyev); datos cualitativos.
- **Distribución Z1-Z2 78 %:** Derivada de Seiler + aplicaciones prácticas (no hay estudio que diga exactamente "78 %").
- **Descarga 3:1 o 2:1:** Modelo Matveyev/Issurin; tolerancia empírica.

---

## 10. Resumen ejecutivo para el motor IA

**Filosofía clave:** Pirámidal es "intermediario": más estructura que polarizado (tiene bloques Issurin), pero menos dogmático (mantiene Z3-Z4). Ideal para recreativos (6–12 h/sem) y multi-deporte. El umbral se cultiva como capacidad, no se evita. Tapers son cortos pero decisivos.

**Inputs obligatorios para plan:**
- Distancia objetivo (Sprint → Ironman).
- Horas/semana disponibles.
- Nivel (recreativo/intermedio/avanzado).
- Semanas de preparación.

**Outputs:**
- % de cada fase (base/construcción/peak/taper).
- % de cada zona por mesociclo.
- Patrón de semana tipo (disciplinas, sesiones/semana).
- Regla de descarga automática.
- Taper por distancia.

---

**Última revisión:** 2025-06-24  
**Estado:** Publicado (listo para integración en motor IA)
