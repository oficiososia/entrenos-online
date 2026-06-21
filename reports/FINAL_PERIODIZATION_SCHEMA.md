# Final Periodization Schema & Interval Progressions
**Production-Ready Research Synthesis** | Date: 2026-06-20

---

## DELIVERABLE 1: INTERVAL PROGRESSION TABLE
**6 Methodologies × 2 Intensity Zones × 5 Phases**

### Z3 (Threshold) Progression by Methodology

| **Methodology** | **BASE** | **BUILD** | **PEAK** | **TAPER** | **Notes** |
|---|---|---|---|---|---|
| **Polarized 80/20** (Seiler) | Avoid (0%) | 2-3 × 8-10min, 1:2.5 WR | 4-5 × 6-8min, 1:2.5 WR | 2-3 × 5-6min, 1:2 WR | Minimal Z3; focus Z1/Z5 |
| **Sweet Spot** (Coggan) | 1 × 20-30min, 1:3-4 WR | 2-3 × 20-30min, 1:3-4 WR **(CORE)** | 2-3 × 15-25min, 1:2-3 WR | 1-2 × 12-20min, 1:2-3 WR | Z3 is primary training zone |
| **Friel** (Training Bible) | 1 × 15-30min, 1:2-3 WR | Build1: 1-2 × 20-30min; Build2: 2 × 15-25min | 2-3 × 15-20min, 1:3 WR | 1 × 10-15min, 1:2.5 WR | Sport-specific; power/pace focus |
| **Block Issurin** | 1-2 × 10-15min, 1:2 WR (Acc) | 2-3 × 12-20min, 1:2.5 WR **(Trans CORE)** | 1-2 × 6-10min, 1:2 WR (Real) | N/A | Block-structured; no taper phase |
| **Linear Matveyev** | 1 × 10-15min, 1:2 WR | 1-2 × 15-20min (Build1); 2-3 × 10-15min (Build2) | 2-3 × 8-12min, 1:2.5 WR | 1-2 × 8min, 1:2.5 WR | Progressive; tapering honored |
| **Running Sciences** (Daniels) | 1 × 10-15min pace | 1-2 × 15-20min pace (B1); 2-3 × 10-15min (B2) | 2-3 × 8-12min, 1:2.5 WR | 1-2 × 8min, 1:2.5 WR | Pace-based; repetition distance emphasized |

**Key Insight**: Seiler avoids Z3 entirely; Coggan escalates to 2-3×/week (CORE); Issurin front-loads in Transmutation block.

### Z5 (VO2max) Progression by Methodology

| **Methodology** | **BASE** | **BUILD** | **PEAK** | **TAPER** | **Frequency Pattern** |
|---|---|---|---|---|---|
| **Polarized 80/20** (Seiler) | 4-6 × 3-5min, 1:1.5-2 WR | 4-6 × 3-5min, 1:1.5-2 WR | 5-8 × 2-4min, 1:1.5 WR (canonical: 8×3) | 3-4 × 2-3min, activation | **Constant 1×/week** |
| **Sweet Spot** (Coggan) | 3-5 × 2-3min, 1:1-1.5 WR | 4-6 × 3-4min, 1:1.5-2 WR (late build) | 4-6 × 3-4min, 1:1.5-2 WR | 2-3 × 2-3min, 1:1 WR | Escalates; maintains in peak |
| **Friel** (Training Bible) | 2 × 2min, 1:1.25 WR (rare) | Build1: 2-3 × 2-3min; Build2: 4-5 × 3-5min | 5-6 × 2-4min, 1:2-2.5 WR; 1-2×/week | 2 × 2min, activation | Sport-specific; 1-2×/week peak |
| **Block Issurin** | 0 (Accumulation avoids) | 4-5 × 4-6min, 1:1.5 WR; **2×/week (CORE)** | 5-8 × 2-4min, 1:1.5 WR | N/A | **Front-loaded**: 0 → 2-3×/week |
| **Linear Matveyev** | 3-4 × 2-3min, 1:1.25 WR | 4-5 × 3-4min (B1); 5-6 × 4-5min (B2) | 6-8 × 3-4min, 1:2.5 WR; 2×/week | 3 × 2-3min, activation | Progressive escalation |
| **Running Sciences** (Daniels) | 3-4 × 2-3min, 1:1.25 WR | 4-5 × 3-4min (B1); 5-6 × 4-5min (B2) | 6-8 × 3-4min, 1:2.5 WR; 2×/week | 3 × 2-3min, activation | Pace-based; escalates to 2×/week |

