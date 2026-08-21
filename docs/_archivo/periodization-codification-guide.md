# Periodization Codification Guide for Automated Coaching Engine

**Purpose:** Enable engineers to implement coaching methodologies deterministically with minimal coach input for Tier 1, structured input for Tier 2, and clear rejection for Tier 3.

---

## 1. Architecture Overview

```
CoachingEngine
├── load_methodology(methodology_name, race_date, coach_profile)
│   ├── TIER 1: Deterministic lookup + algorithm
│   │   ├── polarized()
│   │   ├── friel_ftp()
│   │   └── coggan_threshold()
│   ├── TIER 2: Structure + coach input UI
│   │   ├── block_issurin(coach_inputs)
│   │   └── pyramidal(coach_inputs)
│   └── TIER 3: Rejection + alternative suggestion
│       └── matveyev_linear() → "Unsupported; suggest pyramidal"
│
├── generate_phase_plan(methodology_config)
│   ├── phase_list = []
│   ├── for each phase in methodology_config.phases:
│   │   ├── phase_obj = Phase(
│   │   │   name, duration, intensity_dist, quality_sessions/week
│   │   │ )
│   │   ├── phase_obj.generate_workouts() # Uses interval_structure
│   │   └── phase_list.append(phase_obj)
│   └── return PeriodizationPlan(phase_list)
│
└── validate_and_persist(plan, athlete_id)
    ├── assert sum(intensity_distribution.values()) == 100
    ├── assert quality_sessions_per_week <= athlete_schedule.max_per_week
    ├── db.save_periodization_plan(plan, athlete_id)
    └── return success
```

---

## 2. Tier 1: Deterministic Methodologies

### 2.1 Polarized

**Characteristics:**
- Intensity distribution: Fixed (75% Z1, 5% Z2, 15% Z3, 5% Z4, 0% Z5 in base; shifts slightly in peak)
- Phases: Flexible (coach chooses base weeks, peak weeks)
- Quality sessions: Fixed (2 per week: 1×Z3 + 1×Z4, ≥48h apart)
- Deload: Every 3 weeks, 30% reduction

**Algorithm:**

```pseudocode
function load_polarized(coach_profile):
    config = METHODOLOGY_SPECS['polarized']
    
    # Coach inputs (minimal)
    base_weeks = coach_profile.get('polarized_base_weeks', default=12)
    peak_weeks = coach_profile.get('polarized_peak_weeks', default=6)
    race_date = coach_profile.race_date
    
    # Validate inputs
    assert 8 <= base_weeks <= 16
    assert 4 <= peak_weeks <= 8
    
    # Build phase list
    base_phase = Phase(
        name='base',
        weeks=base_weeks,
        intensity_distribution=config.intensity_distribution['base'],
        quality_sessions_per_week=2,
        interval_formats=[
            { zone: 'z3', duration_min: 20, repeats: 1 },  # 20 min sustained
            { zone: 'z4', duration_min: 4, repeats: 4, work_rest: '4:2' }  # 4×4
        ],
        deload={'frequency_weeks': 3, 'magnitude_pct': 30}
    )
    
    # Optional taper (1–2 weeks before race)
    taper_phase = Phase(
        name='taper',
        weeks=2,
        intensity_distribution=config.intensity_distribution['taper'],
        quality_sessions_per_week=1,
        interval_formats=[],  # Easy recovery; no intervals
        deload=None
    )
    
    peak_phase = Phase(
        name='peak',
        weeks=peak_weeks,
        intensity_distribution=config.intensity_distribution['peak'],
        quality_sessions_per_week=2,
        interval_formats=[
            { zone: 'z3', duration_min: 20, repeats: 1 },
            { zone: 'z4', duration_min: 5, repeats: 5, work_rest: '5:2' },  # 5×5
            { zone: 'z5', duration_min: 0.5, repeats: 6, work_rest: '0.5:2' }  # Sprints
        ]
    )
    
    return PeriodizationPlan(
        methodology='polarized',
        phases=[base_phase, peak_phase, taper_phase],
        total_weeks=base_weeks + peak_weeks + 2,
        race_date=race_date
    )
```

**Testing:**

