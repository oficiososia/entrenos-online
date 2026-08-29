import { describe, it, expect } from "vitest";
import {
  formatDuration,
  formatPace,
  formatCyclingPower,
  formatVolume,
  formatDays,
  eventTypeLabel,
  disciplineLabel,
  WEEKDAY_LABELS,
} from "@/lib/format";

describe("formatDuration", () => {
  it("devuelve '—' para valores nulos / 0 / NaN / negativos", () => {
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(undefined)).toBe("—");
    expect(formatDuration(0)).toBe("—");
    expect(formatDuration(-10)).toBe("—");
    expect(formatDuration(Number.NaN)).toBe("—");
  });

  it("formatea segundos < 60 con sufijo \"", () => {
    expect(formatDuration(1)).toBe("1\"");
    expect(formatDuration(45)).toBe("45\"");
    expect(formatDuration(59.4)).toBe("59\""); // redondeo
  });

  it("formatea minutos exactos como m'", () => {
    expect(formatDuration(60)).toBe("1'");
    expect(formatDuration(300)).toBe("5'");
  });

  it("formatea minutos + segundos como m'ss\"", () => {
    expect(formatDuration(90)).toBe("1'30\"");
    expect(formatDuration(125)).toBe("2'5\"");
  });

  it("formatea horas exactas como Nh", () => {
    expect(formatDuration(3600)).toBe("1h");
    expect(formatDuration(7200)).toBe("2h");
  });

  it("formatea horas + minutos como Nh M'", () => {
    expect(formatDuration(3660)).toBe("1h 1'");
    expect(formatDuration(5430)).toBe("1h 30'");
  });
});

describe("formatPace", () => {
  it("devuelve '—' para entradas inválidas", () => {
    expect(formatPace(null, "km")).toBe("—");
    expect(formatPace(undefined, "km")).toBe("—");
    expect(formatPace(0, "100m")).toBe("—");
    expect(formatPace(-30, "km")).toBe("—");
  });

  it("formatea pace por km", () => {
    expect(formatPace(360, "km")).toBe("6:00 /km");
    expect(formatPace(245, "km")).toBe("4:05 /km");
  });

  it("formatea pace por 100m (natación)", () => {
    expect(formatPace(120, "100m")).toBe("2:00 /100m");
    expect(formatPace(95, "100m")).toBe("1:35 /100m");
  });

  it("rellena los segundos con cero a la izquierda", () => {
    expect(formatPace(367, "km")).toBe("6:07 /km");
    expect(formatPace(61, "km")).toBe("1:01 /km");
  });
});

describe("formatCyclingPower", () => {
  it("devuelve '—' para nulos/NaN", () => {
    expect(formatCyclingPower(null)).toBe("—");
    expect(formatCyclingPower(undefined)).toBe("—");
    expect(formatCyclingPower(Number.NaN)).toBe("—");
  });

  it("formatea W/kg con dos decimales y COMA decimal", () => {
    expect(formatCyclingPower(3)).toBe("3,00 W/kg");
    expect(formatCyclingPower(3.456)).toBe("3,46 W/kg");
    expect(formatCyclingPower(4.2)).toBe("4,20 W/kg");
  });
});

describe("formatVolume", () => {
  it("devuelve '—' para nulos/0/negativos", () => {
    expect(formatVolume(null)).toBe("—");
    expect(formatVolume(undefined)).toBe("—");
    expect(formatVolume(0)).toBe("—");
    expect(formatVolume(-1)).toBe("—");
  });

  it("formatea metros bajo 1000 como Nm", () => {
    expect(formatVolume(100)).toBe("100m");
    expect(formatVolume(800)).toBe("800m");
  });

  it("formatea km enteros sin decimales", () => {
    expect(formatVolume(1000)).toBe("1km");
    expect(formatVolume(5000)).toBe("5km");
  });

  it("formatea km no enteros con hasta 2 decimales (sin trailing zeros)", () => {
    expect(formatVolume(1500)).toBe("1.5km");
    expect(formatVolume(1250)).toBe("1.25km");
  });
});

describe("formatDays", () => {
  it("devuelve cadena vacía si no hay días", () => {
    expect(formatDays([])).toBe("");
  });

  it("formatea con iniciales y separador ' · '", () => {
    expect(formatDays([1, 2, 4])).toBe("L · M · J");
    expect(formatDays([7])).toBe("D");
  });

  it("ordena por día de la semana", () => {
    expect(formatDays([5, 1, 3])).toBe("L · X · V");
  });

  it("ignora días fuera de rango", () => {
    expect(formatDays([0, 1, 8])).toBe("L");
  });

  it("WEEKDAY_LABELS tiene 7 elementos L..D", () => {
    expect(WEEKDAY_LABELS).toEqual(["L", "M", "X", "J", "V", "S", "D"]);
  });
});

describe("eventTypeLabel", () => {
  it("mapea todos los códigos conocidos", () => {
    expect(eventTypeLabel("sprint")).toBe("Sprint");
    expect(eventTypeLabel("olimpico")).toBe("Olímpico");
    expect(eventTypeLabel("medio")).toBe("Medio");
    expect(eventTypeLabel("iron")).toBe("Ironman");
    expect(eventTypeLabel("otro")).toBe("Otro");
  });

  it("usa 'Sin especificar' para null o desconocidos", () => {
    expect(eventTypeLabel(null)).toBe("Sin especificar");
    expect(eventTypeLabel("xxx")).toBe("Sin especificar");
  });
});

describe("disciplineLabel", () => {
  it("mapea códigos conocidos", () => {
    expect(disciplineLabel("natacion")).toBe("Natación");
    expect(disciplineLabel("ciclismo")).toBe("Ciclismo");
    expect(disciplineLabel("carrera")).toBe("Carrera");
  });

  it("usa fallback al código si es desconocido", () => {
    expect(disciplineLabel("triatlon")).toBe("triatlon");
  });
});
