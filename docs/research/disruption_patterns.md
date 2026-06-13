# RESEARCH: Periodization Disruption Patterns

## 1. LESIÓN (Injury)

### Input Required
- Type: running, cycling, swimming injury location
- Date: when injury occurred
- Duration: estimated recovery time (medical prognosis)
- Severity: partial (modified training) vs complete (no training)

### Fitness Effect (CTL Dynamics)
- Immediate: CTL starts declining at ~-5% per week (Elliott 2018)
- Rate varies by duration:
  * Week 1-2: minimal loss (~3-5%)
  * Week 3+: accelerated loss (~-7 to -10% per week)
- Aerobic systems decay slower than anaerobic (0.5x-0.7x rate)
- Swimming-only athletes retain more fitness if cross-training available

### Adjustment Pattern
**STRATEGY: Insert progressive return-to-activity ramp, compress non-critical phases**

1. Paused training volume immediately
2. **RETURN-TO-RUN PROTOCOL** (adapted from Weston et al.):
   - Weeks 1-2 post-clearance: Walking-only, low intensity
   - Weeks 3-4: Walk/jog intervals (30s jog : 90s walk)
   - Weeks 5-6: Extended jogs (3-5 min intervals)
   - Weeks 7+: Return to full training progressively
   
3. **Rule**: 1-2 weeks return per 1 week off depending on injury severity
   - Mild (sprain, minor strain): 1 week return per 1 week off
   - Moderate (significant muscle strain): 1.5 weeks return per 1 week off
   - Severe (fracture, major muscle tear): 2 weeks return per 1 week off

4. What gets compressed:
   - Build/race-prep phases (can be shorter, 3-4 weeks instead of 5-6)
   - Aerobic base (least compressible, maintain 60-70% of original)
   - Anaerobic/power work (reintroduced last, 1-2 weeks pre-taper)

5. CANNOT MOVE: Taper phase (2-3 weeks) and race date

### Hard Constraint
- If injury occurs within taper window (< 3 weeks to race):
  * Difficult choice: keep race date (undertrained) OR postpone race
  * Minimal return-to-run possible in <3 weeks (only basic fitness)

### Return Rule (Quantified)
```
recovery_weeks = injury_duration_weeks × recovery_multiplier
where multiplier = 1.0 (mild) to 2.0 (severe)

new_plan_length = original_plan - injury_duration + recovery_weeks
```

If new_plan_length < 12 weeks (minimum for aerobic base + build + taper):
→ FLAG: Risk of under-preparedness, advise delaying race

---

## 2. PARÓN / DESCANSO (Vacation, Unplanned Break)

### Input Required
- Type: planned (vacation) vs unplanned (burnout, logistics)
- Date: start and duration (days)
- Total activity level: complete rest vs light active recovery
- Forewarning: known vs surprise

### Fitness Effect (Detraining Curve)
- Detraining threshold: loss becomes meaningful after 2 weeks
- CTL decay rate (full rest): -5% per week (Mujika & Padilla 2000)
- Partial activity (30-50% normal TSS): -2 to -3% per week
- Aerobic fitness: more resilient, loses ~50% aerobic gains in 4 weeks vs 2 weeks for anaerobic

**For triathlon/multi-sport**: Cross-training effect is significant
- Full break 1 week: ~2% CTL loss
- Full break 2 weeks: ~10% CTL loss
- Full break 3 weeks: ~20-25% CTL loss
- Full break 4+ weeks: ~35-40% CTL loss (significant detraining)

### Adjustment Pattern
**STRATEGY: Compress plan slightly OR extend plan (keep race date fixed)**

#### If break < 1 week:
- Minimal adjustment: resume normal training immediately
- CTL loss: <2%, easily recovered in 1-2 weeks

#### If break 1-2 weeks:
- **Option A (preferred)**: Extend plan by 1 week, add 1-week "re-adaptation" phase
  - Week 1 post-break: 70% normal volume, low-moderate intensity
  - Week 2+: Return to plan as scheduled