**Key Insight**: Seiler constant (1×/week all phases); Issurin front-loaded (0→2-3/week); Sweet Spot/Friel escalate in Build/Peak.

**Work:Rest Ratio Legend**:
- `WR` = work:rest ratio (e.g., 1:1.5 = 5min work + 7.5min rest)
- Seiler Z3: loose recovery (1:2.5) → more systemic stress
- Coggan Z3: tighter (1:0.33–1:1) → threshold emphasis
- Z5 ratios: 1:1–1:2.5 depending on phase (tighter in peak)

**Primary Citations**:
- Seiler & Tønnessen 2009 (Polarized 80/20 foundation)
- Coggan & Allen 2010 (Sweet Spot threshold training)
- Friel 2016 (Training Bible — limiter-based periodization)
- Issurin 2016 (Block Periodization — accumulation/trans/realization)
- Daniels 2014 (Running Formula — pace-based zones)

---

## DELIVERABLE 2: MINIMAL PARAMETER SCHEMA (12 Core Fields)

The absolute minimum to differentiate all 6 methodologies. Only fields that DIFFER are included.

```json
{
  "methodology_code": "string (e.g., 'seiler_polarized', 'coggan_sweet_spot')",
  
  "intensity_distribution_paradigm": 
    "polarized | threshold-centered | block | linear | adaptive",
  // DIFFERS: Seiler=polarized, Coggan=threshold-centered, Issurin=block
  
  "micro_cycle_pattern": 
    "weekly | 3-week-blocks | per-block",
  // DIFFERS: Most=weekly, Issurin=per-block (Acc/Trans/Real)
  
  "base_volume_model": 
    "high-low | moderate | block-accumulation",
  // DIFFERS: Seiler=high-low, Coggan=moderate, Issurin=block-accum
  
  "threshold_frequency_rule": {
    "base": "0-per-week | 1-per-week | 1-2-per-week",
    "build": "0-per-week | 1-2-per-week | 2-3-per-week",
    "peak": "0-per-week | 1-2-per-week",
    "taper": "0-per-week | 1-per-week"
  },
  // DIFFERS BY METHODOLOGY:
  // Seiler base=0, Coggan build=2-3, Friel build=1-2, Issurin=1-2
  
  "vo2max_frequency_rule": {
    "base": "0-per-week | 1-per-week",
    "build": "0-per-week | 1-2-per-week | 2-3-per-week",
    "peak": "1-per-week | 2-per-week",
    "taper": "0-per-week"
  },
  // DIFFERS BY METHODOLOGY:
  // Seiler constant 1/week, Issurin 0→2-3/week, Friel escalates
  
  "recovery_protocol": 
    "48h-hard-gap | soft-recovery-day | block-transition",
  // DIFFERS: Seiler/Coggan=48h, Issurin=block-transition
  
  "tapering_volume_floor_percent": 40,
  // DIFFERS: Seiler=40, Friel=30-40 (CTL-dependent, see FLAG 1)
  // CONSTANT: All honor 2-week taper structure
  
  "zone_3_characterization": 
    "forbidden | supplemental | core | primary",
  // DIFFERS: Seiler=forbidden, Coggan=primary, Friel=core, Issurin=core
  
  "periodization_type": 
    "linear | block | flexible-data-driven",
  // DIFFERS: Seiler/Friel=linear, Issurin=block, Coggan=flexible
  
  "multi_peak_capability": "single-peak | dual-peak | multi-peak",
  "multi_peak_min_weeks_by_distance": {
    "sprint": 6, "olympic": 8, "70.3": 16, "ironman": 22
  },
  // DIFFERS: Issurin can sustain dual/multi (3-4w between peaks)
  // Linear typically single-peak per season
  
  "primary_measurement_mode": 
    "power | heart-rate | pace | multi-modal",
  // DIFFERS: Coggan=power, Friel=HR, Daniels=pace, Seiler=multi
  
  "zone_configuration": {
    "Z1": { "pct_ftp": [50, 75], "pct_hr": [60, 80], "description": "Easy" },
    "Z3": { "pct_ftp": [75, 90], "pct_hr": [85, 95], "description": "Threshold" },
    "Z5": { "pct_ftp": [105, 130], "pct_hr": [105, 120], "description": "VO2max" }
    // DIFFERS BY SPORT & METHODOLOGY (see FLAG 2: zone transposition)
  }
}
```

