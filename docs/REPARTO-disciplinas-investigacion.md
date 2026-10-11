# Reparto de volumen por disciplina y fase — investigación + regla por defecto

> **Para qué**: el motor de periodización ya resuelve el **% por zona** (de la metodología).
> Lo que faltaba es el **reparto por DISCIPLINA por fase** (cuántas sesiones de
> natación/bici/carrera por semana, y % de horas), que alimenta la "foto"
> (`microcycle_plan_volume`) y el resolver híbrido (regla determinista + IA afina).
>
> Fuente: investigación web (3 agentes, jun-2026) sobre Friel, Dixon/Purplepatch,
> 80/20 (Fitzgerald), Sutton, Daniels, Pfitzinger, Hanson, TrainingPeaks, fuentes
> ES (Cejuela/Planeta Triatlón/Mundo Entrenamiento). Números marcados `[inf]` son
> inferencias, no cifras citadas literalmente. **Pendiente de validar por el
> entrenador** (va al cuestionario de metodología).

---

## 1. TRIATLÓN — % de horas y sesiones/semana por disciplina

Patrón transversal (alta confianza, múltiples fuentes): **la bici domina (45–62 %)**,
natación 20–35 %, carrera 15–35 %. La **carrera sube hacia el pico** (especificidad);
la bici baja un poco. Sesiones ≈ **3 por disciplina** como baseline age-grouper
competitivo; lo que cambia entre fases es la duración y la intensidad, no tanto el número.

Notación de celda: `% horas (sesiones/sem)`. Atleta age-grouper competitivo, volumen medio.

### Tabla canónica de % de TIEMPO — la que usa el motor (validada jun-2026)

Reconciliada y **normalizada a 100 % por fila** (las tablas de rangos de abajo son la
investigación de respaldo, con una inversión sprint↔olímpico en natación que aquí se
corrige). Es la que implementa `resolveDisciplineHours` (`TRI_TIME_SHARE` en
`lib/periodization/discipline-volume.ts`). **Monótona**: la natación baja y la bici sube
con la distancia; la carrera se mantiene ~28–30 %. La bici gana ~5 pp de base→pico a
costa de la natación.

| Distancia | Fase (Base / Build / Peak / Taper) | Nat | Bici | Car |
|---|---|---|---|---|
| Sprint | B / Bu / P / T | 25 / 22 / 20 / 22 | 45 / 48 / 50 / 48 | 30 / 30 / 30 / 30 |
| Olímpico | B / Bu / P / T | 25 / 22 / 20 / 22 | 45 / 50 / 52 / 48 | 30 / 28 / 28 / 30 |
| 70.3 | B / Bu / P / T | 18 / 15 / 14 / 16 | 52 / 57 / 58 / 54 | 30 / 28 / 28 / 30 |
| Ironman | B / Bu / P / T | 13 / 11 / 10 / 12 | 57 / 61 / 62 / 58 | 30 / 28 / 28 / 30 |

**Modelo de horas = presupuesto + relleno** (estándar Friel / TrainingPeaks / intervals.icu):
- **Fórmula de siembra:** `planned_duration_s[disc] = weekly_hours_target × phase_volume[fase] × %tiempo[disc][fase] × micro_type_factor × 3600`.
- Las horas totales vienen del **dato real del atleta** (`athletes.weekly_hours_target`), **no** del nivel. El nivel solo es fallback (tri: 7 / 11 / 18 h por tier principiante/competitivo/élite; running: 3.5 / 6 / 11 h).
- **`phase_volume[fase]`** periodiza el VOLUMEN macro (el % solo cambia el reparto, suma 100% por fila): **base 0.85 · build 1.0 · peak 0.9 · taper 0.5** (build = semana de referencia = `weekly_hours_target`; el taper recorta ~50%, consenso 40‑60%). Sin esto el taper tendría el MISMO volumen que la base — "un taper que no es taper". Validado por el eval `scripts/eval/plan-quality.ts` (archivo 2026-10-11-scripts-versionados).
- `micro_type_factor` reusa los factores de microciclo (CARGA 1.0, AJUSTE 0.8, IMPACTO 1.1, REC 0.5, RECU 0.4): una semana de recuperación recibe menos horas. Se combina con `phase_volume` (macro × micro).
- El **%** es el PRESUPUESTO que decide cuánto dura cada entreno; las horas reales finales las "mandan" los entrenos (su suma debe cuadrar con el presupuesto, tolerancia **±10 %**).
- **Frecuencia ≠ horas**: la natación es muchas sesiones pero poco % de tiempo (en Ironman ~36 % de las sesiones pero ~10 % del tiempo) — por eso no se puede derivar horas del nº de sesiones, y son dimensiones separadas.
- Capa de sesiones (v2): al generar los entrenos, la sesión larga ≈ 35 % de las horas de bici/carrera (natación más plana ~25 %); el resto repartido ~igual; la intensidad la fija la rejilla de zonas.

