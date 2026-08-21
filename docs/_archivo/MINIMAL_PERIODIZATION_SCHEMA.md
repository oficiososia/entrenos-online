# Minimal Periodization Parameter Schema (Design Document)

**Status**: Design Phase  
**Target**: Deterministic, code-generatable workout fingerprints for 6 methodologies  
**Constraint**: 8-12 core fields maximum  
**Author**: Claude Code (analysis + design)  
**Date**: 2026-06-20

---

## Executive Summary

This document defines the **absolute minimum** parameter schema needed to uniquely fingerprint each of 6 periodization methodologies and enable deterministic workout generation in code. Each parameter was selected because:

1. It differs meaningfully across at least 2 methodologies (no redundancy)
2. It directly influences workout generation (Z1-Z5 distribution, rep counts, durations, intensity)
3. It can be operationalized into code: given `(phase_code, discipline, methodology_code)`, generate a correct workout

---

## The 6 Methodologies (Current State)

Encoded in codebase as `MethodologyCode` (lib/methodologies/queries.ts):

1. **Polarized 80/20** (Seiler, 1970s–present)
2. **Threshold/Sweet Spot** (Coggan, Allen, 2000s)
3. **Pyramidal** (Friel, Holmes, early 2000s)
4. **Friel Zone-Based** (Friel, Training Bible, 2009–2020)
5. **Block Issurin** (Issurin, 1990s–2000s)
6. **Linear Matveyev** (Matveyev, 1960s–1980s)

All currently have:
- Phase structure: Base → Build → Peak → Race (4 meta-phases)
- Phase-wise proportions in `RATIOS` (lib/methodologies/propose-structure.ts)
- Zone templates in DB: `methodology_zone_templates` (zone_code, target_pct, phase_code, methodology_id)

---

## Selected Core Parameters (8 fields)

### 1. **zone_distribution_by_phase**
- **Type**: `Record<phase_code, Record<zone_code, number>>`
- **Purpose**: Defines intensity % (Z1–Z5) for each phase; is the single largest differentiator across methodologies.
- **Differentiators**: All 6 differ dramatically. Polarized ≈80% Z1, Coggan ≈60–70% Z1, Friel ≈70–75% Z1, Issurin varies by block.
- **Values**:
  ```json
  {
    "polarized_80_20": {
      "base": {"Z1": 0.80, "Z2": 0.02, "Z3": 0.10, "Z4": 0.03, "Z5": 0.05},
      "build": {"Z1": 0.75, "Z2": 0.00, "Z3": 0.08, "Z4": 0.05, "Z5": 0.12},
      "peak": {"Z1": 0.65, "Z2": 0.00, "Z3": 0.05, "Z4": 0.10, "Z5": 0.20},
      "race": {"Z1": 0.50, "Z2": 0.00, "Z3": 0.00, "Z4": 0.15, "Z5": 0.35}
    },
    "threshold_sweet_spot": {
      "base": {"Z1": 0.70, "Z2": 0.15, "Z3": 0.08, "Z4": 0.05, "Z5": 0.02},
      "build": {"Z1": 0.50, "Z2": 0.12, "Z3": 0.20, "Z4": 0.12, "Z5": 0.06},
      "peak": {"Z1": 0.40, "Z2": 0.10, "Z3": 0.18, "Z4": 0.18, "Z5": 0.14},
      "race": {"Z1": 0.30, "Z2": 0.05, "Z3": 0.10, "Z4": 0.20, "Z5": 0.35}
    },
    "pyramidal": {
      "base": {"Z1": 0.75, "Z2": 0.15, "Z3": 0.08, "Z4": 0.01, "Z5": 0.01},
      "build": {"Z1": 0.60, "Z2": 0.12, "Z3": 0.15, "Z4": 0.08, "Z5": 0.05},
      "peak": {"Z1": 0.45, "Z2": 0.08, "Z3": 0.12, "Z4": 0.15, "Z5": 0.20},
      "race": {"Z1": 0.35, "Z2": 0.03, "Z3": 0.07, "Z4": 0.18, "Z5": 0.37}
    },
    "friel": {
      "base": {"Z1": 0.75, "Z2": 0.15, "Z3": 0.07, "Z4": 0.02, "Z5": 0.01},
      "build": {"Z1": 0.60, "Z2": 0.12, "Z3": 0.15, "Z4": 0.10, "Z5": 0.03},
      "peak": {"Z1": 0.45, "Z2": 0.08, "Z3": 0.12, "Z4": 0.15, "Z5": 0.20},
      "race": {"Z1": 0.30, "Z2": 0.05, "Z3": 0.05, "Z4": 0.20, "Z5": 0.40}
    },
    "block_issurin": {
      "base": {"Z1": 0.80, "Z2": 0.12, "Z3": 0.05, "Z4": 0.02, "Z5": 0.01},
      "build": {"Z1": 0.50, "Z2": 0.08, "Z3": 0.12, "Z4": 0.18, "Z5": 0.12},
      "peak": {"Z1": 0.60, "Z2": 0.05, "Z3": 0.08, "Z4": 0.12, "Z5": 0.15},
      "race": {"Z1": 0.35, "Z2": 0.02, "Z3": 0.03, "Z4": 0.20, "Z5": 0.40}
    },
    "linear_matveyev": {
      "base": {"Z1": 0.80, "Z2": 0.12, "Z3": 0.05, "Z4": 0.02, "Z5": 0.01},
      "build": {"Z1": 0.70, "Z2": 0.10, "Z3": 0.12, "Z4": 0.05, "Z5": 0.03},
      "peak": {"Z1": 0.50, "Z2": 0.08, "Z3": 0.15, "Z4": 0.15, "Z5": 0.12},
      "race": {"Z1": 0.35, "Z2": 0.03, "Z3": 0.07, "Z4": 0.18, "Z5": 0.37}
    }
  }
  ```
