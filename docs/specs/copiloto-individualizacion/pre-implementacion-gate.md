# Gate de pre-implementacion del motor de individualizacion

> Estado: **checkpoint bloqueante**. Fecha: 2026-07-01.
> Proposito: el motor NO se codifica hasta que este documento este cerrado. Integra dos
> entradas: (1) el rediseno de objetivos a texto libre por disciplina
> (`objetivos-v2-freetext.md`); (2) el veredicto de veracidad de datos
> (`veracidad-datos.md`). Cada punto ROJO tiene una accion concreta.

---

## 1. Rediseno de objetivos: de catalogo cerrado a texto libre

### Que cambia respecto al plan y al mockup

- **Antes (catalogo de 7).** Un objetivo era un enum unico para todo el plan:
  `z2dev`, `umbral`, `durabilidad`, `tecnica`, `vo2max`, `fuerza`, `taper`. Una etiqueta
  por semana, sin distinguir disciplina. El mockup lo pintaba como una fila `k:'obj'` global
  (`mockup/index.html`, `rows()` ~L437), con badge de color por semana.
- **Ahora (texto libre por disciplina).** El objetivo es la tupla
  `{ discipline: swim|bike|run, week_range, free_text }`. El coach escribe una frase por cada
  disciplina que quiera dirigir (0-3); las vacias siguen el enfasis base de fase/metodologia.
- **El catalogo de 7 NO desaparece: se degrada a sugerencias.** Pasa a ser chips de texto plano
  bajo el textarea de cada disciplina. Pulsar un chip inserta la frase (editable); el backend
  nunca ve un id de chip, solo la frase resultante.
- **El objetivo lo interpreta el modelo, no un enum.** El texto es input, no dato final: se
  genera una propuesta (delta de zona + volumen + foco + rationale citado + confianza) que el
  coach acepta o descarta (Modo B). Nunca se aplica sola.

### Que tool / UI hay que ajustar

- **Tool nueva `set_period_objective`**: `{discipline, week_range, free_text, plan_id}` devuelve
  `{proposal, preview}`. Formaliza y reemplaza la tool indefinida del catalogo anterior. No aplica
  nada; entrega propuesta + preview para decision del coach.
- **Tabla nueva `period_objectives`**: `(plan_id, discipline, week_from, week_to, free_text,
  zone_weight_delta jsonb, volume_delta_pct, rationale, confidence, status, timestamps)`. El texto
  se persiste siempre, aceptado o no.
- **Contrato del motor**: `emphasis_weights` gana el termino NUEVO
  `period_objective_delta[disciplina][zona][semana]`. Regla critica: si hay objetivo aceptado,
  su `zone_weight_delta` **sustituye** (no multiplica) el `phase_sequence_factor` de esa
  disciplina en ese tramo, para no duplicar el sesgo.
- **Precedencia** (el objetivo ocupa el escalon del viejo catalogo): edicion manual de celda
  (Modo A) > objetivo de periodo aceptado (Modo B, por disciplina) > dial global > default del
  motor. Un objetivo aceptado no borra overrides previos.
- **Invariantes intactas**: suma de zona = 100% por disciplina/semana (delta normalizado a suma 0),
  tope de HIT/semana, floor de 2% por zona. El objetivo solo mueve zona y volumen dentro de la
  disciplina y del rango; no mueve fases ni reparte horas entre disciplinas.
- **UI de la foto transpuesta**: se elimina la fila `k:'obj'` global; cada bloque de disciplina
  (Nado, Bici, Carrera) gana su propia fila `Objetivo` antes de sus filas de horas/sesiones. El
  panel "Asignar objetivo" abre tres bloques (textarea + chips) con Cancelar / Generar propuestas.
  Chip en celda con texto truncado, rationale en popover, color por disciplina.
- **Migracion del mockup**: `OBJ` (enum) pasa a `SUGGESTED_CHIPS` (texto plano) por disciplina;
  `w.obj` pasa a `w.objSwim`/`w.objBike`/`w.objRun` = `{text, rationale, color} | null`.

---

## 2. Veredicto de veracidad: verde / ambar / rojo

Regla de oro para el codigo: solo Bosquet, Nielsen, Impellizzeri, Buist, Silva Oliveira,
Filipas (direccion), Karsten y Joyner (direccion) pueden emitir marcador `[evidencia]`. Todo lo
demas (Coggan/Allen/Friel/Couzens/practica, cualquier `target_pct` de plantilla, cualquier
magnitud de shift por zona) emite `[heuristica]`.