### Sprint (750 / 20 / 5)
| Fase | Natación | Bici | Carrera |
|---|---|---|---|
| Base | 25–30 % (3) | 45–50 % (3) | 20–25 % (3) |
| Construcción | 20–25 % (3) | 50–55 % (3) | 20–30 % (3) |
| Pico | 20–25 % (3) | 45–50 % (2–3) | 30–35 % (3) |
| Taper | 15–20 % (2) | 35–40 % (2) | 25–30 % (2) |

### Olímpico (1.5 / 40 / 10)
| Fase | Natación | Bici | Carrera |
|---|---|---|---|
| Base | 30–35 % (3) | 45–50 % (3) | 15–20 % (3) |
| Construcción | 25–30 % (3–4) | 50–55 % (3) | 20–25 % (3) |
| Pico | 25–30 % (3) | 45–50 % (3) | 25–35 % (3) |
| Taper | 20–25 % (2) | 40–45 % (2) | 25–30 % (2) |

### Medio / 70.3 (1.9 / 90 / 21.1)
| Fase | Natación | Bici | Carrera |
|---|---|---|---|
| Base | 25–30 % (3) | 50–55 % (3–4) | 15–20 % (3) |
| Construcción | 20–25 % (3–4) | 55–60 % (3–4) | 20–25 % (3–4) |
| Pico | 20–25 % (3) | 50–55 % (3) | 25–35 % (3–4) |
| Taper | 15–20 % (2) | 45–50 % (2) | 25–35 % (2) |

### Ironman / larga (3.8 / 180 / 42.2)
| Fase | Natación | Bici | Carrera |
|---|---|---|---|
| Base | 20–25 % (3–4) | 55–60 % (4) | 15–20 % (3) |
| Construcción | 18–22 % (3–4) | 58–62 % (4) | 18–25 % (3–4) |
| Pico | 18–20 % (3) | 50–55 % (3) | 30–35 % (4) |
| Taper | 15–18 % (2) | 45–50 % (2) | 30–35 % (3) |

**Lecturas clave**: la bici manda en horas en todas las distancias (es el segmento
más largo y el de mejor relación carga/lesión). La natación se entrena por
**frecuencia** (técnica), no por volumen. La carrera se "guarda" y sube en
construcción/pico (impacto → no se puede rampar pronto). Cuanto más larga la prueba,
más peso de bici en base y más subida de carrera hacia el pico.

### Por qué la natación exige mínimo 3 sesiones/semana

La natación es una disciplina de **frecuencia**, no de volumen. El "feel for the water"
y el patrón motor se degradan rápido con baja frecuencia; un cambio técnico tarda
**6–7 meses** en consolidarse. Sin regularidad, el atleta llega a la T1 peleando con
el agua en lugar de fluir.

- **Mínimo**: 3 nados/semana para cualquier atleta comprometido (age-grouper competitivo).
  Con 2 sesiones el atleta "mantiene" pero no mejora técnica ni feel.
- **Sweet spot age-grouper competitivo**: 3–4 sesiones. El 4.º nado ideal es corto,
  fácil y técnico (drill-focused), sin carga aeróbica extra. [inf]
- **Élite / pro**: 5–6 sesiones. Cody Beals (pro canadiense, referencia pública) reporta
  ~6 nados/semana, ≈ 21 km/semana. `[inf datos propios publicados]`
- **Razón fisiológica**: la técnica de natación es el mayor limitante del age-grouper;
  la economía en agua se construye solo con repetición frecuente del patrón motor.

*Fuentes*: USA Triathlon Development guidelines, Scientific Triathlon (Mikael Eriksson),
Trisutto / Brett Sutton (enfatiza frecuencia sobre volumen), MOTTIV (planes por nivel),
Cody Beals (blog/entrevistas), Effortless Swimming (Brenton Ford).

---

## 2. CORREDOR PURO — sesiones/semana por fase

Notación: rodajes fáciles / sesiones de calidad / tirada larga · (% fácil / % calidad).

| Distancia | Base | Construcción | Pico | Taper |
|---|---|---|---|---|
| 5k | 3–4 fácil / 0–1 cal / larga 8–10k · 90/10 | 2–3 / 2 (I+T) / 10–14k · 70/30 | 2–3 / 2 (ritmo 5k) / 10–12k · 70/30 | 2–3 / 1–2 / 8–10k · 85/15 |
| 10k | 3–4 / 0–1 / 8–12k · 90/10 | 3 / 2–3 (R+T) / 10–14k · 75/25 | 2–3 / 2–3 (I+T) / 10–12k · 70/30 | 2–3 / 1–2 / 8–10k · 80/20 |
| Media | 3 / 0–1 / 8–10k · 80/20 | 3 / 1–2 (T+I) / 12–16k · 70/30 | 3 / 1–2 (ritmo media) / 16–19k · 65/35 | 3 / 1–2 / 8–10k · 75/25 |
| Maratón | 3–4 / 0–1 / 10–14k · 90/10 | 4–5 / 1–2 (M+T) / 14–20k · 72/28 | 4–5 / 1–2 (M+I) / 16–22k · 67/33 | 3–4 / 1 / 6–10k · 80/20 |