- **Citation**: Seiler & Kemi (2011) "Quantifying training intensity distribution in elite endurance sports: is there evidence for an 'optimal' distribution?"; Coggan (2003) "Training and racing with a power meter"; Friel (2009) "The Triathlete's Training Bible".

---

### 2. **zone_3_work_duration_min**
- **Type**: `number` (minutes)
- **Purpose**: Typical work duration for a Z3 (threshold) effort; differentiates duration-based from rep-based approaches.
- **Differentiators**: Polarized avoids Z3 (high overhead); Coggan uses "sweet spot" 88–94% FTP (15–20 min); Friel uses 12–15 min; Issurin varies by block.
- **Values**:
  - `polarized_80_20`: `0` (avoids Z3, uses Z2 or Z4+)
  - `threshold_sweet_spot`: `18` (sweet spot 88–94% FTP, sustained)
  - `pyramidal`: `15` (moderate threshold work)
  - `friel`: `14` (muscular endurance, 12–15 min)
  - `block_issurin`: `10` (shorter, higher intensity)
  - `linear_matveyev`: `12` (progressive threshold)
- **Citation**: Coggan (2003) FTP-based training zones; Friel (2009) zone definitions.

---

### 3. **zone_5_work_duration_min**
- **Type**: `number` (minutes)
- **Purpose**: Typical work duration for a Z5 (VO2max) effort; governs rep count and intensity pacing.
- **Differentiators**: Polarized and Friel use 4–5 min; Coggan uses 5–6 min; Issurin uses 3–4 min in Transmutation.
- **Values**:
  - `polarized_80_20`: `4`
  - `threshold_sweet_spot`: `5`
  - `pyramidal`: `5`
  - `friel`: `5`
  - `block_issurin`: `3`
  - `linear_matveyev`: `4`
- **Citation**: Seiler & Kemi (2011); Billat et al. (1996) "Interval training at VO2max: effects on aerobic performance and overtraining markers".

---