```pseudocode
test_polarized():
    config = load_polarized(coach_profile={race_date: '2026-09-15', polarized_base_weeks: 12})
    
    assert config.phases[0].name == 'base'
    assert config.phases[0].weeks == 12
    assert config.phases[0].intensity_distribution['z1'] == 75
    assert config.phases[0].intensity_distribution['z3'] == 15
    assert sum(config.phases[0].intensity_distribution.values()) == 100
    
    assert config.phases[1].name == 'peak'
    assert config.phases[1].intensity_distribution['z5'] == 5
    
    # Verify interval formats are available for workout generation
    assert any(fmt['zone'] == 'z4' for fmt in config.phases[1].interval_formats)
    
    print("✓ Polarized passed all validation")
```

---

### 2.2 Friel/FTP (Backward Planning)

**Characteristics:**
- Intensity distribution: Fixed by phase
- Phases: MANDATORY deterministic sequence (Base 8–14w, Build 6–10w, Peak 2–4w, Taper exactly 2w)
- Backward planning: Race date - 2w (taper) - 4w (peak) - 8w (build) - 12w (base) = 26 weeks
- Quality sessions: Ramp from base (1–2) → build/peak (2) → taper (1)

**Algorithm:**

```pseudocode
function load_friel_ftp(coach_profile):
    config = METHODOLOGY_SPECS['friel_ftp']
    
    race_date = coach_profile.race_date
    assert race_date is not None
    
    # Coach inputs (semi-flexible)
    base_weeks = coach_profile.get('friel_base_weeks', default=12)
    build_weeks = coach_profile.get('friel_build_weeks', default=8)
    peak_weeks = coach_profile.get('friel_peak_weeks', default=3)
    # Taper is MANDATORY: always 2 weeks
    
    # Validate inputs
    assert 8 <= base_weeks <= 14
    assert 6 <= build_weeks <= 10
    assert 2 <= peak_weeks <= 4
    # Taper fixed at 2
    
    # Backward planning: calculate start date
    total_weeks = base_weeks + build_weeks + peak_weeks + 2
    plan_start_date = race_date - weeks(total_weeks)
    
    # Build phase list (in chronological order)
    base_phase = Phase(
        name='base',
        weeks=base_weeks,
        start_date=plan_start_date,
        end_date=plan_start_date + weeks(base_weeks),
        intensity_distribution=config.intensity_distribution['base'],
        quality_sessions_per_week=1,
        interval_formats=[
            { zone: 'z3', duration_min: 8, repeats: 1, work_rest: 'n/a', description: '1×8 min @ 90% FTP' }
        ],
        volume_target_hours_per_week=10  # Coach assigns
    )
    
    build_phase = Phase(
        name='build',
        weeks=build_weeks,
        start_date=base_phase.end_date,
        end_date=base_phase.end_date + weeks(build_weeks),
        intensity_distribution=config.intensity_distribution['specific'],  # Note: Friel uses 'specific' for build
        quality_sessions_per_week=2,
        interval_formats=[
            { zone: 'z3', duration_min: 8, repeats: 2, work_rest: '8:3', description: '2×8 min @ 90% FTP' },
            { zone: 'z4', duration_min: 3, repeats: 4, work_rest: '3:2', description: '4×3 min @ 105–120% FTP' }
        ],
        volume_ramp_rate_pct_per_week=10  # 10–15% standard
    )
    
    peak_phase = Phase(
        name='peak',
        weeks=peak_weeks,
        start_date=build_phase.end_date,
        end_date=build_phase.end_date + weeks(peak_weeks),
        intensity_distribution=config.intensity_distribution['peak'],
        quality_sessions_per_week=2,
        interval_formats=[
            { zone: 'z3', duration_min: 10, repeats: 1, work_rest: 'n/a', description: '1×10–15 min @ FTP' },
            { zone: 'z4', duration_min: 5, repeats: 4, work_rest: '5:2', description: '4×5 min or 6×3 min @ 110–130% FTP' }
        ]
    )
    
    taper_phase = Phase(
        name='taper',
        weeks=2,  # MANDATORY: always 2
        start_date=peak_phase.end_date,
        end_date=race_date,
        intensity_distribution=config.intensity_distribution['taper'],
        quality_sessions_per_week=1,
        interval_formats=[
            { zone: 'z3', duration_min: 5, repeats: 1, description: 'Light threshold; maintain feel' }
        ],
        description: 'Reduce to 50–60% of normal volume. Taper is mandatory and exactly 2 weeks.'
    )
    
    return PeriodizationPlan(
        methodology='friel_ftp',
        phases=[base_phase, build_phase, peak_phase, taper_phase],
        plan_start_date=plan_start_date,
        race_date=race_date,
        total_weeks=total_weeks,
        backward_planned=True
    )
```

