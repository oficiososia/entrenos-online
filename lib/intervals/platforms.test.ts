import { describe, expect, it } from "vitest";

import {
  COMO_ACTIVAR_GARMIN_ENTRENOS,
  ICU_PLATFORMS,
  avisoDeCadena,
  flagsFromStored,
  frasePorCadena,
  parseIcuConnections,
  platformByKey,
  relojDelAtleta,
  resumirCadena,
} from "@/lib/intervals/platforms";

/** Respuesta real de su API (21-ago-2026), recortada a lo que importa. */
const RESPUESTA_REAL_TODO_APAGADO = {
  id: "i664334",
  garmin_health_connected: false,
  garmin_training_connected: false,
  polar_connected: false,
  suunto_connected: false,
  coros_connected: false,
  concept2_connected: false,
  zepp_connected: false,
  huawei_connected: false,
  wahoo_connected: false,
  zwift_connected: false,
  oura_connected: false,
  whoop_connected: false,
  strava_connected: false,
  dropbox_connected: false,
  hammerhead_connected: false,
  tp_virtual_connected: false,
  rouvy_connected: false,
  mywhoosh_connected: false,
  biketerra_connected: false,
  tymewear_connected: false,
};

describe("catálogo de plataformas", () => {
  it("cubre las 20 banderas que devuelve su API", () => {
    const claves = Object.keys(RESPUESTA_REAL_TODO_APAGADO).filter((k) =>
      k.endsWith("_connected"),
    );
    expect(ICU_PLATFORMS).toHaveLength(claves.length);
    for (const clave of claves) {
      const key = clave.replace(/_connected$/, "");
      expect(platformByKey(key as never)).not.toBeNull();
    }
  });

  it("no repite claves", () => {
    const keys = ICU_PLATFORMS.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("parseIcuConnections", () => {
  it("lee la respuesta real con todo apagado", () => {
    const flags = parseIcuConnections(RESPUESTA_REAL_TODO_APAGADO);
    expect(Object.values(flags).every((v) => v === false)).toBe(true);
  });

  it("solo acepta el booleano true — ni 'true' ni 1 cuentan como conectado", () => {
    const flags = parseIcuConnections({
      garmin_training_connected: "true",
      coros_connected: 1,
      wahoo_connected: true,
    });
    expect(flags.garmin_training).toBe(false);
    expect(flags.coros).toBe(false);
    expect(flags.wahoo).toBe(true);
  });

  it("ignora plataformas que no conocemos en vez de romper", () => {
    const flags = parseIcuConnections({
      plataforma_inventada_connected: true,
      coros_connected: true,
    });
    expect(flags.coros).toBe(true);
    expect(Object.keys(flags)).toHaveLength(ICU_PLATFORMS.length);
  });

  it("no revienta con basura", () => {
    expect(parseIcuConnections(null)).toEqual({});
    expect(parseIcuConnections("nada")).toEqual({});
    expect(parseIcuConnections(undefined)).toEqual({});
  });
});

describe("flagsFromStored", () => {
  // La regresión que motivó esta función: guardábamos `{coros: true}` y lo
  // releíamos con el parser de su API, que busca `coros_connected` → todo a
  // false. Una plataforma conectada se enseñaba como desconectada, sin error.
  it("lee las banderas ya normalizadas que guardamos nosotros", () => {
    const flags = flagsFromStored({ coros: true, garmin_training: true, strava: false });
    expect(flags.coros).toBe(true);
    expect(flags.garmin_training).toBe(true);
    expect(flags.strava).toBe(false);
  });

  it("y el parser de su API NO sirve para lo guardado (por eso son dos)", () => {
    expect(parseIcuConnections({ coros: true }).coros).toBe(false);
    expect(flagsFromStored({ coros_connected: true }).coros).toBe(false);
  });

  it("no revienta con basura", () => {
    expect(flagsFromStored(null)).toEqual({});
    expect(flagsFromStored(42)).toEqual({});
  });
});

describe("resumirCadena", () => {
  it("sin nada enlazado, el plan no llega a ningún sitio", () => {
    const estado = resumirCadena(parseIcuConnections(RESPUESTA_REAL_TODO_APAGADO));
    expect(estado.conectadas).toHaveLength(0);
    expect(estado.llegaAlDispositivo).toBe(false);
    expect(frasePorCadena(estado)).toContain("no llega a ningún reloj");
  });

  it("con Garmin de entrenos, la cadena se cierra", () => {
    const estado = resumirCadena({ garmin_training: true, strava: true });
    expect(estado.llegaAlDispositivo).toBe(true);
    expect(estado.destinosDelPlan.map((p) => p.key)).toEqual(["garmin_training"]);
    expect(frasePorCadena(estado)).toContain("Garmin Connect (entrenos)");
  });

  it("el Garmin de SALUD no cierra la cadena — es el otro enlace", () => {
    const estado = resumirCadena({ garmin_health: true });
    expect(estado.conectadas).toHaveLength(1);
    expect(estado.llegaAlDispositivo).toBe(false);
    expect(frasePorCadena(estado)).toContain("solo está enlazado para salud");
  });

  it("con solo un rodillo virtual, avisa en vez de prometer", () => {
    const estado = resumirCadena({ zwift: true });
    expect(estado.llegaAlDispositivo).toBe(false);
    expect(estado.destinosSinConfirmar.map((p) => p.key)).toEqual(["zwift"]);
    expect(frasePorCadena(estado)).toContain("no está confirmado");
  });

  it("cuenta como fuente de actividad tanto el reloj como Strava", () => {
    const estado = resumirCadena({ coros: true, strava: true, oura: true });
    expect(estado.fuentesDeActividad.map((p) => p.key).sort()).toEqual([
      "coros",
      "strava",
    ]);
  });

  it("con Garmin enlazado, publicar no añade ninguna coletilla", () => {
    expect(avisoDeCadena(resumirCadena({ garmin_training: true }))).toBe("");
  });

  it("sin reloj enlazado, publicar avisa de que no llega al dispositivo", () => {
    const aviso = avisoDeCadena(resumirCadena({ strava: true }));
    expect(aviso).toContain("no tiene ningún reloj enlazado");
  });

  it("sin comprobar nunca, el aviso dice eso y no que no tenga nada", () => {
    const aviso = avisoDeCadena(null);
    expect(aviso).toContain("no hemos comprobado");
    expect(aviso).not.toContain("no tiene ningún reloj");
  });

  it("respeta el orden del catálogo: primero lo que baja al reloj", () => {
    const estado = resumirCadena({ strava: true, coros: true, wahoo: true });
    expect(estado.conectadas.map((p) => p.key)).toEqual([
      "coros",
      "wahoo",
      "strava",
    ]);
  });
});

describe("relojDelAtleta — ¿le llega el entreno a su reloj?", () => {
  it("Garmin solo para actividades (el caso del 24-oct) → falta «Upload planned workouts»", () => {
    expect(relojDelAtleta({ garmin_health: true, garmin_training: false })).toBe("garmin-sin-entrenos");
  });
  it("con el envío de entrenos de Garmin → recibe", () => {
    expect(relojDelAtleta({ garmin_health: true, garmin_training: true })).toBe("recibe");
  });
  it("COROS enlazado → recibe (su API no separa la casilla)", () => {
    expect(relojDelAtleta({ coros: true })).toBe("recibe");
  });
  it("solo Strava o nada → sin reloj", () => {
    expect(relojDelAtleta({ strava: true })).toBe("sin-reloj");
    expect(relojDelAtleta({})).toBe("sin-reloj");
  });
});

describe("Garmin enlazado sin el permiso de entrenos (revisión del 20-dic-2026)", () => {
  const soloSalud = resumirCadena({ garmin_health: true, strava: true });

  it("se detecta y se dice con las instrucciones", () => {
    expect(soloSalud.garminSinEntrenos).toBe(true);
    expect(frasePorCadena(soloSalud)).toContain("Upload planned workouts");
    expect(frasePorCadena(soloSalud)).toContain(COMO_ACTIVAR_GARMIN_ENTRENOS);
    expect(avisoDeCadena(soloSalud)).toContain("Upload planned workouts");
  });

  it("con el permiso de entrenos no se avisa de nada", () => {
    const entera = resumirCadena({ garmin_health: true, garmin_training: true });
    expect(entera.garminSinEntrenos).toBe(false);
    expect(avisoDeCadena(entera)).toBe("");
  });

  it("sin Garmin, el aviso de siempre", () => {
    const nada = resumirCadena({ strava: true });
    expect(nada.garminSinEntrenos).toBe(false);
    expect(frasePorCadena(nada)).not.toContain("Garmin");
  });
});