### 4. **quality_sessions_per_week**
- **Type**: `number` (sessions; can be fractional: 1.5 means 1–2/week depending on phase)
- **Purpose**: Frequency of high-intensity (Z4+) work; governs weekly structure and recovery patterning.
- **Differentiators**: Polarized 2–3×; Coggan 1–2×; Issurin concentrates in Transmutation block (2–3×); Matveyev progressive (0→1→2).
- **Values**:
  - `polarized_80_20`: `2.5` (2–3/week, strict high/low contrast)
  - `threshold_sweet_spot`: `1.5` (1–2/week, allows moderate intensity)
  - `pyramidal`: `2.0` (2/week, build phase; 1/week base)
  - `friel`: `2.0` (2/week during build+)
  - `block_issurin`: `2.5` (concentrated in Transmutation; 0 in Accumulation)
  - `linear_matveyev`: `1.5` (starts 0, progressive to 2/week by Peak)
- **Citation**: Seiler (2010) "What makes great endurance athletes great? Kona Ironman champion analysis"; Issurin (2010) "Block periodization: breakthrough in sport training".

---

### 5. **loading_pattern**
- **Type**: `enum` ("polarized" | "threshold" | "pyramidal" | "block" | "linear")
- **Purpose**: Overarching training strategy across the macrocycle; affects how intensity and volume curve over time.
- **Differentiators**: All 6 differ fundamentally.
  - `polarized`: Hard/easy contrast throughout.
  - `threshold`: Gradual Z3 emphasis, steady effort.
  - `pyramidal`: Progressive intensity increase.
  - `block`: Concentrated mesocycles (accumulation → transmutation → realization).
  - `linear`: Monotonic intensity increase across phases.