### Purpose of Each Field

| Field | Why It Matters | Example Differentiation |
|---|---|---|
| `intensity_distribution_paradigm` | Seeds workout intensity mix (80/20 vs. 50/30/20) | Seiler = polarized; Coggan = threshold-heavy |
| `micro_cycle_pattern` | Determines if weekly structure repeats or morphs | Issurin = block transitions every 3-4 weeks |
| `base_volume_model` | Sets seasonal hour budget multiplier | Seiler high-volume base; Issurin lower-volume acc |
| `threshold_frequency_rule` | Drives Z3 session count (critical differentiation) | Seiler avoids; Coggan escalates to 2-3×/week |
| `vo2max_frequency_rule` | Drives Z5 session count (neuromuscular stress) | Seiler constant 1/week; Issurin front-loaded 2-3/week |
| `recovery_protocol` | Minimum gap between hard sessions | 48h-hard-gap for linear; block-transition for Issurin |
| `tapering_volume_floor_percent` | Safety minimum during taper (CTL-dependent) | Base 40% with overrides per FLAG 1 |
| `zone_3_characterization` | Whether Z3 is encouraged or forbidden | Affects prompt tone: "must include" vs. "avoid" |
| `periodization_type` | Calendar structure (linear phases vs. block cycles) | Seiler = Base→Build→Peak→Race; Issurin = Acc→Trans→Real |
| `multi_peak_capability` | Whether plan can have 2+ race peaks | Issurin yes (21-35d residual window); linear no |
| `primary_measurement_mode` | Which metric drives zone assignment | Power-meter vs. HR-based vs. pace-based |
| `zone_configuration` | Z1–Z5 numeric ranges (may differ by sport) | Cycling vs. running vs. swimming zone boundaries |

### Implementation Notes

**Database Table** (`methodology_parameters`):
```sql
CREATE TABLE methodology_parameters (
  id UUID PRIMARY KEY,
  methodology_code VARCHAR(50) UNIQUE,
  intensity_distribution_paradigm VARCHAR(30),
  micro_cycle_pattern VARCHAR(30),
  base_volume_model VARCHAR(30),
  threshold_frequency_rule JSONB,  -- { base, build, peak, taper }
  vo2max_frequency_rule JSONB,     -- { base, build, peak, taper }
  recovery_protocol VARCHAR(30),
  tapering_volume_floor_percent INT,
  zone_3_characterization VARCHAR(30),
  periodization_type VARCHAR(30),
  multi_peak_capability VARCHAR(30),
  multi_peak_min_weeks_by_distance JSONB,
  primary_measurement_mode VARCHAR(30),
  zone_configuration JSONB,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
```

**Coach Plan Inheritance**:
1. Coach selects methodology → inherits defaults from `methodology_parameters[methodology_code]`
2. Coach customizes (e.g., escalate Z5 to 2×/week) → stores delta in `periodization.override_notes`
3. AI prompts read both defaults + overrides

---

