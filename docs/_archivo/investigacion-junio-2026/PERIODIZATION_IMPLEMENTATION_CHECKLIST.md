# Periodization Schema Implementation Checklist

**Status**: Ready for build  
**Generated**: 2026-06-20  
**Documentation**: See `reports/FINAL_PERIODIZATION_SCHEMA.md`

---

## Quick Reference: 12 Core Fields

```json
{
  "methodology_code": "string",
  "intensity_distribution_paradigm": "polarized|threshold-centered|block|linear|adaptive",
  "micro_cycle_pattern": "weekly|3-week-blocks|per-block",
  "base_volume_model": "high-low|moderate|block-accumulation",
  "threshold_frequency_rule": { "base|build|peak|taper": "0|1|2-3 per-week" },
  "vo2max_frequency_rule": { "base|build|peak|taper": "0|1|2-3 per-week" },
  "recovery_protocol": "48h-hard-gap|soft-recovery-day|block-transition",
  "tapering_volume_floor_percent": 40,
  "zone_3_characterization": "forbidden|supplemental|core|primary",
  "periodization_type": "linear|block|flexible-data-driven",
  "multi_peak_capability": "single-peak|dual-peak|multi-peak",
  "primary_measurement_mode": "power|heart-rate|pace|multi-modal",
  "zone_configuration": { "Z1–Z5 ranges per sport" }
}
```

---

## Phase 1: Database Schema

### 1.1 Create `methodology_parameters` Table

**File**: `supabase/migrations/[timestamp]_create_methodology_parameters.sql`

```sql
CREATE TABLE methodology_parameters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  methodology_code VARCHAR(50) UNIQUE NOT NULL,
  intensity_distribution_paradigm VARCHAR(30) NOT NULL,
  micro_cycle_pattern VARCHAR(30) NOT NULL,
  base_volume_model VARCHAR(30) NOT NULL,
  threshold_frequency_rule JSONB NOT NULL,
  vo2max_frequency_rule JSONB NOT NULL,
  recovery_protocol VARCHAR(30) NOT NULL,
  tapering_volume_floor_percent INTEGER DEFAULT 40,
  zone_3_characterization VARCHAR(30) NOT NULL,
  periodization_type VARCHAR(30) NOT NULL,
  multi_peak_capability VARCHAR(30) NOT NULL,
  multi_peak_min_weeks_by_distance JSONB,
  primary_measurement_mode VARCHAR(30) NOT NULL,
  zone_configuration JSONB NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  
  CONSTRAINT valid_methodology_code CHECK (methodology_code IN 
    ('seiler_polarized', 'coggan_sweet_spot', 'friel_training_bible', 
     'issurin_block', 'matveyev_linear', 'daniels_running_sciences'))
);

CREATE INDEX idx_methodology_parameters_code ON methodology_parameters(methodology_code);
```

**Test**: Seed 6 records (1 per methodology). See `reports/FINAL_PERIODIZATION_SCHEMA.md` for exact values.

### 1.2 Extend `periodization` Table

Add FLAG monitoring columns:

```sql
ALTER TABLE periodization ADD COLUMN (
  taper_floor_override_pct INTEGER,
  taper_floor_override_notes TEXT,
  
  z5_frequency_override VARCHAR(30),  -- "1-per-week" | "2-per-week" | NULL
  
  sport_zone_config JSONB,  -- Override Z3 ranges by sport (cycling ≠ running)
  
  escalation_monitoring JSONB,  -- { rhr_current, rhr_baseline, hrv_7day_avg, 
                                 --   sleep_7day_avg, subjective_feel, last_checked }
  
  limiter_diagnosis JSONB,  -- { diagnosed_date, limiter_quality, test_results, 
                            --   next_reassess, improvement_pct }
  
  calendar_strategy VARCHAR(30)  -- "dedicated_season" | "frequent_calendar" | "hybrid_cluster"
);
```

### 1.3 Wire Up Default Methodology