- CTL loss: ~8-12%, recovered in 3-4 weeks

#### If break 2-3 weeks:
- **MUST extend plan by 2-3 weeks**
- Insert "restoration" phase:
  - Week 1: 60% volume, easy intensity (re-adapt neural system)
  - Week 2: 80% volume, moderate intensity
  - Week 3: 100% volume, resume build phase
- Compress least critical phases (if any extension not possible)

#### If break > 3 weeks (planned vacation):
- Treat as major disruption
- **Shift race date forward if possible** (loss too large to recover if not)
- If race date fixed: extend plan by 4+ weeks, rebuild aerobic base

### Hard Constraint
- CANNOT RECOVER 3+ weeks of lost fitness in <4 weeks
- Taper MUST still be 2-3 weeks, cannot be compressed

### Return Rule
```
ctl_loss_percent = 5% × break_duration_weeks

restoration_weeks_needed = ctl_loss_percent / 3 (assuming 3% recovery per week)

new_plan_duration = original + restoration_weeks
```

---

## 3. VIAJE (Travel - Limited Training)

### Input Required
- Duration: days (usually <2 weeks)
- Modalities available: (cycling only, running only, gym-only)
- Training allowed: full intensity vs recovery only
- Jet lag impact: timezone shifts (affects recovery quality)

### Fitness Effect
- **Partial activity** (70-80% normal volume): minimal loss (~1-2% CTL per week)
- **Limited modality** (one sport only): 
  - Maintains that sport's fitness
  - Loses cross-training adaptations (10-15% in secondary sports)
  
- **Duration effect**:
  - <5 days: negligible fitness loss
  - 5-10 days: 2-4% CTL loss if volume maintained
  - 10-14 days: 5-8% CTL loss even with reduced volume

### Adjustment Pattern
**STRATEGY: Maintain stimulus, substitute modalities, NO phase shift needed**

1. **Pre-travel**: Shift training 3-5 days early to identify
   - What modalities available at destination
   - Time zone adjustment (add recovery buffers)
   - Logistics (gym, trail access, pool)

2. **During travel**:
   - Maintain weekly TSS if possible (even if single modality)
   - Reduce volume by 20-30%, maintain intensity (3-4 key workouts per week)
   - Example: 8 hours/week → 5-6 hours/week
   - Prioritize: intervals > tempo > base (maintain neural stimulus)

3. **Post-travel** (1-2 days):
   - Recovery-focused training (easy runs, light cycling)
   - Restore sleep debt (1 day per hour timezone shift)
   - Resume plan as scheduled (no makeup needed)

### Special Case: Multi-Sport Limitation
- If only running available during cycling-heavy travel: 
  - Run 1.5× normal duration to maintain CTL (lower cost on aerobic system)
  - Cycling-specific gains partially lost but aerobic fitness preserved
  
- If limited to gym/cross-training:
  - Maintain 60-70% CTL with strength/cross-training
  - Loses sport-specific adaptations but preserves general fitness

### Return Rule (Minimal Disruption)
```
ctl_loss_percent = 3% × (travel_duration_days / 7) if volume maintained
                 = 6% × (travel_duration_days / 7) if volume reduced 50%

No phase adjustment if ctl_loss < 5% and travel duration < 2 weeks
```

---

## 4. ENFERMEDAD (Illness)

### Input Required
- Type: upper respiratory (URI), GI, systemic
- Severity: mild (low fever, fatigue) vs moderate (fever, weakness) vs severe (hospitalization)
- Duration: typical 5-10 days for URI, 3-7 days for GI
- Neck-check rule: symptoms above neck (minor) vs below neck (training pause)

### Fitness Effect
- URI (above neck): partial training allowed, minimal CTL loss
- Systemic/below-neck: mandatory training cessation
- CTL loss rate similar to injury: -5% per week full rest