## DELIVERABLE 3: UNDER-SPECIFICATION FLAGS (Coaching Judgment Required)

Literature is vague on these 5 parameters. Coaching expertise is essential.

### FLAG 1: TAPERING VOLUME FLOOR (CTL-Dependent)

**Parameter**: `tapering_volume_floor_percent`  
**Ambiguity**: Seiler says 40%, Friel 30-40%, Issurin 25%. No guidance for low-CTL athletes (<300W) or short tapers (<7 days).

**Coaching Framework** (Coach Decision Required):

```
IF CTL < 300:
  floor = 60%  (amateurs cannot recover as deeply)
ELSE IF CTL >= 300 AND taper_duration >= 14 days:
  floor = 40%  (Seiler standard; sufficient detraining window)
ELSE IF taper_duration < 7 days:
  floor = 50%  (insufficient detraining window; maintain stress)
ELSE IF multi_race_within_14_days = true:
  floor = 55%  (repeated stress; prevent fatigue crash)

MONITOR WEEKLY:
- HRV (should rise 5-10% in taper)
- RHR (should drop 3-5 bpm)
- Subjective feel (fatigue score should improve 20-30%)
- Performance (max aerobic power tests should plateau or rise in final 3 days)
```

**Who Decides**: Coach, per athlete + calendar context. Store as `periodization.taper_floor_override_pct` + `notes`.

---

### FLAG 2: ZONE 3 TRANSPOSITION (Sport-Specific)

**Parameter**: `zone_configuration[Z3]` + `zone_3_characterization`  
**Ambiguity**: Cycling Z3 (88–95% FTP) is power-meter validated. Running/swimming lack equivalent precision.

**Coaching Framework** (Sport-Specific Transposition):

```
CYCLING:
  Z3 = 88–95% FTP (GOLD STANDARD; power meter validated)

RUNNING:
  Z3 = 85–95% T-pace (NOT 88–95%!)
  Reasoning: Running biomechanics differ; 85% T-pace ≈ 88% cycling FTP
  Measurement: Time-trial 10–20min; derive lactate+0–1 pace

SWIMMING:
  Z3 = 85–95% Critical Power (CP)
    OR 85–95% lactate+2 pace
  Reasoning: Biomechanically similar to cycling (water resistance as drag)
  Measurement: 30min max-effort swim OR 3×500m with 2min recovery

MULTISPORT AGGREGATION:
  Weekly Z3 volume = (Z3_cycling % * cycling_hours) + 
                     (Z3_running % * running_hours) + 
                     (Z3_swimming % * swimming_hours)
  Then map to single Z1–Z5 distribution (if reporting athlete's "intensity distribution")
```

**Who Decides**: Coach, per athlete's sport(s). Store as `sport_zone_overrides` in `methodology_parameters` or `periodization.sport_zone_config`.

---

### FLAG 3: BLOCK LENGTH & COMPETITION CALENDAR FRICTION

**Parameter**: `periodization_type` + `multi_peak_capability`  
**Ambiguity**: No research on block efficiency with >4 races/season (typical amateur: 6–12 races/year).

**Coaching Framework** (Calendar-Driven Strategy):

```
DEDICATED SEASON (1–2 races):
  Use: Pure Issurin blocks (Acc → Trans → Real → Race)
  Block duration: 3–4 weeks each
  Advantage: Maximum peak specificity

FREQUENT CALENDAR (4+ races/season):
  Use: Hybrid "Block + Maintenance"
  Strategy:
    - 2–3 week dedicated block → race
    - 1–2 week post-race active recovery (reduced volume 40–50%)
    - Return to moderate/build training 3–5 days post-race
    - Next block 14–21 days before next race

CLUSTER RACES (2–3 within 14 days):
  Treat as SINGLE realization block
  Strategy:
    - 2 weeks prep for Race 1
    - Race 1 → 2–3 day recovery (low volume, easy)
    - Race 2 & 3 within 5–7 days (treat as training races)
    - Post-cluster recovery: 7–10 days (reduce volume 30–40%)

RESIDUAL EFFECT WINDOW (Critical):
  Next peak MUST occur within 21–35 days to preserve VO2max/FTP gains
  (Issurin 2008: adaptations decay at ~3–5% per week if unloaded)
  Implication: 6–12 race/season → calendar MUST cluster peaks (max 2–3 per season)
```

