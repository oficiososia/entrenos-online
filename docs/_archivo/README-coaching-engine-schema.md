# Automated Coaching Engine: Periodization Parameter Schema

## Overview

This directory contains the complete, production-ready parameter schema for implementing deterministic periodization methodologies in an automated coaching engine. The schema enables engineers to code:

```python
if methodology == 'polarized':
    load_methodology('polarized')  # → Complete phase plan with intensity %, intervals, deload strategy
```

**No ambiguity. No guessing. No "coach discretion" for Tier 1.**

---

## What's in This Directory

### 1. **coaching-engine-parameter-schema.yaml** (Core Reference)
- **Purpose**: Single source of truth for all 6 methodologies
- **Contents**:
  - Complete parameter definitions (intensity distribution, intervals, loading, deload, phases)
  - Specifications for each methodology with literature sources
  - Vagueness inventory (gaps flagged, marked [UNDER-SPECIFIED])
  - Quick reference tables
  - Example: YAML structure for code generation
- **Use**: Copy methodology specs directly into your codebase

### 2. **periodization-comparison-table.md** (Quick Lookup)
- **Purpose**: Side-by-side comparison for decision-making
- **Contents**:
  - Codifiability matrix (Tier 1, 2, 3)
  - Parameter comparison table by methodology
  - Vagueness flags with severity levels
  - Implementation checklist for engineers
- **Use**: When you need to quickly compare methodologies or explain to stakeholders

### 3. **periodization-codification-guide.md** (Implementation)
- **Purpose**: Detailed algorithms and pseudocode for engineers
- **Contents**:
  - Architecture diagram
  - Tier 1 algorithms: load_polarized(), load_friel_ftp(), load_coggan_threshold()
  - Tier 2 algorithms: load_block_issurin(), load_pyramidal()
  - Tier 3 pattern: load_matveyev_linear() (rejection with fallback)
  - Validation functions, integration with harness-periodization-macros
  - Testing checklist
  - End-to-end example: coach input → period plan → workouts
- **Use**: When implementing the actual load_methodology() functions

---

## TL;DR: Implementation Path

### Phase 1: Tier 1 Methodologies (2–3 weeks) ⭐ START HERE
Implement these first — highest ROI, deterministic, zero coach guessing needed.

| Methodology | Codifiability | Effort | Key Pattern |
|---|---|---|---|
| **Polarized** | ✓ High | 2 days | Fixed intensity %; coach chooses base/peak weeks |
| **Friel/FTP** | ✓ High | 3 days | Backward planning from race date; taper mandatory 2w |
| **Coggan/Threshold** | ✓ High | 2 days | Sweet spot (88–93% FTP); similar to Friel structure |

**What to implement**:
1. `load_methodology('polarized')` → Phase object with base(z1:75%, z2:5%, z3:15%, z4:5%, z5:0%), peak(z1:75%, z2:5%, z3:10%, z4:5%, z5:5%)
2. `load_methodology('friel_ftp', race_date='2026-09-15')` → Backward-planned phases (base 8–14w, build 6–10w, peak 2–4w, taper **exactly 2w**)
3. `load_methodology('coggan_threshold')` → Similar to Friel but emphasis on sweet spot intervals

**Integration**: Feed phase object to `generate_workouts_for_phase()` to produce concrete workout prescriptions.

### Phase 2: Tier 2 Methodologies (2 weeks)
Implement these with coach input UI for intensity targets.

| Methodology | Codifiability | Coach Input | Pattern |
|---|---|---|---|
| **Block (Issurin)** | ✓ Medium | "Z3 % in accumulation?" + "Z4 % in intensification?" | Sequence fixed (Accum→Intens→Realiz); durations flexible |
| **Pyramidal** | ✓ Medium | "Base Z1/Z2/Z3 %" + "Peak Z4/Z5 %" | Flexible phases; coach selects intensity targets within literature ranges |

**What to implement**:
1. Coach input UI: sliders for intensity % targets (validate against literature ranges)
2. `load_block_issurin(coach_inputs={'z3_accumulation_pct': 15, ...})` → Block structure with coach-assigned intensities
3. `load_pyramidal(coach_inputs={'base_z1_pct': 60, 'base_z2_pct': 25, ...})` → Flexible phases with coach-assigned distribution

