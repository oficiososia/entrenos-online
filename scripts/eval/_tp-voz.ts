/** SOLO LECTURA. ¿La puerta de entrada cambia su texto antes de guardarlo? */
import { normalizeNotation } from "@/lib/workouts/parser";
const CASOS = [
  `Calentamiento: 400 libre suave + 4x50 tecnica r=15"`,
  `Principal: 3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1`,
  `Vuelta a la calma: 200 suave`,
  `2x(3x50 c/2' ) R';3' o 200Z1`,
  `4x50/10" + 6x200/100Z1 + 12x75/25 Z1 (95%RZ6)`,
  `8x50/10" PROG 1-4`,
  `12x50/10" TCA 1- 25 DESC - 25 respirando alante. 1- 25 ESP - 25 Z1`,
];
for (const c of CASOS) {
  const n = normalizeNotation(c).trim();
  console.log(n === c.trim() ? "IGUAL  " : "CAMBIA ", JSON.stringify(c));
  if (n !== c.trim()) console.log("         →", JSON.stringify(n));
}
