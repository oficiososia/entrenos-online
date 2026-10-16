import { describe, it, expect } from "vitest";
import { formatDuration, formatHorasMinutos, formatNumber, formatPace, formatCyclingPower, formatVolume, formatBlockTarget, formatDays, eventTypeLabel, disciplineLabel, MEDIDA_MINIMA_CREIBLE_M, MEDIDA_MINIMA_CREIBLE_S, WEEKDAY_LABELS, formatNumberConSigno } from "@/lib/format";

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

describe("formatNumber — decimals: \"auto\"", () => {
  it("escribe LOS DECIMALES QUE EL NÚMERO TRAE, ni uno más ni uno menos", () => {
    // Los tres valores reales de una fila del panel de cumplimiento.
    expect(formatNumber(23.33, "auto")).toBe("23,33"); // target_pct (2)
    expect(formatNumber(18.8, "auto")).toBe("18,8"); //   plan_pct   (1)
    expect(formatNumber(-4.5, "auto")).toBe("-4,5"); //   delta      (1)
  });

  it("un entero se queda entero: NO estrena decimales", () => {
    expect(formatNumber(0, "auto")).toBe("0");
    expect(formatNumber(8, "auto")).toBe("8");
    expect(formatNumber(70, "auto")).toBe("70");
  });

  it("no arrastra la basura de coma flotante que ningún humano escribió", () => {
    // `0.02 * 100` es 2.0000000000000004 en IEEE-754. Sin el tope, `String(v)`
    // devolvería dieciséis decimales inventados.
    expect(formatNumber(0.02 * 100, "auto")).toBe("2");
  });

  it("`decimals` numérico sigue mandando sobre lo que traiga el valor", () => {
    // Quien SABE su precisión la pasa; `"auto"` es solo para cuando no se sabe.
    expect(formatNumber(23.33, 1)).toBe("23,3");
    expect(formatNumber(18.8, 2)).toBe("18,80");
    expect(formatNumber(4.2, 0)).toBe("4");
  });

  it("mantiene el agrupamiento de millar de `es-ES` en modo auto", () => {
    expect(formatNumber(21556.5, "auto")).toBe("21.556,5");
  });

  it("devuelve '—' para nulos/NaN, como en modo numérico", () => {
    expect(formatNumber(null, "auto")).toBe("—");
    expect(formatNumber(undefined, "auto")).toBe("—");
    expect(formatNumber(Number.NaN, "auto")).toBe("—");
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

  it("escribe metros crudos, con la unidad separada", () => {
    expect(formatVolume(100)).toBe("100 m");
    expect(formatVolume(800)).toBe("800 m");
    expect(formatVolume(2350)).toBe("2350 m");
  });

  it("NUNCA pasa a kilómetros, ni siquiera en los redondos", () => {
    // Su decisión del 2026-08-29: en dos años de notación no hay ni un decimal,
    // y «km» aparece 3 veces y siempre entero. `1.5km` no es su idioma.
    expect(formatVolume(1000)).toBe("1000 m");
    expect(formatVolume(5000)).toBe("5000 m");
    expect(formatVolume(1500)).toBe("1500 m");
    expect(formatVolume(1250)).toBe("1250 m");
    expect(formatVolume(19000)).toBe("19.000 m");
  });

  it("agrupa el millar como `es-ES`: a 4 cifras NO, a 5 sí (RAE, no es un bug)", () => {
    // `minimumGroupingDigits = 2`. Ver la nota de `formatNumber`: forzar
    // `useGrouping: "always"` deja dos convenciones conviviendo.
    expect(formatVolume(1490)).toBe("1490 m");
    expect(formatVolume(21556)).toBe("21.556 m");
  });

  it("redondea al metro en vez de arrastrar decimales de un escalado", () => {
    expect(formatVolume(1233.4)).toBe("1233 m");
  });
});

describe("formatBlockTarget", () => {
  const bloque = (m: number | null, s: number | null) => ({
    target_volume_meters: m,
    target_duration_seconds: s,
  });

  it("prefiere la distancia cuando el bloque la fija", () => {
    expect(formatBlockTarget(bloque(19000, 3600))).toBe("19.000 m");
    expect(formatBlockTarget(bloque(800, null))).toBe("800 m");
  });

  it("se cae a la duración cuando no hay distancia", () => {
    expect(formatBlockTarget(bloque(null, 5400))).toBe("1h 30'");
  });

  it("devuelve null sin bloque o sin ninguna de las dos", () => {
    expect(formatBlockTarget(null)).toBeNull();
    expect(formatBlockTarget(undefined)).toBeNull();
    expect(formatBlockTarget(bloque(null, null))).toBeNull();
  });

  /* El bloque 154 es ciclismo·Z6·N10: guarda un `target_volume_meters` de 10
     que NO son metros — es el `2x(5x(…))` de su peldaño base, un conteo de
     repeticiones metido en una columna de metros. El calendario lo anunciaba
     como «10m» encima de una salida de bici de 20' en Z6. Un hueco es mejor
     que una cifra que no se sostiene. */
  it("no pinta una medida que no se sostiene: el conteo de series de un bloque de bici", () => {
    expect(formatBlockTarget(bloque(10, null))).toBeNull();
    expect(formatBlockTarget(bloque(1, null))).toBeNull();
    expect(formatBlockTarget(bloque(8, null))).toBeNull();
  });

  it("tampoco pinta el minuto suelto de los bloques de carrera Z8", () => {
    expect(formatBlockTarget(bloque(null, 60))).toBeNull();
  });

  it("una distancia que no se sostiene NO tapa una duración que sí", () => {
    expect(formatBlockTarget(bloque(10, 3600))).toBe("1h");
  });

  it("respeta los suelos exactos", () => {
    expect(formatBlockTarget(bloque(MEDIDA_MINIMA_CREIBLE_M, null))).toBe("50 m");
    expect(formatBlockTarget(bloque(MEDIDA_MINIMA_CREIBLE_M - 1, null))).toBeNull();
    expect(formatBlockTarget(bloque(null, MEDIDA_MINIMA_CREIBLE_S))).toBe("2'");
    expect(formatBlockTarget(bloque(null, MEDIDA_MINIMA_CREIBLE_S - 1))).toBeNull();
  });

  /* Los mínimos que SÍ se sostienen, medidos sobre los 502 bloques: 75 m en
     natación y 600 m en carrera. Ninguno de los dos puede caerse. */
  it("deja pasar los volúmenes legítimos más pequeños del catálogo", () => {
    expect(formatBlockTarget(bloque(75, null))).toBe("75 m");
    expect(formatBlockTarget(bloque(600, null))).toBe("600 m");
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

describe("formatHorasMinutos", () => {
  it("escribe h:mm con los minutos a dos cifras", () => {
    expect(formatHorasMinutos(9 * 3600 + 45 * 60)).toBe("9:45");
    expect(formatHorasMinutos(30 * 60)).toBe("0:30");
    expect(formatHorasMinutos(10 * 3600 + 5 * 60)).toBe("10:05");
  });

  it("redondea al minuto más cercano y no deja 60 minutos", () => {
    expect(formatHorasMinutos(3600 - 20)).toBe("1:00");
    expect(formatHorasMinutos(89)).toBe("0:01");
  });

  it("cero es un total ('0:00'); sin dato o negativo es '—'", () => {
    expect(formatHorasMinutos(0)).toBe("0:00");
    expect(formatHorasMinutos(null)).toBe("—");
    expect(formatHorasMinutos(undefined)).toBe("—");
    expect(formatHorasMinutos(Number.NaN)).toBe("—");
    expect(formatHorasMinutos(-60)).toBe("—");
  });
  it("con las opciones de la Foto: sin valor en blanco y un negativo como 0:00", () => {
    const foto = { sinValor: "", negativoComoCero: true } as const;
    expect(formatHorasMinutos(null, foto)).toBe("");
    expect(formatHorasMinutos(Number.NaN, foto)).toBe("");
    expect(formatHorasMinutos(-120, foto)).toBe("0:00");
    expect(formatHorasMinutos(5400, foto)).toBe("1:30");
    // Sin opciones, lo de siempre.
    expect(formatHorasMinutos(-120)).toBe("—");
  });
  it("con signo, para una diferencia (la fila Δ de volúmenes): «+3:20», «-1:05», «0:00»", () => {
    expect(formatHorasMinutos(3 * 3600 + 20 * 60, { conSigno: true })).toBe("+3:20");
    expect(formatHorasMinutos(-(65 * 60), { conSigno: true })).toBe("-1:05");
    // Redondeado al minuto antes del signo: −20 s no es «-0:00».
    expect(formatHorasMinutos(-20, { conSigno: true })).toBe("0:00");
    expect(formatHorasMinutos(null, { conSigno: true })).toBe("—");
  });
});

describe("formatNumberConSigno — el TSB y la rampa de la Foto y del mapa", () => {
  it("coma decimal de la casa y signo: «+3,5», «-31», «0»", () => {
    expect(formatNumberConSigno(3.46, 1)).toBe("+3,5");
    expect(formatNumberConSigno(-31, 0)).toBe("-31");
    expect(formatNumberConSigno(-0.8, 1)).toBe("-0,8");
    expect(formatNumberConSigno(0, 0)).toBe("0");
  });

  it("lo que redondea a cero no lleva signo («0,0», nunca «-0,0» ni «+0,0»)", () => {
    expect(formatNumberConSigno(-0.04, 1)).toBe("0,0");
    expect(formatNumberConSigno(0.04, 1)).toBe("0,0");
  });
});
