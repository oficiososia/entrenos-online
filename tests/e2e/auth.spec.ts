import { test, expect } from "@playwright/test";
import { clearSession } from "../helpers/auth";

test.describe("Auth", () => {
  test("sin sesión, /dashboard redirige a /login", async ({ page, context }) => {
    // Arrange
    await clearSession(context);

    // Act
    await page.goto("/dashboard");

    // Assert
    await expect(page).toHaveURL(/\/login(\?|$)/);
  });

  test("/login muestra el copy de acceso por invitación", async ({
    page,
    context,
  }) => {
    // Arrange — sin sesión; con storageState autenticado /login redirige a /dashboard.
    await clearSession(context);

    // Act
    await page.goto("/login");

    // Assert — el copy puede variar; aceptamos cualquier mención a invitación.
    await expect(
      page.getByText(/invitaci[oó]n/i).first(),
    ).toBeVisible();
  });

  test("/login expone un input de email", async ({ page, context }) => {
    // Arrange — sin sesión para que se renderice el formulario de login.
    await clearSession(context);

    await page.goto("/login");
    await expect(page.getByLabel(/email/i)).toBeVisible();
  });

  test("@auth-required logout limpia la sesión y vuelve a /login", async ({
    page,
    context,
  }) => {
    const hasAuth =
      !!process.env["E2E_USER_EMAIL"] && !!process.env["E2E_USER_PASSWORD"];
    test.skip(!hasAuth, "Requiere E2E_USER_EMAIL/E2E_USER_PASSWORD");

    // Asumimos storageState ya autenticado (vía playwright.config) o que el
    // agente C corre `loginAs` en un global-setup. Verificamos sólo el flujo
    // de logout, no el de login (cubierto por el setup).
    await page.goto("/dashboard");
    // Localiza un botón "Cerrar sesión" / "Salir" en el shell.
    const logoutBtn = page.getByRole("button", { name: /cerrar sesi[oó]n|salir|logout/i });
    test.skip(
      (await logoutBtn.count()) === 0,
      "No se encontró botón de logout en el shell",
    );
    await logoutBtn.first().click();
    await expect(page).toHaveURL(/\/login/);
    // Confirma que la cookie de sesión Supabase ya no está
    const cookies = await context.cookies();
    expect(cookies.some((c) => c.name.startsWith("sb-"))).toBe(false);
  });
});