### VERDE: verificado, usar tal cual (bien etiquetado)

- **Taper: reducir volumen 41-60%, mantener intensidad**: Bosquet 2007 (n=27, coincide exacto).
  `intensity_pct` 0.95-1.0.
- **>30% semanal = mas lesion**: Nielsen 2014. Real, con matiz: distancia de carrera en novatos,
  2 semanas, NO CTL. Usar como caution, no como ley de CTL.
- **La regla del 10% no tiene soporte**: Buist 2008 (RCT GRONORUN). Usar como negativa.
- **ACWR no es predictor mecanicista**: Impellizzeri 2020. Usar como caution, no como palanca.
- **Ventaja polarizada pequena y condicional; SMD 0.24 VO2 / -0.01 TT**: Silva Oliveira 2024
  (coincide exacto). Solo en VO2, no en time-trial ni a largo plazo.
- **Secuencia PYR->POL > etiqueta (direccion)**: Filipas 2022 (n=60 hombres). Valida la
  direccion; NO cuantifica shifts por zona.
- **FTP != CP != MLSS no intercambiables**: Karsten 2021 (n=17).
- **Constantes PMC CTL=42d / ATL=7d**: convencion Coggan/Allen, estandar de industria. Etiquetar
  como convencion, no como fisiologia RCT.
- **+11.7% VO2peak polarizado**: Stoggl & Sperlich 2014. El numero es correcto, pero es dato de
  distribucion de intensidad (TID): usar SOLO como dato de TID, NUNCA como respaldo de taper.

### AMBAR: heuristica, usar SOLO etiquetada `[heuristica]` en el rationale

- **`phase_sequence_factor` magnitudes (+15% Z1-Z2, -10% Z4-Z5, etc.)**: direccion Filipas OK;
  los numeros NO estan en Filipas. Rationale: "direccion validada por Filipas 2022, magnitudes
  estimadas". Nunca citar Filipas como fuente del porcentaje.
- **`k = 0.10` del sesgo del limitador**: Joyner & Coyle 2008 avala que el limitante es
  deporte-especifico, pero NO da ningun %. Todo rationale del bonus lleva `[heuristica]`, nunca
  `[evidencia]`. No hay RCT de % optimo en triatlon.
- **Cap rampa absoluto 5-8 CTL/sem; sub-cap 5 carrera**: Nielsen da el 30%, no el absoluto. El
  hibrido 5/8 es juicio de ingenieria + practitioner.
- **TSB objetivo +15/+25 dia A**: convencion de practitioner (Coggan/Couzens/Friel), sin RCT del
  rango exacto. Default +20 aceptable, etiquetado.
- **Descarga flexible 4-8 sem; volumen -40/60% en deload**: Bell 2022 existe, pero es cualitativo
  y de fuerza/fisico-culturismo. Etiquetar `[heuristica, transferencia de fuerza]`; no presentar
  como dato de resistencia.

### ROJO: inventado o fuente no verificada. CORREGIR antes de codificar