**Testing:**

```pseudocode
test_friel_ftp():
    race_date = Date('2026-09-15')
    config = load_friel_ftp(coach_profile={
        race_date: race_date,
        friel_base_weeks: 12,
        friel_build_weeks: 8,
        friel_peak_weeks: 3
    })
    
    # Verify taper is MANDATORY 2 weeks
    assert config.phases[-1].name == 'taper'
    assert config.phases[-1].weeks == 2
    assert config.phases[-1].end_date == race_date
    
    # Verify backward planning
    total_weeks = 12 + 8 + 3 + 2  # 25 weeks
    expected_start = race_date - weeks(total_weeks)
    assert config.plan_start_date == expected_start
    
    # Verify intensity distribution is correct
    assert config.phases[0].intensity_distribution['z1'] == 70
    assert config.phases[2].intensity_distribution['z5'] == 10  # Peak phase
    
    # Verify quality sessions ramp
    assert config.phases[0].quality_sessions_per_week == 1
    assert config.phases[1].quality_sessions_per_week == 2
    
    print("✓ Friel/FTP passed all validation")
```

---

### 2.3 Coggan/Threshold (Sweet Spot Focus)

**Characteristics:**
- Intensity distribution: Fixed by phase, embraces Z2 (unlike Polarized)
- Sweet spot zone (Z3): 88–93% FTP, core of methodology
- Phases: Base, Build, Peak, Taper (flexible durations like Polarized)
- Quality sessions: 1–2 per week

**Algorithm:**

```pseudocode
function load_coggan_threshold(coach_profile):
    config = METHODOLOGY_SPECS['coggan_threshold']
    
    # Coach inputs
    base_weeks = coach_profile.get('coggan_base_weeks', default=10)
    build_weeks = coach_profile.get('coggan_build_weeks', default=8)
    peak_weeks = coach_profile.get('coggan_peak_weeks', default=3)
    
    # Validate
    assert 8 <= base_weeks <= 12
    assert 6 <= build_weeks <= 10
    assert 2 <= peak_weeks <= 4
    
    base_phase = Phase(
        name='base',
        weeks=base_weeks,
        intensity_distribution=config.intensity_distribution['base'],
        quality_sessions_per_week=1,
        interval_formats=[
            { zone: 'z2', duration_min: 120, repeats: 1, description: '2h Z2 endurance' }
        ],
        emphasis='aerobic base; Z2 emphasis'
    )
    
    build_phase = Phase(
        name='build',
        weeks=build_weeks,
        intensity_distribution=config.intensity_distribution['build'],
        quality_sessions_per_week=2,
        interval_formats=[
            { 
                zone: 'z3_sweetspot',
                duration_min: 20,
                repeats: 2,
                work_rest: '20:5',
                ftp_pct: '88–93%',
                description: '2×20 min sweet spot @ 88–93% FTP'
            },
            {
                zone: 'z4',
                duration_min: 3,
                repeats: 5,
                work_rest: '3:2',
                ftp_pct: '105–120%',
                description: '5×3 min @ 105–120% FTP'
            }
        ],
        emphasis: 'sweet spot; efficient aerobic work'
    )
    
    peak_phase = Phase(
        name='peak',
        weeks=peak_weeks,
        intensity_distribution=config.intensity_distribution['peak'],
        quality_sessions_per_week=2,
        interval_formats=[
            {
                zone: 'z3_sweetspot',
                duration_min: 30,
                repeats: 1,
                ftp_pct: '90–100%',
                description: '1×30 min sweet spot @ FTP'
            },
            {
                zone: 'z4',
                duration_min: 5,
                repeats: 4,
                work_rest: '5:2',
                ftp_pct: '110–130%',
                description: '4×5 min @ 110–130% FTP'
            }
        ]
    )
    
    taper_phase = Phase(
        name='taper',
        weeks=1,  # Flexible, unlike Friel
        intensity_distribution=config.intensity_distribution['taper'],
        quality_sessions_per_week=1,
        interval_formats=[]
    )
    
    return PeriodizationPlan(
        methodology='coggan_threshold',
        phases=[base_phase, build_phase, peak_phase, taper_phase],
        total_weeks=base_weeks + build_weeks + peak_weeks + 1
    )
```