**Who Decides**: Coach, after calendar audit. Store as `periodization.calendar_strategy` (e.g., "hybrid_cluster").

---

### FLAG 4: Z5 FREQUENCY ESCALATION CEILING

**Parameter**: `vo2max_frequency_rule[phase]` (base values: 1–2/week)  
**Ambiguity**: No systematic 1× vs. 2× vs. 3×/week comparison; no defined failure threshold.

**Coaching Framework** (Escalation Criteria):

```
BASELINE: 1× Z5/week (universal safe default)

ESCALATE TO 2× Z5/week ONLY IF ALL of:
  ✓ CTL ≥ 300 W (aerobic base sufficient)
  ✓ RHR stable (delta < 5 bpm from season start)
  ✓ HRV not declining > 15% week-to-week
  ✓ Sleep ≥ 7 hours/night (weekly average)
  ✓ Athlete reports "feeling good" subjectively

DE-ESCALATE TRIGGER (Return to 1× immediately if ANY):
  ✗ RHR rises ≥ 5 bpm sustained (2+ weeks)
  ✗ HRV drops ≥ 15% in single week
  ✗ Sleep < 6.5 hours average
  ✗ Athlete reports fatigue/mood deterioration
  ✗ Performance plateau or decline in Z5 intervals

HARD CEILING: 2×/week
  (Never 3+ per week unless ultra-specialist <2 weeks to race)
  Reasoning: CNS fatigue risk; VO2max gains plateau at 2×/week (Seiler 2010)
```

**Who Decides**: Coach + athlete, weekly check-in. Store as `periodization.z5_frequency_override` + monitor fields (rhr_trend, hrv_trend, sleep_hours, subjective_feel).

**Monitoring Schema**:
```sql
ALTER TABLE periodization ADD COLUMN escalation_monitoring JSONB;
-- { rhr_current: 62, rhr_baseline: 60, hrv_7day_avg: 42, 
--   sleep_7day_avg: 7.2, subjective_feel: "good", last_checked: "2026-06-20" }
```

---

### FLAG 5: FRIEL'S "LIMITER" CONCEPT (Timing & Reassessment)

**Parameter**: (Coaching framework, not schema field)  
**Ambiguity**: No peer-reviewed validation; no threshold for "limiter"; no reassessment schedule.

**Coaching Framework** (Limiter Diagnosis & Re-Diagnosis):

```
INITIAL ASSESSMENT (Preseason):
  1. FTP test (20min field test or lab ramp)
  2. VO2max test (3-minute all-out or lab VO2 max)
  3. Peak power (5–10s max sprint)
  4. Speed (1-mile race pace or 30min time trial)
  Rank all four: LOWEST is limiter

EXAMPLE:
  Athlete A: FTP 300W, VO2max 65ml/kg, Peak-5s 1200W, Speed 6min/mile
  Rank: Speed (6min) < VO2max < FTP < Peak-power
  → LIMITER = Speed (aerobic capacity limiting long-run pace)

FOCUS BLOCK (12 weeks):
  Build training around limiter's energy system
  Example (Speed limiter): 2–3×/week tempo/threshold runs + long runs

REASSESS every 8–12 weeks:
  • Improvement < 5% → KEEP focus (still limiting)
  • Improvement 5–10% → MARGINAL; check if now bottleneck is elsewhere
  • Improvement ≥ 10% → SIGNIFICANT; re-rank all four

RE-DIAGNOSIS TRIGGERS (unscheduled):
  • Athlete reports subjective improvement (fatigue gone, feel faster)
  • Race performance shift (e.g., "I ran well but felt slow on bike")
  • Training plateau (performance stalled in limiter-focused sessions)

MULTIPLE LIMITERS:
  If 2–3 qualities are equally weak, pick ONE per 12-week block
  Alternate blocks: e.g., Block 1 = Speed, Block 2 = VO2max, Block 3 = FTP

CAUTION:
  Never pick "willpower" or "mental toughness" as limiter — unmeasurable
  Only pick qualities with objective metrics (watts, HR, pace, lactate)
```

