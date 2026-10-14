import { describe, expect, it } from "vitest";

import {
  gruposACrear,
  leerAlta,
  lineasDesdeZips,
  repetidasPorNombre,
  textoDeLineas,
  type AtletaDelRoster,
  type GrupoExistente,
} from "./alta-en-bloque";

// Nombres y emails INVENTADOS.
const roster: AtletaDelRoster[] = [
  { id: "r1", nombre: "Lucía", apellidos: "Garrido Sanz", email: "lucia@ejemplo.test" },
  { id: "r2", nombre: "Mario", apellidos: "Ortiz", email: null },
];
const grupos: GrupoExistente[] = [{ id: "g1", nombre: "Élite" }];
const ctx = { roster, grupos };

describe("leerAlta — el formato pegado", () => {
  it("columnas separadas por tabulador (lo que sale de una hoja) o por «;»", () => {
    const l = leerAlta("Ana\tPérez\tana@ejemplo.test\tClub\nBea;Soto;bea@ejemplo.test;Club", ctx);
    expect(l.map((x) => [x.nombre, x.apellidos, x.email, x.grupo])).toEqual([
      ["Ana", "Pérez", "ana@ejemplo.test", "Club"],
      ["Bea", "Soto", "bea@ejemplo.test", "Club"],
    ]);
  });

  it("email y grupo son opcionales", () => {
    const [a, b] = leerAlta("Ana;Pérez\nBea;Soto;bea@ejemplo.test", ctx);
    expect([a.email, a.grupo]).toEqual([null, null]);
    expect([b.email, b.grupo]).toEqual(["bea@ejemplo.test", null]);
    expect([a.estado, b.estado]).toEqual(["nueva", "nueva"]);
  });

  it("la cabecera (Nombre · Apellidos…) se detecta y se salta; las líneas vacías no cuentan", () => {
    const l = leerAlta("Nombre;Apellidos;Email;Grupo\n\nAna;Pérez\n\n", ctx);
    expect(l).toHaveLength(1);
    expect(l[0].nombre).toBe("Ana");
    // El número de línea es el del texto pegado.
    expect(l[0].numero).toBe(3);
  });

  it("un atleta llamado «Nombre» sin ser cabecera no se salta (necesita «Apellidos» en la segunda columna)", () => {
    const l = leerAlta("Nombre;Pérez", ctx);
    expect(l).toHaveLength(1);
    expect(l[0].estado).toBe("nueva");
  });

  it("CRLF y BOM", () => {
    const l = leerAlta("﻿Ana;Pérez\r\nBea;Soto\r\n", ctx);
    expect(l.map((x) => x.nombre)).toEqual(["Ana", "Bea"]);
  });

  it("las comillas de una hoja en los extremos de la celda se quitan", () => {
    expect(leerAlta('"Ana";"Pérez López"', ctx)[0].apellidos).toBe("Pérez López");
  });
});

describe("leerAlta — errores de la línea", () => {
  it("sin nombre, sin apellidos o sin separador: sin_nombre", () => {
    for (const texto of [";Pérez", "Ana;", "Ana Pérez", "\t\ta@ejemplo.test"]) {
      const [l] = leerAlta(texto, ctx);
      expect(l.estado, texto).toBe("error");
      expect(l.motivo, texto).toBe("sin_nombre");
      expect(l.mensaje).toBeTruthy();
    }
  });

  it("email inválido", () => {
    const [l] = leerAlta("Ana;Pérez;esto-no-es-un-email", ctx);
    expect(l).toMatchObject({ estado: "error", motivo: "email_invalido" });
    expect(l.mensaje).toContain("esto-no-es-un-email");
  });

  it("email repetido en la lista (sin mayúsculas): LAS DOS líneas son error, no se adivina cuál es la buena", () => {
    const l = leerAlta("Ana;Pérez;Pareja@Ejemplo.test\nBea;Soto;pareja@ejemplo.test\nCarla;Gil;otra@ejemplo.test", ctx);
    expect(l.map((x) => x.estado)).toEqual(["error", "error", "nueva"]);
    expect(l[0].motivo).toBe("email_repetido_en_la_lista");
    expect(l[1].motivo).toBe("email_repetido_en_la_lista");
  });

  it("email ya usado por OTRA ficha (el nombre es distinto): error", () => {
    const [l] = leerAlta("Pedro;Gil;LUCIA@ejemplo.test", ctx);
    expect(l).toMatchObject({ estado: "error", motivo: "email_usado_por_otra_ficha" });
    expect(l.mensaje).toContain("Lucía");
  });

  it("nombre de grupo demasiado largo: error de grupo", () => {
    const [l] = leerAlta(`Ana;Pérez;;${"x".repeat(81)}`, ctx);
    expect(l).toMatchObject({ estado: "error", motivo: "grupo_invalido" });
  });
});

describe("leerAlta — ya existe", () => {
  it("el mismo email (sin mayúsculas) y el mismo nombre: ya_existe, con la ficha que ya hay", () => {
    const [l] = leerAlta("Lucía;Garrido Sanz;LUCIA@ejemplo.test", ctx);
    expect(l).toMatchObject({ estado: "ya_existe", existenteId: "r1" });
  });

  it("el mismo email con el nombre sin el segundo apellido: sigue siendo la misma persona", () => {
    const [l] = leerAlta("Lucia;Garrido;lucia@ejemplo.test", ctx);
    expect(l).toMatchObject({ estado: "ya_existe", existenteId: "r1" });
  });

  it("el mismo nombre completo normalizado (tildes y mayúsculas aparte), aunque la ficha no tenga email", () => {
    const [l] = leerAlta("MARIO;ortiz", ctx);
    expect(l).toMatchObject({ estado: "ya_existe", existenteId: "r2" });
  });

  it("un ya_existe no pide crear grupo ni se mueve", () => {
    const [l] = leerAlta("Mario;Ortiz;;Grupo nuevo", ctx);
    expect(l.estado).toBe("ya_existe");
    expect(l.crearGrupo).toBe(false);
    expect(l.grupoId).toBeNull();
  });

  it("solo coincide el nombre de pila: es otra persona y se crea", () => {
    const [l] = leerAlta("Mario;Zubiri", ctx);
    expect(l.estado).toBe("nueva");
  });
});