When coach creates new periodization:

```typescript
// app/(app)/library/periodization-service.ts (pseudo)

async function createPeriodization(coachId, methodologyCode, seasonDates) {
  // 1. Fetch defaults from methodology_parameters[methodologyCode]
  const defaults = await db.query(
    `SELECT * FROM methodology_parameters WHERE methodology_code = $1`,
    [methodologyCode]
  );

  // 2. Create periodization with inherited defaults
  const periodization = await db.query(
    `INSERT INTO periodization (...) VALUES (...)`,
    {
      coach_id: coachId,
      methodology_code: methodologyCode,
      intensity_distribution_paradigm: defaults.intensity_distribution_paradigm,
      threshold_frequency_rule: defaults.threshold_frequency_rule,
      vo2max_frequency_rule: defaults.vo2max_frequency_rule,
      // ... all 12 fields
      tapering_volume_floor_pct: defaults.tapering_volume_floor_percent,
      // ... FLAG monitoring fields: NULL (coach can override)
    }
  );

  return periodization;
}
```

**Status**: [ ] Create migration  
**Status**: [ ] Seed 6 methodology records  
**Status**: [ ] Extend periodization table  
**Status**: [ ] Wire coach inheritance flow  

---

## Phase 2: AI Prompt Integration

### 2.1 Build Interval Generator

**File**: `lib/orchestrator/interval-generator.ts` (NEW)

```typescript
export interface IntervalGeneratorInput {
  methodology: string;  // "seiler_polarized" etc.
  phase: "base" | "build" | "peak" | "taper" | "transition";
  sport: "cycling" | "running" | "swimming";
  athlete_ftp_watts?: number;
  athlete_vo2max_ml_kg?: number;
}

export interface IntervalSet {
  zone: "Z3" | "Z5";
  work_duration_min: number;
  work_duration_sec?: number;
  reps: number;
  rest_ratio: string;  // "1:0.33", "1:1.5", etc.
  example: string;
}

export async function generateIntervals(input: IntervalGeneratorInput): Promise<IntervalSet[]> {
  // 1. Fetch methodology_parameters[input.methodology]
  const config = await db.query(
    `SELECT * FROM methodology_parameters WHERE methodology_code = $1`,
    [input.methodology]
  );

  // 2. Look up interval progression table (hard-coded from FINAL_PERIODIZATION_SCHEMA.md)
  const progression = INTERVAL_PROGRESSIONS[input.methodology][input.phase];

  // 3. Adjust for sport (Z3 cycling ≠ running; see FLAG 2)
  const adjustedZones = adjustZonesByKSport(progression, input.sport);

  // 4. Return concrete intervals
  return adjustedZones;
}

const INTERVAL_PROGRESSIONS = {
  "seiler_polarized": {
    "base": {
      "Z3": null,  // Forbidden
      "Z5": {
        reps: 5, work_duration_min: 3, rest_ratio: "1:1.5",
        example: "5×3min Z5, 1:1.5 work:rest"
      }
    },
    "build": {
      "Z3": { reps: 3, work_duration_min: 9, rest_ratio: "1:2.5", ... },
      "Z5": { reps: 5, work_duration_min: 3, rest_ratio: "1:1.5", ... }
    },
    // ... continue for all 5 phases
  },
  "coggan_sweet_spot": { ... },
  // ... all 6 methodologies
};
```

**Status**: [ ] Create interval-generator.ts  
**Status**: [ ] Hard-code INTERVAL_PROGRESSIONS from table (Deliverable 1)  
**Status**: [ ] Implement sport-specific Z3 adjustment (FLAG 2)  

### 2.2 Encode FLAGS in Macro-Phase Prompts

**File**: `lib/orchestrator/prompts/macro.ts`

Add at generation time:

```typescript
const FLAG_CONTEXT = {
  FLAG_1_TAPER_FLOOR: `
    IF coach has not set taper_floor_override:
      DEFAULT to methodology_parameters.tapering_volume_floor_percent
      BUT IF athlete.ctlz < 300:
        WARN: "Low-CTL athlete (<300W). Recommend taper floor = 60% instead of default. 
               Allow coach to confirm."
      ENDIF
    ENDIF
  `,

  FLAG_4_Z5_ESCALATION: `
    IF periodization.z5_frequency_override is NULL:
      Use methodology defaults (e.g., Seiler = 1/week, Issurin = 2-3/week)
    ELSE:
      IF periodization.z5_frequency_override = "2-per-week":
        Validate escalation criteria met:
          - CTL >= 300? { check escalation_monitoring.ctlz }
          - RHR stable? { check escalation_monitoring.rhr_trend }
          - HRV not declining? { check escalation_monitoring.hrv_trend }
          - Sleep >= 7h? { check escalation_monitoring.sleep_7day_avg }
        IF any criterion fails:
          WARN coach: "Z5 escalation criteria not fully met. Consider de-escalating to 1/week."
      ENDIF
    ENDIF
  `,

  // ... FLAGS 2, 3, 5
};

function buildMacroPhasePrompt(periodization, phase) {
  return `
    METHODOLOGY: ${periodization.methodology_code}
    PHASE: ${phase}
    
    ZONE DISTRIBUTION (from methodology_parameters):
      ${JSON.stringify(periodization.intensity_distribution_paradigm)}
    
    Z3 FREQUENCY: ${periodization.threshold_frequency_rule[phase]}/week
    Z5 FREQUENCY: ${periodization.vo2max_frequency_rule[phase]}/week
    
    ${FLAG_CONTEXT.FLAG_1_TAPER_FLOOR}
    ${FLAG_CONTEXT.FLAG_4_Z5_ESCALATION}
    
    Generate workout sessions for this phase, ensuring:
    - Z3 sessions respect frequency rule
    - Z5 sessions use concrete intervals from interval_generator()
    - Recovery protocol enforced: ${periodization.recovery_protocol}
    - Zone 3 is characterized as "${periodization.zone_3_characterization}" 
      (so ${periodization.zone_3_characterization === 'forbidden' ? 'AVOID' : 'INCLUDE'})
  `;
}
```

**Status**: [ ] Add FLAG context to macro.ts  
**Status**: [ ] Call interval-generator() for all Z3/Z5 sessions  
**Status**: [ ] Test prompt output against expected intervals  

### 2.3 Add Sport-Specific Zone Transposition (FLAG 2)

**File**: `lib/periodization/zone-transposition.ts` (NEW)

```typescript
export function getZoneRangeByMeasurement(
  zone: "Z1" | "Z3" | "Z5",
  sport: "cycling" | "running" | "swimming",
  config: ZoneConfiguration
): ZoneRange {
  if (sport === "cycling") {
    return config.zones[zone];  // Direct from config (88–95% FTP for Z3)
  }

  if (sport === "running") {
    // Convert cycling Z3 88–95% FTP to running 85–95% T-pace
    // Formula: running_zone_pct ≈ cycling_zone_pct - 3%
    return {
      pct_ftp: undefined,
      pct_t_pace: [85, 95],
      description: "Threshold pace"
    };
  }

  if (sport === "swimming") {
    return {
      pct_cp: [85, 95],  // Critical Power
      description: "Threshold pace (lactate+2)"
    };
  }
}

// In macro prompt generation:
const z3_range = getZoneRangeByMeasurement("Z3", athlete.primary_sport, methodologyConfig);
// → cycling: 88–95% FTP
// → running: 85–95% T-pace
// → swimming: 85–95% CP
```

**Status**: [ ] Create zone-transposition.ts  
**Status**: [ ] Implement sport-specific conversions  
**Status**: [ ] Test all 3 sports  

---

## Phase 3: Coach UX (Overrides & Monitoring)

### 3.1 Taper Floor Override Dialog