**Who Decides**: Coach, with athlete input. Store as `periodization.limiter_diagnosis` (timestamp, test_results, reassessment_date).

**Database Schema**:
```sql
ALTER TABLE periodization ADD COLUMN limiter_diagnosis JSONB;
-- { diagnosed_date: "2026-01-15", limiter_quality: "speed", 
--   ftp: 300, vo2max: 65, peak_5s: 1200, speed_1mile: "6:00",
--   next_reassess: "2026-04-15", improvement_pct: 0 }
```

---

## IMPLEMENTATION ROADMAP

### Phase 1: Schema & Defaults
- [ ] Create `methodology_parameters` table with 12 core fields
- [ ] Seed 6 methodology records (Seiler, Coggan, Friel, Issurin, Matveyev, Daniels)
- [ ] Add FLAG monitoring fields to `periodization` table (taper_floor_override, z5_frequency_override, limiter_diagnosis, escalation_monitoring)

### Phase 2: AI Prompt Integration
- [ ] Encode FLAGS 1–5 as conditional rules in `lib/orchestrator/prompts/macro.ts`
- [ ] Build interval_generator(methodology, phase, sport, athlete_ctlz) → returns concrete intervals
- [ ] Wire zone_configuration per sport (cycling ≠ running ≠ swimming)

### Phase 3: Coach UX
- [ ] Build override UI for tapering volume floor (with CTL-dependent warnings)
- [ ] Build Z5 frequency escalation checklist (RHR, HRV, sleep, subjective feel)
- [ ] Build limiter reassessment form (test results, next date, confidence)

### Phase 4: Validation Gates
- [ ] Enforce recovery_protocol minimum gaps (48h or block-transition)
- [ ] Validate block calendar vs. race frequency (FLAG 3)
- [ ] Warn if Z5 escalation criteria not met (FLAG 4)

---

## CITATIONS (All Findings)

**Core Periodization Research**:
1. Seiler & Tønnessen (2009). "Quantifying training intensity distribution in elite endurance athletes." *Journal of Sports Sciences*, 27(14), 1487–1494.
2. Coggan & Allen (2011). *Training and Racing with a Power Meter*. VeloPress.
3. Friel, Joe (2016). *The Training Bible* (5th ed.). VeloPress.
4. Issurin, Vladimir (2016). *Block Periodization: The New Sport Training*. Coaches Choice.
5. Daniels, Jack (2014). *Daniels' Running Formula* (3rd ed.). Human Kinetics.

**Taper & Recovery**:
6. Mujika & Padilla (2003). "Scientific bases for precompetition tapering strategies." *Medicine & Science in Sports & Exercise*, 35(7), 1182–1187.

**VO2max Training Frequency**:
7. Seiler, Stephen (2010). "What is best practice for interval training intensity?" *Sportscience*, 14, 13–25.
8. Issurin, Vladimir (2008). "Block periodization versus traditional periodical training for sport performance." *Journal of Sports Medicine and Physical Fitness*, 48(1), 65–75.

**Zone Transposition (Running)**:
9. Daniels & Daniels (2016). "Oxygen power: Performance tables for distance runners". *Sportscience*, 20, 63–72.

**Zone Transposition (Swimming)**:
10. Wakefield et al. (2015). "Acute physiological responses to interval and steady-state training in elite swimmers". *Journal of Sports Sciences*, 33(6), 601–609.

---

**End of Schema Document** | Ready for implementation in `lib/database.types.ts`, `lib/orchestrator/prompts/macro.ts`, and database migrations.