describe("leerAlta — el grupo", () => {
  it("un grupo que existe (sin mayúsculas ni tildes): se usa su id y no se crea", () => {
    const [l] = leerAlta("Ana;Pérez;;ELITE", ctx);
    expect(l).toMatchObject({ estado: "nueva", grupoId: "g1", crearGrupo: false, grupo: "ELITE" });
  });

  it("un grupo que no existe: crearGrupo, y dos líneas con el mismo grupo nuevo lo crean UNA vez", () => {
    const l = leerAlta("Ana;Pérez;;Club Norte\nBea;Soto;;club  norte\nCarla;Gil;;Otro", ctx);
    expect(l.map((x) => x.crearGrupo)).toEqual([true, true, true]);
    expect(gruposACrear(l)).toEqual(["Club Norte", "Otro"]);
  });

  it("los grupos de líneas que no se van a crear no cuentan", () => {
    const l = leerAlta("Mario;Ortiz;;Fantasma\nAna;Pérez;;Real", ctx);
    expect(gruposACrear(l)).toEqual(["Real"]);
  });
});

describe("leerAlta — el grupo por defecto y los grupos que no se crean", () => {
  it("las líneas sin grupo reciben el grupo por defecto; las que traen el suyo lo conservan", () => {
    const l = leerAlta("Ana;Pérez\nBea;Soto;;Club Norte", { ...ctx, grupoPorDefecto: "Élite" });
    expect(l[0]).toMatchObject({ estado: "nueva", grupo: "Élite", grupoId: "g1", crearGrupo: false });
    expect(l[1]).toMatchObject({ estado: "nueva", grupo: "Club Norte", crearGrupo: true });
  });

  it("sin grupo por defecto, las líneas sin grupo siguen sin él", () => {
    const [l] = leerAlta("Ana;Pérez", { ...ctx, grupoPorDefecto: null });
    expect(l.grupo).toBeNull();
  });

  it("un grupo nuevo desmarcado en «crear el grupo X»: el atleta va SIN grupo y el grupo no se crea", () => {
    const l = leerAlta("Ana;Pérez;;Club Norte\nBea;Soto;;club  norte\nCarla;Gil;;Otro", {
      ...ctx,
      gruposQueNoSeCrean: ["club norte"],
    });
    expect(l.map((x) => x.crearGrupo)).toEqual([false, false, true]);
    expect(l[0].grupoId).toBeNull();
    expect(l[0].mensaje).toContain("sin grupo");
    expect(gruposACrear(l)).toEqual(["Otro"]);
  });

  it("desmarcar un grupo que ya existe no hace nada: se usa su id", () => {
    const [l] = leerAlta("Ana;Pérez;;Élite", { ...ctx, gruposQueNoSeCrean: ["elite"] });
    expect(l).toMatchObject({ grupoId: "g1", crearGrupo: false });
  });
});

describe("repetidasPorNombre", () => {
  it("avisa de las líneas nuevas cuyo nombre ya escribió otra línea nueva (sin tildes ni mayúsculas)", () => {
    const l = leerAlta("Ana;Pérez\nBea;Soto\nANA;perez\nAna;Pérez;ana2@ejemplo.test", ctx);
    expect([...repetidasPorNombre(l)]).toEqual([
      [3, 1],
      [4, 1],
    ]);
  });

  it("no cuenta las líneas que ya existen ni las que tienen error", () => {
    const l = leerAlta("Mario;Ortiz\nMario;Ortiz\nAna;Pérez;mal-email\nAna;Pérez;mal-email", ctx);
    expect(repetidasPorNombre(l).size).toBe(0);
  });
});

describe("lineasDesdeZips — «Rellenar con los nombres de los ZIP»", () => {
  it("una línea por persona aunque haya varios ZIP suyos y copias; el último es el nombre", () => {
    const l = lineasDesdeZips([
      "WorkoutExport-Garrido-Lucia-2024-07-01-2025-07-01.zip",
      "WorkoutExport-Garrido-Lucia-2025-07-01-2026-07-01.zip",
      "WorkoutExport-Garrido-Lucia-2025-07-01-2026-07-01 (1).zip",
      "WorkoutExport-Ortiz-de-Zarate-Mario-2025-07-01-2026-07-01.zip",
    ]);
    expect(l).toEqual([
      { nombre: "Lucia", apellidos: "Garrido", email: "", grupo: "" },
      { nombre: "Mario", apellidos: "Ortiz de Zarate", email: "", grupo: "" },
    ]);
  });

  it("los ficheros que no son ZIP de TP, o sin nombre, no dan línea", () => {
    expect(lineasDesdeZips(["workouts.csv", "WorkoutExport-2024-07-01-2025-07-01.zip", "foto.png"])).toEqual([]);
  });

  it("el texto propuesto se vuelve a leer como líneas válidas", () => {
    const texto = textoDeLineas(lineasDesdeZips(["WorkoutExport-Zubiri-Marta-2025-07-01-2026-07-01.zip"]));
    expect(texto).toBe("Marta\tZubiri\t\t");
    const [l] = leerAlta(texto, ctx);
    expect(l).toMatchObject({ estado: "nueva", nombre: "Marta", apellidos: "Zubiri", email: null, grupo: null });
  });
});
