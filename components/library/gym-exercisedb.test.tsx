// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { GymExerciseDb } from "@/components/library/gym-exercisedb";

describe("GymExerciseDb", () => {
  it("un ejercicio enlazado pinta el GIF diferido, el enlace al GIF grande y la mencion una vez", () => {
    const { container } = render(<GymExerciseDb code="press_banca" name="Press de banca" />);
    const a = screen.getByRole("link", { name: /Ver Press de banca en grande/i });
    expect(a.getAttribute("href")).toBe("https://static.exercisedb.dev/media/EIeI8Vf.gif");
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("https://static.exercisedb.dev/media/EIeI8Vf.gif");
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(screen.getByText("Pectorales")).toBeTruthy();
    expect(screen.getAllByText("ExerciseDB · AscendAPI")).toHaveLength(1);
  });

  it("un ejercicio sin enlace no pinta nada", () => {
    const { container } = render(<GymExerciseDb code="press_mancuernas" name="Press con mancuernas" />);
    expect(container.innerHTML).toBe("");
  });
});