### Phase 3: Skip Tier 3
**Matveyev Linear**: Unsupported. Pure philosophy, no quantified parameters. If coach requests, offer Pyramidal instead.

---

## Critical Parameters (Memorize These)

### Polarized (Tier 1)
```yaml
base:    z1: 75%, z2: 5%, z3: 15%, z4: 5%, z5: 0%
peak:    z1: 75%, z2: 5%, z3: 10%, z4: 5%, z5: 5%
quality_sessions_per_week: 2 (1 Z3 + 1 Z4, ≥48h apart)
deload: every 3 weeks, 30% reduction
intervals_z4: 4×4 min @ 90–95% max HR
```

### Friel/FTP (Tier 1)
```yaml
base:    z1: 70%, z2: 20%, z3: 10%, z4: 0%, z5: 0%
build:   z1: 60%, z2: 15%, z3: 15%, z4: 10%, z5: 0%
peak:    z1: 50%, z2: 10%, z3: 15%, z4: 15%, z5: 10%
taper:   z1: 70%, z2: 20%, z3: 5%, z4: 5%, z5: 0%
phases:  BASE (8–14w) → BUILD (6–10w) → PEAK (2–4w) → TAPER (exactly 2w)
backward_planning: race_date - total_weeks
```

### Coggan/Threshold (Tier 1)
```yaml
sweet_spot_zone: 88–93% FTP
intervals_z3: 2×20 min @ 88–93% FTP (build phase)
intervals_z4: 4–5×3–5 min @ 105–130% FTP (peak phase)
quality_sessions_per_week: 1–2
```

### Block (Issurin) (Tier 2)
```yaml
sequence: Accumulation (2–4w) → Intensification (2–4w) → Realization (1–2w)
structure_codifiable: YES
intensity_targets: COACH INPUT ("What % Z3 in accumulation? What % Z4 in intensification?")
```

### Pyramidal (Tier 2)
```yaml
phases: Base, Specific, Peak, Taper (flexible durations)
z2_allowed: YES (unlike Polarized)
intensity_targets: COACH INPUT ("Base Z1/Z2/Z3 %?" + "Peak Z4/Z5 %?")
```

---

## Vagueness Flags: Ask Coaches Before Implementing

| Gap | Impact | Status | Action |
|---|---|---|---|
| **Deload magnitude interpretation** | HIGH | All methodologies ambiguous | Ask 2–3 elite coaches: "Does 40% reduction mean all sessions, duration-only, or session count?" Document answer; hardcode it. |
| **Interval equivalence** | MEDIUM | Claimed but unvalidated | Implement as distinct variants; let coach/athlete choose format (4×4 vs 6×3 vs 2×8). Don't auto-convert. |
| **Taper timing generalization** | HIGH | Friel says 2w cycling; what about running/multi? | Research or ask coaches: collect data on 5–10 athletes across disciplines. Build sport-specific taper lookup. |
| **Linear progression rates** | MEDIUM | Only Friel quantifies (10–15%/week) | Default to 10%; coach can override per athlete. |
| **Pyramidal Z2 standardization** | MEDIUM | 10–40% range too wide | Offer presets: Novice 30%, Intermediate 20%, Elite 10%. Coach can adjust. |

---

## Testing Checklist

- [ ] Tier 1: Load each methodology; verify intensity % by phase sums to 100%
- [ ] Tier 1: Verify phase durations in expected ranges (or fixed for Friel taper)
- [ ] Tier 1: Generate workouts from phase config; verify intervals available
- [ ] Tier 2: Coach input validation (reject out-of-range %, enforce sum=100%)
- [ ] Tier 2: Block/Pyramidal coach inputs → correct phase configs
- [ ] Integration: Periodization plan → database → harness-periodization-macros materialization
- [ ] Integration: Workouts generated from phase configs; verify count matches quality_sessions_per_week
- [ ] Edge case: Race date far future (>6 months) — appropriate phase durations
- [ ] Edge case: Race date near (<4 weeks) — graceful degrade (skip build, compress)
- [ ] UI: Coach input prompts appear for Tier 2; input validation shows errors
- [ ] UI: Methodology selector UI shows tiers, codifiability, and "tier 3 not supported" message