**File**: `components/periodization/taper-floor-override-dialog.tsx` (NEW)

```typescript
export function TaperFloorOverrideDialog({
  periodization,
  athlete,
  onSave,
}: Props) {
  const defaultFloor = athlete.ctlz < 300 ? 60 : 40;
  const canRecommend = athlete.ctlz < 300;

  return (
    <Dialog>
      <DialogContent>
        <h3>Taper Volume Floor</h3>
        <p className="text-sm text-gray-600">
          Default: {defaultFloor}% 
          {canRecommend && " (ℹ️ Low-CTL athlete; recommend 60%)"}
        </p>
        <Input
          type="number"
          defaultValue={periodization.taper_floor_override_pct || defaultFloor}
          min={25}
          max={80}
          onChange={(e) => setFloor(Number(e.target.value))}
        />
        <Textarea
          placeholder="Why this override?"
          defaultValue={periodization.taper_floor_override_notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        <Button onClick={() => onSave({ floor, notes })}>Save</Button>
      </DialogContent>
    </Dialog>
  );
}
```

**Status**: [ ] Build dialog  
**Status**: [ ] Wire to periodization.update()  

### 3.2 Z5 Frequency Escalation Checklist

**File**: `components/periodization/z5-escalation-checklist.tsx` (NEW)

```typescript
export function Z5EscalationChecklist({
  periodization,
  athlete,
  onConfirm,
}: Props) {
  const criteria = {
    ctlz: athlete.ctlz >= 300,
    rhr: athleteData.rhr_current - athleteData.rhr_baseline < 5,
    hrv: athleteData.hrv_7day_trend > -15,
    sleep: athleteData.sleep_7day_avg >= 7,
    feel: athleteData.subjective_feel === "good",
  };

  const allMet = Object.values(criteria).every((c) => c);

  return (
    <Card>
      <CardHeader>Escalate Z5 to 2×/week?</CardHeader>
      <CardContent>
        <ChecklistItem met={criteria.ctlz}>
          CTL ≥ 300W (current: {athlete.ctlz}W)
        </ChecklistItem>
        <ChecklistItem met={criteria.rhr}>
          RHR stable (current: {athleteData.rhr_current}, delta: ±{athleteData.rhr_current - athleteData.rhr_baseline})
        </ChecklistItem>
        {/* ... etc */}
        
        {!allMet && (
          <Alert type="warning">
            Not all criteria met. De-escalate to 1×/week.
          </Alert>
        )}

        <Button
          disabled={!allMet}
          onClick={() => onConfirm({ z5_frequency: "2-per-week" })}
        >
          Confirm Escalation
        </Button>
      </CardContent>
    </Card>
  );
}
```

**Status**: [ ] Build checklist component  
**Status**: [ ] Wire athlete monitoring data (RHR, HRV, sleep, subjective)  

### 3.3 Limiter Reassessment Form

**File**: `components/periodization/limiter-reassessment-form.tsx` (NEW)

```typescript
export function LimiterReassessmentForm({
  periodization,
  onSubmit,
}: Props) {
  const [testResults, setTestResults] = useState({
    ftp: null,
    vo2max: null,
    peak_5s: null,
    speed_1mile: null,
  });

  function rankLimiter() {
    // Rank all four; lowest is new limiter
    return getLimitingQuality(testResults);
  }

  function getImprovementPct() {
    // Compare to last diagnosis
    const prev = periodization.limiter_diagnosis;
    const improvement = calculateImprovement(testResults, prev);
    return improvement;  // < 5% keep, 5-10% marginal, >= 10% re-rank
  }

  return (
    <Form onSubmit={() => onSubmit({
      diagnosed_date: new Date(),
      limiter_quality: rankLimiter(),
      test_results: testResults,
      improvement_pct: getImprovementPct(),
      next_reassess: addWeeks(new Date(), 12),
    })}>
      <FormField label="FTP (watts)">
        <Input type="number" value={testResults.ftp} onChange={...} />
      </FormField>
      {/* VO2max, peak 5s, speed */}
      
      <Alert>
        Current limiter: {rankLimiter()}
        {getImprovementPct() >= 10 && " ✓ Improved significantly; re-rank next block"}
      </Alert>
      
      <Button type="submit">Save Reassessment</Button>
    </Form>
  );
}
```