Pacos de Daniels: E (fácil 65–78 % VO₂máx), M (maratón), T (umbral 88–92 %),
I (intervalo 95–100 %), R (repetición, economía). Discrepancia notable: **tirada
larga** maratón → Pfitzinger 25–35 km vs **Hanson la capa a 26 km** (modelo de
fatiga acumulada con más volumen entre semana).

---

## 3. Factores moduladores (escalado)

**a) Nivel/experiencia** (Friel): principiante ≈ 6–8 sesiones/sem en total (−1 por
disciplina respecto al competitivo, mínimo 2/disc); competitivo (age-grouper) 9–12 sesiones
= **la tabla §1 como referencia** (la intensidad específica ya pesa tanto como el volumen);
élite +1–2 sobre la tabla (natación hasta 5–6 nados/sem, carrera hasta 4–5/sem), total
12–16 sesiones/sem. Mínimo transversal para competitivos: **3 nados/sem, 2 por
disciplina en bici y carrera** (ver nota de frecuencia de natación, arriba).

**b) Presupuesto de horas → sesiones por disciplina** (triatlón, atleta equilibrado):
| Horas/sem | Nat | Bici | Carrera |
|---|---|---|---|
| 4–6 (sprint) | 2 | 2 | 2 |
| 6–8 (olímpico base) | 2 | 2 | 2–3 |
| 10–12 (olímpico pico) | 2–3 | 2–3 | 3 |
| 12–14 (70.3) | 2–3 | 2–3 | 3–4 |
| 15–20 (Ironman) | 2–3 | 3–4 | 3–4 |

**c) Limiter / disciplina más floja** (Friel, Scientific Triathlon): a la disciplina
débil se le da **+1–2 de FRECUENCIA, no volumen** (evita lesión por impacto en
carrera; técnica en natación), típicamente un bloque de 4–6 semanas con +20–30 % de
tiempo, luego se reequilibra. Pero solo si esa debilidad **limita de verdad** el
rendimiento en la prueba (no entrenar toda debilidad). Matiz: equilibrar con la
**especificidad** (la disciplina que más pesa en el evento). Ejemplo (olímpico 10 h,
equilibrado 3N/5B/2R → si flojea natación: 4N/4B/2R; si flojea bici: 2N/6B/2R).

---

## 4. Regla por defecto propuesta para el motor (resolver determinista)

Entrada: `modalidad/distancia`, `fase`, `horas_semanales`, `niveles por disciplina`.
Salida: `sesiones/semana por disciplina` (luego escaladas por tipo de microciclo:
CARGA ×1.0, IMPACTO ×1.1, AJUSTE ×0.8, REC ×0.5, RECU ×0.4).

1. **Base de sesiones** = por (modalidad × fase) de las tablas §1/§2, tier age-grouper
   competitivo como referencia.
2. **Escalar por horas** (§3b) y por **nivel** (§3a): principiante → −1/disc (mínimo
   2/disc en bici y carrera, **mínimo 3 en natación**); competitivo = tabla; élite → +1–2.
3. **Mínimo de natación = 3 sesiones/semana** para todo atleta competitivo; solo
   el principiante puede bajar a 2 en una fase de base/taper. La natación no se recorta
   igual que las otras disciplinas (es frecuencia, no volumen).
4. **Limiter** (§3c, opcional): +1 frecuencia a la disciplina con nivel más bajo,
   respetando los mínimos y sin pasarse de las horas.
5. **Carrera pura** → 100 % carrera, repartido en fácil/calidad/larga (§2).
6. La **IA afina** dentro de estos límites (no cambia la estructura; ajusta números
   dentro del envelope); el entrenador puede override en la foto.

---

## 5. Discrepancias / huecos

- Friel: las **tablas exactas de %** no están públicas (su criterio se infiere de la práctica).
- Sutton (periodización inversa): a veces 4 sesiones de bici/sem; 80/20 mantiene 2–3.
- TriDot/ECOs-Cejuela: algoritmos propietarios / no accesibles directamente; el
  patrón ES observado (nat→bici→carrera secuencial) coincide con el consenso.
- Magnitud del taper: consenso 40–60 % de reducción de volumen en 2–3 semanas.

## Fuentes (principales, verificadas por los agentes)
- 80/20 Endurance / Fitzgerald · TrainingPeaks (balancing swim-bike-run; 34.731 sesiones AG; periodización)
- Joe Friel (training for advanced athletes; limiters) · Scientific Triathlon (diseño de plan; limiter)
- TrainerRoad (planes por distancia) · Trisutto (Sutton) · MOTTIV (por nivel)
- Jack Daniels (Running Formula) · Pfitzinger (Advanced Marathoning) · Hanson · Luke Humphrey
- ES: Endurance Group (polarizado), Mundo Entrenamiento, Planeta Triatlón, Crown Sport Nutrition

_(URLs completas en el historial de la investigación / engram.)_