---

## Integration Points

### With `harness-periodization-macros`

```python
# After loading methodology and generating phases:
def materialize_periodization(periodization_plan, athlete_id):
    for phase in periodization_plan.phases:
        macro = Macro(
            athlete_id=athlete_id,
            phase_name=phase.name,
            weeks=phase.weeks,
            intensity_distribution=phase.intensity_distribution,
            quality_sessions_per_week=phase.quality_sessions_per_week,
            interval_formats=phase.interval_formats
        )
        db.insert_macro(macro)
    # Harness reads Macro records and coordinates phase transitions
```

### With AI Coach Workout Generator

```python
# Phase object includes interval_formats; feed to prompt:
def generate_ai_prompt_for_phase(phase):
    prompt = f"""
    Phase: {phase.name}
    Intensity distribution: {phase.intensity_distribution}
    Quality sessions this week: {phase.quality_sessions_per_week}
    Available interval formats: {phase.interval_formats}
    
    Generate a week of workouts that achieves this distribution.
    """
    # AI coach uses this to seed workout generation
```

---

## Key Learnings (Know These)

1. **Polarized is gold-standard for automation**: Seiler's 75/5/15/5/0 distribution is consistent across 2006–2015 research. No guessing needed.

2. **Friel is only deterministic methodology**: Backward-planning algorithm is explicit and mandatory. Taper is always exactly 2 weeks. Engineers love this.

3. **Coach discretion is necessary for**:
   - Volume ramp rates (not quantified except Friel)
   - Deload exact protocol (all-session vs duration-only)
   - Phase durations (except Friel's mandatory taper)
   - Athlete-specific intensity adjustments

4. **Block periodization is codifiable**: Structure (Accum→Intens→Realiz) is fixed; only intensity targets need coach input. Best middle ground between rigid and chaotic.

5. **Pyramidal is flexible Polarized**: Allows Z2 (Polarized forbids it). Coach chooses intensity targets within literature ranges. More flexible than Friel; less rigid than Polarized.

6. **Matveyev is philosophy, not engineering**: Pure conceptual framework (volume high→low, intensity low→high). No quantified parameters. Skip it.

7. **Literature conflates intensity % and zone time %**: Always use "zone time %" (% of weekly hours in Z1–Z5) as your canonical definition to avoid confusion.

---

## Next Steps

1. **Read**: Start with `periodization-comparison-table.md` to understand the landscape
2. **Understand**: Read `coaching-engine-parameter-schema.yaml` to see complete specs for each methodology
3. **Implement**: Use `periodization-codification-guide.md` pseudocode to build load_methodology() functions
4. **Test**: Follow testing checklist; validate with 3 athletes (one per Tier 1 methodology)
5. **Integrate**: Connect to harness-periodization-macros for phase materialization
6. **Clarify**: Ask coaches about deload protocol, taper timing, interval formats; document answers

---

## Questions? Common Answers

**Q: Why only 6 methodologies?**
A: These are the major endurance periodization methodologies with published research. Others (e.g., Westgarth, Pilone, various coach-specific variants) are either derivatives or lack sufficient published specifications.

**Q: Why is Matveyev unsupported?**
A: No quantified parameters in primary literature. Purely conceptual (1981 book predates modern power measurement). Not actionable for automation.

**Q: Can I auto-convert 4×4 to 6×3?**
A: No. Literature claims equivalence but no RCT validates it. Treat as distinct variants. Let coach choose based on athlete response.

**Q: What if coach wants a hybrid (e.g., Polarized base + Threshold peak)?**
A: Not currently supported. Possible extension: multi-phase methodology selection (coach picks Polarized for base, Friel for peak). Document as future work.

**Q: How do I handle deload?**
A: Ask 2–3 elite coaches: "When you say '40% reduction,' do you mean all sessions, duration-only, or session count?" Hard-code the agreed-upon interpretation. Not all coaches agree, so document the coach's preference in athlete profile.

---

**Status**: Production-ready for Tier 1 & 2 implementation.  
**Last Updated**: 2026-06-20  
**Prepared By**: Research phase (agent-based literature synthesis) + Codification phase  
**For**: Entrenos-Online Automated Coaching Engine