**Status**: [ ] Build form  
**Status**: [ ] Implement limiter ranking logic  
**Status**: [ ] Wire to periodization.limiter_diagnosis  

---

## Phase 4: Validation Gates

### 4.1 Recovery Protocol Enforcement

**File**: `lib/periodization/validate-recovery.ts` (NEW)

```typescript
export function validateRecoveryGaps(
  sessions: WorkoutSession[],
  recoveryProtocol: string
): ValidationError[] {
  const errors: ValidationError[] = [];
  const minGapHours = recoveryProtocol === "48h-hard-gap" ? 48 : 24;

  for (let i = 0; i < sessions.length - 1; i++) {
    const curr = sessions[i];
    const next = sessions[i + 1];
    
    if (isHardSession(curr) && isHardSession(next)) {
      const gapHours = (next.date - curr.date) / (1000 * 60 * 60);
      if (gapHours < minGapHours) {
        errors.push({
          sessionIds: [curr.id, next.id],
          message: `${recoveryProtocol}: Hard session gap is ${Math.round(gapHours)}h, 
                   minimum ${minGapHours}h required`
        });
      }
    }
  }

  return errors;
}
```

**Status**: [ ] Create validation function  
**Status**: [ ] Wire to macro-pipeline validation step  

### 4.2 Block Calendar vs. Race Frequency Validator (FLAG 3)

**File**: `lib/periodization/validate-calendar.ts` (NEW)

```typescript
export function validateCalendarStrategy(
  races: Race[],
  periodization: Periodization
): ValidationError[] {
  const errors: ValidationError[] = [];
  const raceCount = races.length;

  if (raceCount >= 4 && periodization.calendar_strategy === "dedicated_season") {
    errors.push({
      message: `Calendar has ${raceCount} races but using "dedicated_season" strategy 
               (designed for 1-2 races). Recommend switching to "frequent_calendar" 
               or "hybrid_cluster".`
    });
  }

  // Validate residual effect window (21-35 days between peaks)
  const peaks = races.filter((r) => r.is_peak === true);
  for (let i = 0; i < peaks.length - 1; i++) {
    const daysBetween = (peaks[i + 1].date - peaks[i].date) / (1000 * 60 * 60 * 24);
    if (daysBetween < 21 || daysBetween > 35) {
      errors.push({
        message: `Peak races must be 21-35 days apart for VO2max/FTP retention. 
                 Current gap: ${Math.round(daysBetween)} days between ${peaks[i].name} 
                 and ${peaks[i + 1].name}.`
      });
    }
  }

  return errors;
}
```

**Status**: [ ] Create calendar validator  
**Status**: [ ] Wire to coach UX (warnings on plan save)  

### 4.3 Z5 Escalation Trigger Validator

**File**: `lib/periodization/validate-z5-escalation.ts` (NEW)

```typescript
export function validateZ5EscalationCriteria(
  periodization: Periodization,
  athleteMonitoring: EscalationMonitoring
): ValidationWarning[] {
  const warnings: ValidationWarning[] = [];

  if (periodization.z5_frequency_override === "2-per-week") {
    if (athleteMonitoring.ctlz < 300) {
      warnings.push({
        severity: "high",
        message: `Z5 2×/week requires CTL ≥ 300W. Current: ${athleteMonitoring.ctlz}W. 
                 Recommend de-escalating to 1×/week.`
      });
    }

    if (athleteMonitoring.rhr_delta > 5) {
      warnings.push({
        severity: "medium",
        message: `RHR elevated (Δ+${athleteMonitoring.rhr_delta} bpm). 
                 Consider de-escalating Z5 frequency.`
      });
    }

    // ... check HRV, sleep, subjective
  }

  return warnings;
}
```

