/**
 * Tests para lib/athletes/editable-fields.ts
 *
 * Cobertura defensiva del helper `isEditableByAthlete` y de las listas
 * canónicas. Defensa contra:
 *  - Drift accidental: que alguien añada un campo coach-only a la lista shared.
 *  - Case-sensitivity: el helper debe ser estricto (no normaliza).
 *  - Campos inventados o vacíos: rechazo limpio.
 */

import { describe, it, expect } from "vitest"

import {
  ATHLETE_EDITABLE_FIELDS,
  ATHLETE_COACH_ONLY_FIELDS,
  isEditableByAthlete,
} from "@/lib/athletes/editable-fields"

describe("ATHLETE_EDITABLE_FIELDS", () => {
  it("no contiene ningún campo coach-only (no hay solape)", () => {
    const shared = new Set<string>(ATHLETE_EDITABLE_FIELDS)
    for (const coachOnly of ATHLETE_COACH_ONLY_FIELDS) {
      expect(shared.has(coachOnly)).toBe(false)
    }
  })

  it("no contiene duplicados", () => {
    const unique = new Set(ATHLETE_EDITABLE_FIELDS)
    expect(unique.size).toBe(ATHLETE_EDITABLE_FIELDS.length)
  })

  it("incluye los 9 campos canónicos de BD.x", () => {
    expect(ATHLETE_EDITABLE_FIELDS).toEqual(
      expect.arrayContaining([
        "modality",
        "includes_gym",
        "weekly_hours_target",
        "min_weekly_hours",
        "max_weekly_hours",
        "current_fitness_level",
        "recovery_cycle_weeks",
        "available_days",
        "birthdate",
      ]),
    )
    expect(ATHLETE_EDITABLE_FIELDS).toHaveLength(9)
  })
})

describe("ATHLETE_COACH_ONLY_FIELDS", () => {
  it("incluye los campos sensibles (notas del coach + material de la ficha)", () => {
    expect(ATHLETE_COACH_ONLY_FIELDS).toEqual(
      expect.arrayContaining([
        "coach_notes",
        "constraints_notes",
        "notes",
        // Ficha deportiva (spec §2.3): el material decide dónde cae el nado,
        // así que manda el entrenador — el atleta no lo edita.
        "equipment_profile",
      ]),
    )
    expect(ATHLETE_COACH_ONLY_FIELDS).toHaveLength(4)
  })

  it("no contiene duplicados", () => {
    const unique = new Set(ATHLETE_COACH_ONLY_FIELDS)
    expect(unique.size).toBe(ATHLETE_COACH_ONLY_FIELDS.length)
  })
})

describe("isEditableByAthlete", () => {
  it("devuelve true para cada campo en ATHLETE_EDITABLE_FIELDS", () => {
    for (const field of ATHLETE_EDITABLE_FIELDS) {
      expect(isEditableByAthlete(field)).toBe(true)
    }
  })

  it("devuelve false para cada campo en ATHLETE_COACH_ONLY_FIELDS", () => {
    for (const field of ATHLETE_COACH_ONLY_FIELDS) {
      expect(isEditableByAthlete(field)).toBe(false)
    }
  })

  it("devuelve false para campos inventados", () => {
    expect(isEditableByAthlete("foo")).toBe(false)
    expect(isEditableByAthlete("password")).toBe(false)
    expect(isEditableByAthlete("coach_id")).toBe(false)
    expect(isEditableByAthlete("user_id")).toBe(false)
    expect(isEditableByAthlete("id")).toBe(false)
  })

  it("devuelve false para string vacío", () => {
    expect(isEditableByAthlete("")).toBe(false)
  })

  it("es case-sensitive: 'Modality' (capitalizado) NO coincide", () => {
    expect(isEditableByAthlete("modality")).toBe(true)
    expect(isEditableByAthlete("Modality")).toBe(false)
    expect(isEditableByAthlete("MODALITY")).toBe(false)
  })

  it("rechaza strings con whitespace o caracteres adyacentes", () => {
    expect(isEditableByAthlete(" modality")).toBe(false)
    expect(isEditableByAthlete("modality ")).toBe(false)
    expect(isEditableByAthlete("modality\n")).toBe(false)
    expect(isEditableByAthlete("modality;")).toBe(false)
  })

  it("rechaza intentos de path traversal o SQL injection en el nombre", () => {
    expect(isEditableByAthlete("modality; DROP TABLE athletes;--")).toBe(false)
    expect(isEditableByAthlete("../coach_notes")).toBe(false)
    expect(isEditableByAthlete("modality OR 1=1")).toBe(false)
  })
})