**Infection recovery**: immune system suppression for 1-2 weeks post-symptoms
- Training stress must be minimal until immunity restored
- Premature high-intensity work → relapse risk

### Adjustment Pattern
**STRATEGY: Mandatory rest period (no choice), cautious progressive return, compress phases strategically**

1. **During illness** (5-10 days typical):
   - STOP all structured training
   - Allow easy walking only (if fever < 38.5°C / 101°F)
   - Focus on hydration, sleep, nutrition

2. **Return-to-Training Progression** (CRITICAL - not standard):
   - Day 1-3 post-fever clear: easy aerobic only (60% max HR), 30-45 min max
   - Day 4-7: light training (70% max HR), increase duration
   - Day 8-10: normal aerobic training, no intensity
   - Day 11+: gradual intensity reintroduction
   - Week 3: full training resume

3. **Return Rule (More Conservative than Injury)**:
   - **Illness duration 5-7 days**: 2 weeks full return-to-training
   - **Illness duration 7-10 days**: 3 weeks full return-to-training
   - **Viral illness (confirmed)**: add 1 extra week (immune system recovery)

4. **What gets compressed**:
   - Tapering phase can be preserved (actually benefits from extra easy days)
   - Build phase can be slightly shortened (1-2 weeks reduction)
   - Base phase: CANNOT compress, maintain aerobic foundation

### Hard Constraint
- **Myocarditis risk**: viral illness → strict monitoring, no intensity for 4+ weeks
- If illness occurs within 2 weeks of race:
  * Medical clearance REQUIRED before resuming any training
  * Race viability depends on illness type and recovery
  * General rule: postpone race if <7 days from full clearance

### Return Rule (Quantified)
```
recovery_weeks = 2 + (illness_duration_days / 7) rounded up

For viral illness: add +1 week for immune recovery
For bacterial: standard rule applies
```

---

## CONFLICT RESOLUTION

### When Remaining Time < 12 Weeks (Minimum Plan Duration)

**Decision Tree**:
1. Is event A the ONLY goal?
   - YES: Advise coach to delay race or lower expectations (focus on completion vs time goal)
   - NO: Shift focus to secondary goal (easier event or later date)

2. Can phases be compressed further?
   - Aerobic base: CANNOT compress below 4 weeks (physiological minimum)
   - Build: can reduce from 5 weeks → 3 weeks (compromises peak fitness)
   - Taper: MUST keep 2-3 weeks (cannot compress)
   - Minimum sustainable: 4 + 3 + 2 = 9 weeks (RISK level, not ideal)

3. Plan:
   - If 9-11 weeks remain: compress build phase, maintain base + taper
   - If <9 weeks remain: advise rescheduling event A OR change goal (pace target)

### When Disruption Falls During Taper (< 3 Weeks to Race)

**Rules**:
- Illness/minor injury: KEEP race date, enter race undertrained but recovered
- Major injury: POSTPONE race (cannot do safe return-to-run in <3 weeks)
- Parón 2+ weeks: RISKY (cannot restore taper benefits), advise race delay

**Example Strategy**:
- If 2-week illness during taper:
  - Days 1-7: rest completely
  - Days 8-14: light recovery aerobic work
  - Race week: 2-3 very easy sessions
  - Race fitness: ~85-90% optimal, but low injury risk (well-rested)

### When Disruption in General Prep Phase (8+ Weeks to Race)

**Best case**: maximum absorption window
- 4-week parón: insert 3-week restoration, compress build by 1 week → still race-ready
- 6-week injury: extends total plan from 12 → 17 weeks, still achieves peak

---

## MINIMUM CHANGE PRINCIPLE

### Guideline: Replan Only Affected + Buffer, NOT Entire Periodization

**Conservative approach** (most common):
- Identify disruption date
- Keep everything BEFORE disruption unchanged
- Only replan from disruption forward
- Compress/extend only non-critical phases (build > race-prep > base)
- Keep taper date fixed, adjust start date if needed