**Status**: [ ] Create escalation validator  
**Status**: [ ] Wire to weekly athlete check-in flow  

---

## Implementation Order

**Week 1 (DB & Seeds)**:
1. [ ] Create methodology_parameters table
2. [ ] Seed 6 methodology records (use Deliverable 1 exact values)
3. [ ] Extend periodization table with FLAG columns
4. [ ] Test inheritance flow (coach creates plan → defaults applied)

**Week 2 (AI Prompts)**:
5. [ ] Build interval-generator.ts
6. [ ] Hard-code INTERVAL_PROGRESSIONS
7. [ ] Implement sport-specific Z3 adjustment (FLAG 2)
8. [ ] Encode FLAGS in macro.ts

**Week 3 (Coach UX)**:
9. [ ] Taper floor override dialog
10. [ ] Z5 escalation checklist
11. [ ] Limiter reassessment form

**Week 4 (Validation)**:
12. [ ] Recovery protocol validator
13. [ ] Calendar strategy validator
14. [ ] Z5 escalation validator
15. [ ] End-to-end test (create plan → generate phase → validate → override → monitor)

---

## Test Cases

### Test 1: Seiler Polarized Plan (Low-CTL Athlete)

```typescript
const athlete = { ctlz: 280, ... };
const plan = await createPeriodization(coach, "seiler_polarized", dates);

expect(plan.intensity_distribution_paradigm).toBe("polarized");
expect(plan.threshold_frequency_rule.base).toBe("0-per-week");
expect(plan.vo2max_frequency_rule.base).toBe("1-per-week");
expect(plan.tapering_volume_floor_pct).toBe(40);
// But should warn: "Consider floor = 60% for low-CTL athlete"
```

### Test 2: Coggan Sweet Spot with Z5 Escalation

```typescript
const plan = await updatePeriodization(periodization, {
  z5_frequency_override: "2-per-week",
});

// Should pass escalation checklist:
const checklist = validateZ5EscalationCriteria(plan, athleteMonitoring);
expect(checklist.length).toBe(0);  // No warnings

// Should fail if CTL < 300:
const checklist2 = validateZ5EscalationCriteria(plan, { ctlz: 250, ... });
expect(checklist2[0].severity).toBe("high");
```

### Test 3: Friel Limiter Reassessment

```typescript
const reassessment = {
  ftp: 305,  // +5W from initial 300
  vo2max: 67,  // +2 ml/kg from initial 65
  peak_5s: 1250,  // +50W
  speed_1mile: "5:50",  // +10s improvement
};

const improvement = getImprovementPct(reassessment, periodization.limiter_diagnosis);
// Speed was limiter; now only +2.8% improvement → KEEP FOCUS on speed
```

### Test 4: Cluster Race Calendar (6 races/year)

```typescript
const races = [
  { date: "2026-04-01", is_peak: false },
  { date: "2026-05-15", is_peak: true },  // Peak 1
  { date: "2026-06-01", is_peak: false },  // Cluster race
  { date: "2026-06-05", is_peak: true },   // Peak 2 (21 days later ✓)
  // ... etc
];

const errors = validateCalendarStrategy(races, { calendar_strategy: "hybrid_cluster" });
expect(errors.length).toBe(0);  // Should be valid
```

---

## Summary

- **12 fields** encode all 6 methodologies' differences
- **5 FLAGS** handle coaching judgment (taper floor, zone transposition, calendar, Z5 escalation, limiter)
- **Concrete intervals** from research (Deliverable 1) hard-coded into engine
- **Coach UX** for all overrides + monitoring (FLAGS 1, 4, 5)
- **Validation gates** for recovery, calendar, Z5 escalation

Ready to build. See `reports/FINAL_PERIODIZATION_SCHEMA.md` for all citations and detailed coaching frameworks.