---

## 3. Tier 2: Hybrid Methodologies (Structure + Coach Input)

### 3.1 Block Periodization (Issurin)

**Characteristics:**
- Block sequence: MANDATORY (Accumulation → Intensification → Realization)
- Durations: Flexible (2–4w, 2–4w, 1–2w per block)
- Intensity targets: **COACH INPUT** required (e.g., "Z3 % in accumulation")
- Repeating blocks: Multiple mesocycles can be chained

**Algorithm:**

```pseudocode
function load_block_issurin(coach_profile, coach_inputs):
    config = METHODOLOGY_SPECS['block_issurin']
    
    # Required coach inputs
    assert 'num_blocks' in coach_inputs, "Coach must specify number of blocks"
    assert 'accumulation_z3_pct' in coach_inputs, "Coach must specify Z3 % in accumulation"
    assert 'intensification_z4_pct' in coach_inputs, "Coach must specify Z4 % in intensification"
    assert 'intensification_z5_pct' in coach_inputs, "Coach must specify Z5 % in intensification"
    
    num_blocks = coach_inputs['num_blocks']
    accumulation_z3_pct = coach_inputs['accumulation_z3_pct']
    intensification_z4_pct = coach_inputs['intensification_z4_pct']
    intensification_z5_pct = coach_inputs['intensification_z5_pct']
    
    # Validate inputs
    assert 1 <= num_blocks <= 4, "Typically 1–4 blocks per macrocycle"
    assert 5 <= accumulation_z3_pct <= 30, "Z3 in accumulation typically 5–30%"
    assert 10 <= intensification_z4_pct <= 40, "Z4 in intensification typically 10–40%"
    
    all_phases = []
    
    for block_num in range(num_blocks):
        accumulation_phase = Phase(
            name=f'accumulation_{block_num+1}',
            weeks=3,  # Coach can override: 2–4 typical
            intensity_distribution={
                'z1': coach_inputs.get('accumulation_z1_pct', 50),
                'z2': coach_inputs.get('accumulation_z2_pct', 30),
                'z3': accumulation_z3_pct,
                'z4': 5,
                'z5': 0
            },
            quality_sessions_per_week=1,
            interval_formats=[
                { 
                    zone: 'z3',
                    duration_min: 15,
                    repeats: 1,
                    description: 'Long threshold block in accumulation'
                }
            ],
            description: 'High volume, moderate intensity; aerobic base and strength'
        )
        
        intensification_phase = Phase(
            name=f'intensification_{block_num+1}',
            weeks=3,  # Coach can override: 2–4 typical
            intensity_distribution={
                'z1': coach_inputs.get('intensification_z1_pct', 30),
                'z2': coach_inputs.get('intensification_z2_pct', 20),
                'z3': 20,
                'z4': intensification_z4_pct,
                'z5': intensification_z5_pct
            },
            quality_sessions_per_week=2,
            interval_formats=[
                {
                    zone: 'z4',
                    duration_min: 5,
                    repeats: 4,
                    work_rest: '5:1',
                    description: 'VO₂max repeats in intensification'
                },
                {
                    zone: 'z5',
                    duration_min: 1,
                    repeats: 4,
                    work_rest: '1:3',
                    description: 'Power/sprint work'
                }
            ],
            description: 'Moderate volume, high intensity; sport-specific power'
        )
        
        realization_phase = Phase(
            name=f'realization_{block_num+1}',
            weeks=1,  # Coach can override: 1–2 typical
            intensity_distribution={
                'z1': 40,
                'z2': 20,
                'z3': 15,
                'z4': 15,
                'z5': 10
            },
            quality_sessions_per_week=1,
            interval_formats=[
                { description: 'Race simulation or easy recovery week' }
            ],
            description: 'Low volume, very high intensity; race preparation or auto-deload'
        )
        
        all_phases.extend([accumulation_phase, intensification_phase, realization_phase])
    
    return PeriodizationPlan(
        methodology='block_issurin',
        phases=all_phases,
        total_weeks=sum(p.weeks for p in all_phases),
        coach_inputs=coach_inputs
    )
```

**Coach Input UI Pattern:**

