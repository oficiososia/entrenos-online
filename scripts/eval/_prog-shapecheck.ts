import { readShape, locateRung } from "@/lib/workouts/ladder-grammar";
const suyo = "10x2’Z4 r=2’Z1";
const pegado1 = "8x2' Z4 /1'";
const pegado2 = "8x2’Z4 r=1’Z1";
for (const t of [suyo, pegado1, pegado2]) {
  const s = readShape(t);
  console.log(`«${t}»\n   skeleton=${s.skeleton}\n   shapeKey=${s.shapeKey}`);
}
const escalera = [1,2,3].map((l) => ({ level: l, description: suyo }));
for (const t of [pegado1, pegado2]) {
  const p = locateRung(t, escalera, { discipline: "carrera", cellZone: "Z4" });
  console.log(`«${t}» → misma forma que la escalera: ${p.sameShapeAsLadder}`);
}