| # | Problema | Accion concreta |
|---|----------|-----------------|
| R1 | **`intensity_pct = 0.85` del taper** (`diseno.md` 2.4, `TAPER_BY_METHODOLOGY`) contradice a Bosquet, que manda mantener intensidad. Ya decidido D-C, pero el 0.85 sigue en el diseno. | Eliminar el 0.85 del CODIGO, no solo del texto. Subir a 0.95-1.0. |
| R2 | **Cita del "mantener intensidad" mal atribuida.** El diseno la cuelga de Stoggl & Sperlich 2014 (que es TID, no taper). | Reatribuir a **Bosquet 2007 / Mujika & Padilla 2003**. Cambiar la cita en `TAPER_BY_METHODOLOGY`. |
| R3 | **Migracion `zone_templates_distance`: los `target_pct` (12%, 6%, 20%, 21%...) son heuristica de ingenieria, no medida, y "Laursen 2002" esta mal atribuido** (Laursen 2002 = HIIT, no Ironman-Z3). | Quitar "Laursen 2002" como respaldo del numero. Reatribuir la DIRECCION a **Munoz/Esteve-Lanao 2014 (IM-TID) + Friel (practitioner)**. Marcar TODOS los `target_pct` como plantilla `[heuristica]`. La direccion (larga=Z3, corta=Z5-Z8) es defendible; los numeros exactos no. |
| R4 | **`k = 0.10` del sesgo del limitador presentado sin etiqueta.** Joyner & Coyle no da ningun %. | Asegurar que el CODIGO emita `[heuristica]` en todo rationale que use el bonus del limitador. Nunca `[evidencia]`. |
| R5 | **Deload -40/60% citado como dato de Bell 2022.** Bell es cualitativo, de fuerza, sin magnitud medida en resistencia. | Etiquetar `[heuristica, transferencia de fuerza]`. No presentar como dato de resistencia. |
| R6 | **`phase_sequence_factor` magnitudes citando Filipas como fuente del %.** Filipas valida direccion, no numeros. | Emitir siempre: "direccion validada por Filipas 2022; magnitudes estimadas". No citar Filipas como fuente del porcentaje. |
| R7 | **Vectores OBJ del mockup (z2dev/umbral/durab/tecnica/vo2/fuerza/taper) son placeholders visuales sin fuente.** | NO migrar los arrays del HTML al motor. Si el motor necesita perfiles-objetivo, derivarlos de `methodology_zone_templates` + evidencia. (Nota: en v2 los objetivos son texto libre, ver §1; estos vectores fijos quedan obsoletos de todos modos.) |

> Ningun paper del corpus resulto fantasma: los 9 DOI existen y sus numeros coinciden. El problema
> no es invencion de fuentes, sino **cita fuera de alcance** (Stoggl en taper, Laursen en IM-Z3) y
> **numeros de ingenieria presentados junto a citas** (`target_pct`, magnitudes de shift, `k=0.10`)
> que deben ir etiquetados `[heuristica]`, nunca `[evidencia]`.

---

## 3. Checklist: no se codifica el motor hasta que...

**Datos / veracidad**

- [ ] R1: `intensity_pct = 0.85` eliminado del codigo del taper; en su lugar 0.95-1.0.
- [ ] R2: la cita del "mantener intensidad" en `TAPER_BY_METHODOLOGY` apunta a Bosquet 2007 /
      Mujika & Padilla 2003, no a Stoggl & Sperlich.
- [ ] R3: los `target_pct` de la migracion `zone_templates_distance` marcados como plantilla
      `[heuristica]`; "Laursen 2002" retirado como fuente del numero; direccion reatribuida a
      Munoz/Esteve-Lanao 2014 + Friel.
- [ ] R4: el rationale del bonus del limitador (`k`) emite `[heuristica]` desde el codigo, verificado.
- [ ] R5: el deload -40/60% etiquetado `[heuristica, transferencia de fuerza]`.
- [ ] R6: las magnitudes de `phase_sequence_factor` emiten "direccion Filipas 2022; magnitudes
      estimadas"; no citan Filipas como fuente del %.
- [ ] R7: los vectores OBJ del mockup NO alimentan el motor; ningun array del HTML hardcodeado como
      fuente de verdad.
- [ ] El emisor de rationale respeta la regla de oro: solo Bosquet/Nielsen/Impellizzeri/Buist/
      Silva Oliveira/Filipas(direccion)/Karsten/Joyner(direccion) pueden emitir `[evidencia]`; el
      resto `[heuristica]`.

**Objetivos texto libre (v2)**

- [ ] Tool `set_period_objective({discipline, week_range, free_text, plan_id}) => {proposal, preview}`
      definida y sin aplicar nada por si sola.
- [ ] Tabla `period_objectives` migrada; el texto se persiste siempre (proposed/accepted/discarded).
- [ ] Contrato del motor con el termino `period_objective_delta` y la regla **sustituye, no
      multiplica** el `phase_sequence_factor` para la disciplina con objetivo aceptado.
- [ ] Precedencia implementada: Modo A > objetivo aceptado (Modo B, por disciplina) > dial global >
      default; el objetivo no borra overrides previos.
- [ ] Invariantes garantizadas: suma de zona = 100%, tope HIT/semana, floor 2%/zona, delta a suma 0.
- [ ] UI: fila `k:'obj'` global eliminada; fila `Objetivo` por disciplina; panel de tres bloques
      (textarea + chips) con propuestas aceptables/descartables.
- [ ] Catalogo de 7 degradado a chips de sugerencia (texto plano), no menu cerrado; el backend nunca
      recibe id de chip.