```pseudocode
def coach_input_block_issurin():
    coach_ui = {
        'num_blocks': slider(min=1, max=4, default=2, label="How many blocks?"),
        'accumulation_z3_pct': slider(min=5, max=30, default=15, label="Z3 % in accumulation"),
        'intensification_z4_pct': slider(min=10, max=40, default=25, label="Z4 % in intensification"),
        'intensification_z5_pct': slider(min=5, max=20, default=10, label="Z5 % in intensification"),
    }
    
    # Validate totals sum to 100%
    for block in range(coach_ui['num_blocks']):
        accum_sum = (coach_ui.get('accumulation_z1_pct', 50)
                     + coach_ui.get('accumulation_z2_pct', 30)
                     + coach_ui['accumulation_z3_pct']
                     + 5 + 0)
        assert accum_sum == 100, f"Accumulation phase intensities don't sum to 100%: {accum_sum}"
    
    return coach_ui
```

---

### 3.2 Pyramidal (Flexible Intensity)

**Characteristics:**
- Z2 allowed (unlike Polarized's strict 5%)
- Phases: Base, Specific, Peak, Taper (coach-flexible durations)
- Intensity targets: **COACH INPUT** required (Z1, Z2, Z3 % per phase)
- Bridges Polarized and Threshold approaches

**Algorithm:**

```pseudocode
function load_pyramidal(coach_profile, coach_inputs):
    config = METHODOLOGY_SPECS['pyramidal']
    
    # Required coach inputs: intensity distribution per phase
    assert 'base_z1_pct' in coach_inputs and 'base_z2_pct' in coach_inputs
    assert 'peak_z4_pct' in coach_inputs
    
    # Coach also provides phase durations (optional; defaults available)
    base_weeks = coach_inputs.get('base_weeks', 10)
    specific_weeks = coach_inputs.get('specific_weeks', 6)
    peak_weeks = coach_inputs.get('peak_weeks', 3)
    
    base_phase = Phase(
        name='base',
        weeks=base_weeks,
        intensity_distribution={
            'z1': coach_inputs['base_z1_pct'],
            'z2': coach_inputs['base_z2_pct'],
            'z3': coach_inputs.get('base_z3_pct', 100 - coach_inputs['base_z1_pct'] - coach_inputs['base_z2_pct']),
            'z4': 0,
            'z5': 0
        },
        # Sum should equal 100%; validate
        quality_sessions_per_week=1,
        interval_formats=[
            {
                zone: 'z2',
                duration_min: 120,
                repeats: 1,
                description: 'Z2 moderate-intensity base'
            },
            {
                zone: 'z3',
                duration_min: 20,
                repeats: 1,
                description: 'Z3 threshold'
            }
        ]
    )
    
    specific_phase = Phase(
        name='specific',
        weeks=specific_weeks,
        intensity_distribution={
            'z1': coach_inputs.get('specific_z1_pct', 50),
            'z2': coach_inputs.get('specific_z2_pct', 25),
            'z3': coach_inputs.get('specific_z3_pct', 20),
            'z4': coach_inputs.get('specific_z4_pct', 5),
            'z5': 0
        },
        quality_sessions_per_week=2,
        interval_formats=[
            {
                zone: 'z3',
                duration_min: 10,
                repeats: 2,
                work_rest: '10:2',
                description: 'Repeated threshold'
            },
            {
                zone: 'z4',
                duration_min: 4,
                repeats: 5,
                work_rest: '4:1',
                description: 'VO₂max'
            }
        ]
    )
    
    peak_phase = Phase(
        name='peak',
        weeks=peak_weeks,
        intensity_distribution={
            'z1': coach_inputs.get('peak_z1_pct', 45),
            'z2': coach_inputs.get('peak_z2_pct', 15),
            'z3': coach_inputs.get('peak_z3_pct', 15),
            'z4': coach_inputs.get('peak_z4_pct', 15),
            'z5': coach_inputs.get('peak_z5_pct', 10)
        },
        quality_sessions_per_week=2
    )
    
    return PeriodizationPlan(
        methodology='pyramidal',
        phases=[base_phase, specific_phase, peak_phase],
        coach_inputs=coach_inputs
    )
```

**Coach Input UI Pattern:**

```pseudocode
def coach_input_pyramidal():
    coach_ui = {
        'base_z1_pct': slider(min=50, max=70, default=60, label="Base Z1 %"),
        'base_z2_pct': slider(min=15, max=35, default=25, label="Base Z2 %"),
        'base_z3_pct': auto_calculated,  # Remaining %
        
        'specific_z3_pct': slider(min=10, max=25, default=20, label="Specific Z3 %"),
        'specific_z4_pct': slider(min=5, max=15, default=10, label="Specific Z4 %"),
        
        'peak_z4_pct': slider(min=10, max=20, default=15, label="Peak Z4 %"),
        'peak_z5_pct': slider(min=5, max=15, default=10, label="Peak Z5 %"),
    }
    
    # Validation
    def validate_phase_distribution(z1, z2, z3, z4, z5):
        total = z1 + z2 + z3 + z4 + z5
        assert total == 100, f"Intensities sum to {total}, not 100%"
    
    return coach_ui
```

---

## 4. Tier 3: Unsupported (Matveyev Linear)

**Why it's unsupported:**
- No quantified intensity distribution (purely conceptual: "volume high→low, intensity low→high")
- No phase durations specified
- No progression rates quantified
- Predates modern power measurement; unimplementable

**Code Pattern:**

```pseudocode
function load_matveyev_linear(coach_profile):
    warn("⚠ Matveyev Linear is not supported in automated engine.")
    print("""
    Reason: Matveyev (1981) provides a purely conceptual framework without
    quantified parameters (intensity %, phase durations, progression rates).
    
    Recommendation: Use Pyramidal instead, which bridges the same philosophical
    gap but with measurable parameters.
    """)
    
    # Fallback to Pyramidal
    return load_pyramidal(coach_profile, coach_inputs={
        'base_z1_pct': 60,
        'base_z2_pct': 25,
        'base_z3_pct': 15
    })
```

---

## 5. Validation & Integration

### 5.1 Phase Validation

```pseudocode
function validate_phase(phase):
    # Intensity distribution sums to 100%
    total = sum(phase.intensity_distribution.values())
    assert total == 100, f"Phase {phase.name} intensities sum to {total}, not 100%"
    
    # Quality sessions don't exceed athlete schedule
    athlete_max_per_week = athlete.profile.max_quality_sessions_per_week  # e.g., 3
    assert phase.quality_sessions_per_week <= athlete_max_per_week
    
    # Phase duration reasonable
    assert 1 <= phase.weeks <= 20, f"Phase duration {phase.weeks} weeks seems off"
    
    # Interval formats match intensity distribution
    for fmt in phase.interval_formats:
        zone = fmt['zone']
        zone_num = extract_zone_number(zone)  # 'z3' → 3
        assert phase.intensity_distribution[f'z{zone_num}'] > 0, \
            f"Phase {phase.name} has {zone} interval but 0% intensity in that zone"
    
    return True
```

### 5.2 Integration with Harness Periodization

```pseudocode
function materialize_periodization_into_macros(periodization_plan, athlete_id):
    """
    Called by harness-periodization to convert PeriodizationPlan into
    concrete Phase records in database.
    """
    
    for phase in periodization_plan.phases:
        macro = Macro(
            athlete_id=athlete_id,
            phase_name=phase.name,
            weeks=phase.weeks,
            start_date=phase.start_date,
            end_date=phase.end_date,
            methodology=periodization_plan.methodology,
            intensity_distribution=phase.intensity_distribution,
            quality_sessions_per_week=phase.quality_sessions_per_week,
            interval_formats=phase.interval_formats,
            deload_info=phase.deload
        )
        db.insert_macro(macro)
    
    # Mark periodization plan as materialized
    db.update_periodization_plan_status(periodization_plan.id, status='materialized')
```

### 5.3 Workout Generation from Phase Config

```pseudocode
function generate_workouts_for_phase(phase):
    """
    Given a phase with intensity distribution and interval formats,
    generate concrete workout prescriptions.
    """
    
    workouts = []
    
    for week in range(phase.weeks):
        # Determine number of quality sessions this week
        quality_sessions = phase.quality_sessions_per_week
        
        for session_num in range(quality_sessions):
            # Select interval format based on phase focus
            interval_fmt = select_interval_for_phase(
                phase.name,
                session_num,
                phase.interval_formats
            )
            
            workout = Workout(
                phase_id=phase.id,
                week=week,
                session_number=session_num,
                type=interval_fmt['zone'],
                duration_min=interval_fmt['duration_min'],
                repeats=interval_fmt['repeats'],
                work_rest_ratio=interval_fmt.get('work_rest_ratio', None),
                description=interval_fmt['description'],
                intensity_distribution_target=phase.intensity_distribution
            )
            
            workouts.append(workout)
        
        # Add easy rides to meet intensity distribution targets
        easy_hours = calculate_easy_hours_needed(
            phase.intensity_distribution['z1'],
            week_hours=phase.volume_target_hours_per_week
        )
        
        easy_workout = Workout(
            type='z1_easy',
            duration_hours=easy_hours,
            description='Easy aerobic base'
        )
        workouts.append(easy_workout)
    
    return workouts
```

---

## 6. Example: Full End-to-End Flow

### Scenario: Coach selects Friel/FTP for 9/15/2026 race

```pseudocode
# 1. Coach input
coach_input = {
    methodology: 'friel_ftp',
    race_date: Date('2026-09-15'),
    friel_base_weeks: 12,
    friel_build_weeks: 8,
    friel_peak_weeks: 3
}

# 2. Load methodology
periodization_plan = load_methodology(
    methodology_name='friel_ftp',
    race_date=coach_input['race_date'],
    coach_profile=coach_input
)

# Output:
# PeriodizationPlan(
#   methodology='friel_ftp',
#   phases=[
#     Phase(name='base', weeks=12, start='2025-09-15', z1%=70, z2%=20, ...),
#     Phase(name='build', weeks=8, start='2025-11-24', z1%=60, z2%=15, ...),
#     Phase(name='peak', weeks=3, start='2026-01-19', z1%=50, z2%=10, ...),
#     Phase(name='taper', weeks=2, start='2026-02-09', z1%=70, z2%=20, ...)
#   ]
# )

# 3. Validate plan
assert validate_periodization(periodization_plan)

# 4. Persist to database
db.save_periodization_plan(periodization_plan, athlete_id=123)

# 5. Materialize into macros (harness integration)
materialize_periodization_into_macros(periodization_plan, athlete_id=123)

# 6. Generate workouts
for phase in periodization_plan.phases:
    workouts = generate_workouts_for_phase(phase)
    for workout in workouts:
        db.insert_workout(workout)

print(f"✓ Periodization plan created: {periodization_plan.total_weeks} weeks, ending {coach_input['race_date']}")
```

---

## 7. Testing Checklist

- [ ] **Tier 1 tests**: Each methodology produces correct intensity % by phase
- [ ] **Tier 1 tests**: Phase durations respect ranges (or fixed if mandatory)
- [ ] **Tier 1 tests**: Interval formats available for workout generation
- [ ] **Tier 2 tests**: Coach input validation (ranges, sum to 100%)
- [ ] **Tier 2 tests**: Coach inputs produce correct phase configs
- [ ] **Integration tests**: Periodization plan persists to database
- [ ] **Integration tests**: Harness-periodization reads plan and materializes macros
- [ ] **Integration tests**: Workouts generated from phase configs
- [ ] **Edge cases**: Race date far in future (>6 months) — appropriate phase durations
- [ ] **Edge cases**: Race date near (< 4 weeks) — degrade gracefully
- [ ] **UI tests**: Coach input prompts for Tier 2 methodologies appear
- [ ] **Validation tests**: Invalid coach inputs rejected with clear messages

---

## 8. Future Extensions

### Multi-Sport Periodization
```pseudocode
# Extension: Allow different methodologies per discipline (triathlon)
function load_multi_discipline_periodization(coach_profile):
    cycling_plan = load_friel_ftp(...)  # 12w base, 8w build
    running_plan = load_polarized(...)  # 10w base, 6w peak
    swimming_plan = load_coggan_threshold(...)  # 10w base, 8w build
    
    return TriathlonPeriodizationPlan(
        cycling=cycling_plan,
        running=running_plan,
        swimming=swimming_plan,
        synchronized_macrocycle=True  # Phases aligned across sports
    )
```

### Adaptive Methodology Selection
```pseudocode
# Extension: Coach feedback drives methodology selection
def recommend_methodology_for_athlete(athlete_profile):
    # Coach feedback: "This athlete responds well to consistent intensity"
    # → Recommend Polarized or Friel
    
    # Coach feedback: "This athlete struggles with threshold; needs sweet spot"
    # → Recommend Coggan/Threshold
    
    # Coach feedback: "This athlete tolerates block structure well"
    # → Recommend Block (Issurin)
```

---

**Document Version:** 1.0  
**Status:** Production-ready for Tier 1 & 2 engineering  
**Next Steps:** Implement Tier 1, validate with 3 athletes, then Tier 2