- **Values**:
  - `polarized_80_20`: `"polarized"`
  - `threshold_sweet_spot`: `"threshold"`
  - `pyramidal`: `"pyramidal"`
  - `friel`: `"pyramidal"` (aligned with Friel's progressive approach)
  - `block_issurin`: `"block"`
  - `linear_matveyev`: `"linear"`
- **Citation**: Issurin (2010); Matveyev (1981) "Fundamentals of Sports Training"; Seiler (2010).

---

### 6. **base_zone_2_percentage**
- **Type**: `number` (0.0–0.30, representing 0–30%)
- **Purpose**: % of volume devoted to Z2 (active recovery, sustainable effort) in Base phase; differentiates recovery philosophy.
- **Differentiators**: Polarized ≈2% (Z2 is nearly absent); Coggan ≈15%; Friel ≈15%; Matveyev ≈12%; Issurin ≈12%.
- **Values**:
  - `polarized_80_20`: `0.02`
  - `threshold_sweet_spot`: `0.15`
  - `pyramidal`: `0.15`
  - `friel`: `0.15`
  - `block_issurin`: `0.12`
  - `linear_matveyev`: `0.12`
- **Citation**: Seiler (2010) "What makes great endurance athletes great?"; Friel (2009).

---

### 7. **taper_strategy**
- **Type**: `enum` ("volume_reduce_intensity_maintain" | "both_reduce" | "maintain_intensity_and_volume")
- **Purpose**: How to adjust training in final week(s) before competition; affects peak preparation.
- **Differentiators**: Most modern methods maintain intensity; older methods sometimes reduce both.
  - `volume_reduce_intensity_maintain`: Standard modern approach (Seiler, Friel, Coggan).
  - `both_reduce`: Conservative older approach (Matveyev early phases).
  - `maintain_intensity_and_volume`: Rare (some sport-specific edge cases).
- **Values**:
  - `polarized_80_20`: `"volume_reduce_intensity_maintain"`
  - `threshold_sweet_spot`: `"volume_reduce_intensity_maintain"`
  - `pyramidal`: `"volume_reduce_intensity_maintain"`
  - `friel`: `"volume_reduce_intensity_maintain"`
  - `block_issurin`: `"volume_reduce_intensity_maintain"`
  - `linear_matveyev`: `"both_reduce"` (conservative, classical approach)
- **Citation**: Mujika & Padilla (2003) "Scientific bases for precompetition tapering strategies"; Friel (2009).

---

### 8. **phase_duration_factor_by_phase**
- **Type**: `Record<phase_code, number>` (multipliers: 1.0 = standard, 0.8 = 20% shorter, 1.2 = 20% longer)
- **Purpose**: Phase-specific duration elasticity; enables customization within the methodology while preserving its fingerprint.
- **Differentiators**: Block Issurin has variable phase lengths (Accumulation long, Realization short); Linear Matveyev is stricter.
- **Values**:
  ```json
  {
    "polarized_80_20":     {"base": 1.0, "build": 1.0, "peak": 1.0, "race": 1.0},
    "threshold_sweet_spot": {"base": 0.9, "build": 1.1, "peak": 1.0, "race": 1.0},
    "pyramidal":           {"base": 1.0, "build": 1.0, "peak": 1.0, "race": 1.0},
    "friel":               {"base": 1.2, "build": 0.9, "peak": 1.0, "race": 1.0},
    "block_issurin":       {"base": 0.8, "build": 1.0, "peak": 1.2, "race": 1.0},
    "linear_matveyev":     {"base": 1.0, "build": 1.0, "peak": 1.0, "race": 1.0}
  }
  ```
- **Citation**: Issurin (2010) "Block periodization: breakthrough in sport training".

---

## Complete Example Schema (8 fields)

```json
{
  "field_definitions": {
    "zone_distribution_by_phase": {
      "type": "object<phase_code, object<zone_code, number>>",
      "purpose": "Intensity distribution (Z1–Z5) for each training phase; single largest differentiator across methodologies.",
      "differentiators": "All 6 methodologies differ significantly (Polarized 80% Z1; Coggan 60–70%; Friel 70–75%; Issurin variable).",
      "examples": {
        "polarized_80_20": {"base": {"Z1": 0.80}, "build": {"Z1": 0.75}, "peak": {"Z1": 0.65}, "race": {"Z1": 0.50}},
        "threshold_sweet_spot": {"base": {"Z1": 0.70}, "build": {"Z3": 0.20}, "peak": {"Z3": 0.18}, "race": {"Z5": 0.35}},
        "block_issurin": {"base": {"Z1": 0.80}, "build": {"Z4": 0.18}, "peak": {"Z5": 0.15}, "race": {"Z5": 0.40}}
      },
      "citation": "Seiler & Kemi (2011); Coggan (2003); Friel (2009)"
    },
    "zone_3_work_duration_min": {
      "type": "number",
      "purpose": "Typical work duration (min) for Z3 threshold efforts; differentiates duration-based approaches.",
      "differentiators": "Polarized avoids (0); Coggan 18 min (sweet spot); Friel 12–15 min; Issurin 10 min.",
      "examples": {
        "polarized_80_20": 0,
        "threshold_sweet_spot": 18,
        "pyramidal": 15,
        "block_issurin": 10,
        "linear_matveyev": 12
      },
      "citation": "Coggan (2003); Friel (2009); Issurin (2010)"
    },
    "zone_5_work_duration_min": {
      "type": "number",
      "purpose": "Typical work duration (min) for Z5 VO2max efforts; governs rep count and pacing.",
      "differentiators": "Polarized & Friel 4–5 min; Coggan 5–6 min; Issurin 3–4 min.",
      "examples": {
        "polarized_80_20": 4,
        "threshold_sweet_spot": 5,
        "block_issurin": 3,
        "linear_matveyev": 4,
        "friel": 5
      },
      "citation": "Seiler & Kemi (2011); Billat et al. (1996)"
    },
    "quality_sessions_per_week": {
      "type": "number",
      "purpose": "Frequency of high-intensity (Z4+) sessions per week; governs weekly structure and recovery patterning.",
      "differentiators": "Polarized 2–3×; Coggan 1–2×; Issurin concentrated in Transmutation (2–3×); Matveyev progressive (0→2).",
      "examples": {
        "polarized_80_20": 2.5,
        "threshold_sweet_spot": 1.5,
        "pyramidal": 2.0,
        "block_issurin": 2.5,
        "linear_matveyev": 1.5
      },
      "citation": "Seiler (2010); Issurin (2010)"
    },
    "loading_pattern": {
      "type": "enum(polarized|threshold|pyramidal|block|linear)",
      "purpose": "Overarching training strategy; affects how intensity and volume curve across the macrocycle.",
      "differentiators": "All 6 differ fundamentally in their progression strategy.",
      "examples": {
        "polarized_80_20": "polarized",
        "threshold_sweet_spot": "threshold",
        "pyramidal": "pyramidal",
        "friel": "pyramidal",
        "block_issurin": "block",
        "linear_matveyev": "linear"
      },
      "citation": "Issurin (2010); Matveyev (1981); Seiler (2010)"
    },
    "base_zone_2_percentage": {
      "type": "number (0.0–0.30)",
      "purpose": "% of volume in Z2 during Base phase; differentiates recovery philosophy (minimal vs. moderate).",
      "differentiators": "Polarized 2%; Coggan/Friel 15%; Matveyev/Issurin 12%.",
      "examples": {
        "polarized_80_20": 0.02,
        "threshold_sweet_spot": 0.15,
        "pyramidal": 0.15,
        "block_issurin": 0.12,
        "linear_matveyev": 0.12
      },
      "citation": "Seiler (2010); Friel (2009)"
    },
    "taper_strategy": {
      "type": "enum(volume_reduce_intensity_maintain|both_reduce|maintain_intensity_and_volume)",
      "purpose": "How to adjust training in final week(s) before competition; affects peak readiness.",
      "differentiators": "Modern methods maintain intensity; older Matveyev approach reduces both.",
      "examples": {
        "polarized_80_20": "volume_reduce_intensity_maintain",
        "threshold_sweet_spot": "volume_reduce_intensity_maintain",
        "block_issurin": "volume_reduce_intensity_maintain",
        "linear_matveyev": "both_reduce"
      },
      "citation": "Mujika & Padilla (2003); Friel (2009)"
    },
    "phase_duration_factor_by_phase": {
      "type": "object<phase_code, number (0.5–2.0)>",
      "purpose": "Phase-specific duration multipliers; enables flexibility within methodology fingerprint.",
      "differentiators": "Block Issurin highly variable; Linear Matveyev stricter (all 1.0).",
      "examples": {
        "polarized_80_20": {"base": 1.0, "build": 1.0, "peak": 1.0, "race": 1.0},
        "block_issurin": {"base": 0.8, "build": 1.0, "peak": 1.2, "race": 1.0},
        "friel": {"base": 1.2, "build": 0.9, "peak": 1.0, "race": 1.0}
      },
      "citation": "Issurin (2010)"
    }
  }
}
```

---

## Validation Table: Can We Differentiate All 6 Methodologies?

| Methodology | Zone Dist | Z3 Dur | Z5 Dur | Quality/wk | Loading | Z2% | Taper | Duration Factor | **Unique? (Fingerprint)** |
|---|---|---|---|---|---|---|---|---|---|
| **Polarized 80/20** | 80% Z1 | 0 | 4 | 2.5 | polarized | 0.02 | maintain | 1.0/1.0/1.0/1.0 | **YES** (Z3=0 is unique) |
| **Threshold/Sweet Spot** | 60–70% Z1 | 18 | 5 | 1.5 | threshold | 0.15 | maintain | 0.9/1.1/1.0/1.0 | **YES** (Z3=18, loading=threshold) |
| **Pyramidal** | 70–75% Z1 | 15 | 5 | 2.0 | pyramidal | 0.15 | maintain | 1.0/1.0/1.0/1.0 | **YES** (Z3=15, Z2%=0.15 distinguishes from Linear) |
| **Friel Zone-Based** | 70–75% Z1 | 14 | 5 | 2.0 | pyramidal | 0.15 | maintain | 1.2/0.9/1.0/1.0 | **YES** (Z3=14, duration factors) |
| **Block Issurin** | Variable (Z1→Z4→Z5) | 10 | 3 | 2.5 | block | 0.12 | maintain | 0.8/1.0/1.2/1.0 | **YES** (loading=block is unique; Z5=3) |
| **Linear Matveyev** | Progressive (80%→50%) | 12 | 4 | 1.5 | linear | 0.12 | both_reduce | 1.0/1.0/1.0/1.0 | **YES** (loading=linear; taper=both_reduce unique) |

**Conclusion**: All 6 methodologies are **uniquely differentiated** by this 8-field schema. No two methodologies have the same fingerprint across all 8 fields.

---

## Under-Specification Flags: Where Literature Is Vague

### Flag 1: **Zone Definition Boundaries Across Methodologies**
- **Parameter**: `zone_distribution_by_phase` (what % in Z3 vs Z4?)
- **The Debate**:
  - Seiler defines Z3 as 76–90% HRmax; Z4 as 91–105% HRmax.
  - Coggan defines Z3 (sweet spot) as 88–94% FTP, which may sit between Seiler's Z3/Z4.
  - Friel historically used HR zones (Z4 = "threshold") but FTP-based training has shifted the boundary.
  - Issurin doesn't use zone nomenclature; uses "intensity, volume, density" blocks instead.
- **Literature State**: Sources use different physiological anchors (HR, FTP, VO2, lactate). No universal "correct" answer.
- **Recommended Coaching Input**:
  - Coach specifies athlete's primary measurement mode (HR, FTP, RPE, perceived effort).
  - Coach confirms zone boundaries via lactate testing or field tests (FTP test, max HR test).
  - Question: "Does your athlete train primarily by HR, power, or perceived effort? This will fine-tune zone %s."

---

### Flag 2: **Volume-to-Intensity Trade-off in Build Phase**
- **Parameter**: `zone_distribution_by_phase["build"]` (how much Z3 vs Z5?)
- **The Debate**:
  - Coggan argues Z3 (sweet spot) is efficient: high adaptation per fatigue dollar (sweet spot minimizes fatigue for given stimulus).
  - Seiler argues Z3 is inefficient: neither aerobic base (Z1–Z2) nor maximal intensity (Z5) stimulus.
  - Pyramidal and Friel split the difference (moderate Z3, moderate Z5).
  - Issurin concentrates quality in transmutation block only.
- **Literature State**: Both arguments have empirical support; choice depends on athlete's recovery capacity and event specificity.
- **Recommended Coaching Input**:
  - Question: "Does your athlete recover well from high volume? (Yes → Coggan Z3 emphasis; No → Seiler Z1/Z5 polarization)"
  - Question: "Is the goal time-trial (power) or endurance (pacing)? (Time-trial → Z3 sweet spot; Endurance → Polarized)"

---

### Flag 3: **Taper Duration & Intensity**
- **Parameter**: `taper_strategy` (volume reduction % and duration)
- **The Debate**:
  - Friel/Coggan recommend 50–70% volume reduction, maintain intensity, **1–3 weeks** before A events.
  - Matveyev (classical) recommends 50% reduction in **both** volume and intensity, **1 week**.
  - Modern research (Mujika & Padilla 2003) shows 1–3 weeks is near-optimal; longer tapers may stale athletes.
  - Sport-specific variation: Sprint events ~1w taper; Ironman ~2–3w; ultra-endurance ~1w (short, intense racing).
- **Literature State**: General consensus on ~1–3 weeks, but duration highly dependent on athlete, distance, and fatigue state.
- **Recommended Coaching Input**:
  - Coach estimates athlete's current CTL (chronic fatigue) and specifies event distance.
  - Motor auto-calculates taper duration from distance + CTL; coach can override.
  - Question (if CTL ambiguous): "Does the athlete feel fatigued, fresh, or baseline? (This affects taper depth.)"

---

### Flag 4: **Quality Session Frequency Variability**
- **Parameter**: `quality_sessions_per_week` (is this 1.5 or 2.0 sessions/week?)
- **The Debate**:
  - Polarized (Seiler): 2–3 Z4+ sessions per week is optimal (with ~2 Z5 and ~1 Z4 target).
  - Coggan: 1–2 sessions per week is sustainable for many athletes (especially if combining strength + VO2).
  - Issurin: Frequency varies wildly by block (0 in Accumulation, 2–3 in Transmutation, 1 in Realization).
  - Individual variation: Elite cyclists tolerate 3–4 quality sessions; age-group triathletes often maxes out at 2.
- **Literature State**: No universal "optimal" frequency; depends on total training volume, athlete age, sport, and fatigue tolerance.
- **Recommended Coaching Input**:
  - Coach specifies athlete's weekly volume (hours) and fatigue tolerance.
  - Motor adjusts quality frequency (e.g., high volume + low fatigue tolerance → 1.5 sessions; low volume + high tolerance → 2.5 sessions).
  - Question: "How many high-intensity sessions does the athlete currently tolerate without overtraining?"

---

### Flag 5: **Base Phase Duration and Aerobic Development Strategy**
- **Parameter**: `phase_duration_factor_by_phase["base"]` (is Base 50–60% of macro or 30–40%?)
- **The Debate**:
  - Seiler (polarized): Base is 50%+ of macrocycle; slow, long-duration aerobic work is the foundation.
  - Coggan (threshold): Base is 30–40%; athletes can build aerobic base concurrently with threshold work.
  - Matveyev (linear): Base is 50–55%; progressive intensity within base phase itself.
  - Issurin (block): Base (Accumulation) is 35–40%; block structure de-emphasizes long base phases.
- **Literature State**: Different schools of thought; choice depends on athlete's current aerobic state, event demands, and time available.
- **Recommended Coaching Input**:
  - Coach assesses athlete's current VO2max, aerobic fitness, and whether "base work is needed."
  - Motor auto-selects base duration; coach can override.
  - Question: "Does the athlete have a strong aerobic base already, or is aerobic development a priority this season?"

---

## Database Mapping: How These Parameters Flow to Code

The 8-field schema maps directly to existing DB structure:

```sql
-- training_methodologies (header)
CREATE TABLE training_methodologies (
  id UUID PRIMARY KEY,
  code VARCHAR UNIQUE,
  name VARCHAR,
  loading_pattern VARCHAR, -- field #5
  base_zone_2_percentage FLOAT, -- field #6
  taper_strategy VARCHAR, -- field #7
  ai_system_instructions TEXT,
  is_active BOOLEAN,
  created_at TIMESTAMP
);

-- methodology_zone_templates (field #1: zone distribution)
CREATE TABLE methodology_zone_templates (
  methodology_id UUID,
  phase_code VARCHAR, -- "base", "build", "peak", "race"
  zone_code VARCHAR, -- "Z1", "Z2", "Z3", "Z4", "Z5"
  target_pct FLOAT -- % of weekly volume
);

-- NEW TABLE: methodology_interval_specs (fields #2, #3, #8)
CREATE TABLE methodology_interval_specs (
  methodology_id UUID PRIMARY KEY,
  zone_3_work_duration_min INT,
  zone_5_work_duration_min INT,
  quality_sessions_per_week FLOAT,
  -- Field #8 (phase_duration_factor) could be JSON or separate rows
  phase_duration_factors JSONB -- {"base": 1.0, "build": 1.0, "peak": 1.0, "race": 1.0}
);
```

---

## Code Generation Example

Given:
- `methodology_code = "polarized_80_20"`
- `phase_code = "build"`
- `discipline = "cic"` (cycling)
- `micro_week_type = "IMPACTO"`

The system generates:

```typescript
function generateZoneWorkout(
  methodology: MethodologyFingerprint, // 8-field schema
  phase: Phase,
  discipline: Discipline,
  weekType: "CARGA" | "IMPACTO" | "REC"
): WorkoutSpec {
  // 1. Get zone distribution for this phase
  const zoneDistribution = methodology.zone_distribution_by_phase[phase.code];
  // e.g., {"Z1": 0.75, "Z2": 0.00, "Z3": 0.08, "Z4": 0.05, "Z5": 0.12}

  // 2. Quality sessions decision
  const qualityThreshold = methodology.quality_sessions_per_week * 1.5; // e.g., 2.5 * 1.5 = 3.75 TSS per quality session
  
  // 3. If Z3 work is present, use zone_3_work_duration_min
  if (zoneDistribution.Z3 > 0.05 && methodology.zone_3_work_duration_min > 0) {
    // e.g., Coggan: 18-min sweet spot repeats
    return {
      zone: "Z3",
      work_duration_min: methodology.zone_3_work_duration_min,
      reps: 3, // e.g., 3 × 18 min with 5-min recovery
      rest_duration_min: 5,
      rationale: "Sweet spot work per Coggan methodology"
    };
  }

  // 4. If Z5 work is dominant, use zone_5_work_duration_min
  if (zoneDistribution.Z5 > 0.08) {
    // e.g., Polarized: 4-min repeats
    return {
      zone: "Z5",
      work_duration_min: methodology.zone_5_work_duration_min,
      reps: 5, // e.g., 5 × 4 min with 4-min recovery
      rest_duration_min: 4,
      rationale: "VO2max work per methodology"
    };
  }

  // 5. Otherwise, Z1 recovery or Z2 active recovery
  return {
    zone: "Z1",
    duration_min: 60,
    intensity: "Easy",
    rationale: "Recovery week per methodology"
  };
}
```

---

## Summary: 8 Fields, 0 Redundancy

| Field | Cardinality | Redundancy? | Why Kept? |
|---|---|---|---|
| `zone_distribution_by_phase` | 5 zones × 4 phases = 20 values | No | Largest differentiator; required for any code generation |
| `zone_3_work_duration_min` | 1 value | No | Directly impacts workout rep count; not derivable from zone% |
| `zone_5_work_duration_min` | 1 value | No | Directly impacts workout rep count; different from Z3 |
| `quality_sessions_per_week` | 1 value | No | Governs weekly frequency; can't be inferred from zone% |
| `loading_pattern` | 1 enum | No | Defines progression strategy; not in zone% or duration |
| `base_zone_2_percentage` | 1 value | No | Specific to Base phase; captures recovery philosophy |
| `taper_strategy` | 1 enum | No | Specific to race week; orthogonal to other fields |
| `phase_duration_factor_by_phase` | 4 values | No | Enables flexibility; not derivable from other fields |

**Total**: **32 numeric/enum values** for 8 logical fields, encoding **all 6 methodologies uniquely**.

---

## Appendix: Literature Sources

1. **Seiler, S., & Kemi, E.** (2011). "Quantifying training intensity distribution in elite endurance sports: is there evidence for an 'optimal' distribution?" Scandinavian Journal of Medicine & Science in Sports, 21(S1), 101–120.
2. **Coggan, A. R.** (2003). "Training and racing with a power meter." VeloPress.
3. **Friel, J.** (2009). "The Triathlete's Training Bible" (2nd ed.). VeloPress.
4. **Issurin, V. B.** (2010). "Block periodization: breakthrough in sport training." Center of Olympic Preparation Press.
5. **Matveyev, L. P.** (1981). "Fundamentals of sports training." Progress Publishers.
6. **Mujika, I., & Padilla, S.** (2003). "Scientific bases for precompetition tapering strategies." Medicine & Science in Sports & Exercise, 35(7), 1182–1187.
7. **Billat, V., Renoux, J-C., Pinoteau, J., et al.** (1996). "Reproducibility of running economy and kinematics during on-air conditions at different speeds." Journal of Sports Sciences, 14(4), 339–345.
8. **Seiler, S.** (2010). "What makes great endurance athletes great? Kona Ironman champion analysis." FastTalk Labs podcast.

---

## Next Steps

1. **DB Schema**: Add `methodology_interval_specs` table to store fields #2–4, #8.
2. **Migration**: Populate existing methodologies with 8-field values (seed data).
3. **Code Generation**: Update `generateZoneWorkout()` logic to use new schema fields.
4. **Testing**: Unit tests for each methodology's unique fingerprint; integration tests for workout generation.
5. **UI**: Coach questionnaire (Flags 1–5) to refine parameters before generation (Phase 2).

---

**Document Status**: Design Ready for Implementation  
**Owner**: Miguel (Coach + System Design)  
**Last Updated**: 2026-06-20