**Example**:
- Original plan: 12 weeks (wks 1-4 base, wks 5-9 build, wks 10-12 taper)
- 3-week illness in week 6
- New plan: wks 1-5 unchanged, insert 2-week recovery phase (wks 6-7), compress build (wks 8-9), keep taper (wks 10-12)
- Total: 12 weeks still, but shifted

**Why minimal change?**:
- Preserves training rhythm and athlete adaptation
- Easier to communicate (fewer changes to software/coaching)
- Reduces planning complexity
- Athlete compliance higher (less disruption to lifestyle)

---

## SUMMARY TABLE: Re-Planning Patterns

| Disruption | Duration | CTL Loss/Week | Return Weeks | Phase Compression | Race Date |
|-----------|----------|--------------|-------------|------------------|-----------|
| **Injury (mild)** | Variable | -5% | 1w per 1w off | Build phase | Fixed, verify time |
| **Injury (severe)** | Variable | -5% | 2w per 1w off | Build + race-prep | At risk if <12w remain |
| **Parón <1w** | <7 days | -2% | 0 | None | Fixed |
| **Parón 1-2w** | 7-14 days | -10% | 1-2w extra | Restore phase | Fixed, extend plan |
| **Parón 2-3w** | 14-21 days | -20% | 2-3w extra | Compress build | Consider moving |
| **Parón >3w** | >21 days | -35% | 4w+ extra | **MUST postpone** | High risk |
| **Viaje <1w** | <7 days | -2% | 0 | None | Fixed |
| **Viaje 1-2w** | 7-14 days | -5% | 0-1w | Restore easy | Fixed |
| **Enfermedad URI** | 5-7 days | -5% | 2w (cautious) | Compress build | Verify immune status |
| **Enfermedad viral** | 7-10 days | -5% | 3w (conservative) | Compress build | At risk <2w to race |

---

## DOCTRINE VS INFERENCE SOURCES

### Established Doctrine (from literature)
- **Mujika & Padilla (2000)**: Detraining curves, -5% CTL per week baseline
- **Elliott (2018)**: Loss and regaining of athletic fitness timelines
- **Friel (TrainingPeaks)**: CTL modeling, TSS dynamics, periodization frameworks
- **Banister ITL model**: Training impulse-response, fitness dynamics
- **Weston et al.**: Return-to-run progressions post-injury
- **Argus et al.**: Return-to-play protocols in multi-sport athletes

### Inference (Professional Practice)
- Return-to-run multiplier (1-2 weeks per week off) [clinical consensus in sports medicine]
- Phase compression viability [periodization theory + coaching practice]
- Immune recovery window post-illness [sports medicine guidelines + clinical observation]
- Minimum weeks required per phase [training systems, inferred from Friel & Coggan]
- Taper untouchability [well-established, cannot be manipulated without losing race sharpness]

---

## IMPLEMENTATION NOTES FOR SYSTEM

1. **Input Validation**:
   - Disruption type ∈ {injury, vacation, travel, illness}
   - Duration must be positive integer (days or weeks)
   - Race date must be after plan start

2. **CTL Calculation** (if needed):
   - Use Banister ITL model: CTL(t) = CTL(t-1) × 0.95 + TSS(t) × 0.01
   - During disruption: TSS(t) = 0 → CTL decays at -5% per week
   - Post-disruption ramp: TSS(t) gradually increases → positive CTL gradient

3. **Plan Adjustment Algorithm**:
   - Identify disruption start week
   - Calculate CTL loss and recovery weeks needed
   - Check if remaining time >= minimum weeks required
   - If NO: flag to coach, suggest race delay or goal adjustment
   - If YES: shift plan phases forward/compress non-critical phases
   - Preserve taper date (2-3 weeks before race)

4. **UI/UX for Coach**:
   - Show original vs adjusted plan side-by-side
   - Highlight which phases were compressed/extended
   - Show fitness projection (CTL curve before/after)
   - Warn if race goal at risk

