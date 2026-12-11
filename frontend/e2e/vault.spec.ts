import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { t } from "../src/i18n";

const output = new URL("../../docs/assets/screenshots/", import.meta.url);

async function screenshot(page: Page, name: string) {
  if (process.env.CAPTURE_SCREENSHOTS !== "1") return;
  await mkdir(output, { recursive: true });
  await page.screenshot({
    path: fileURLToPath(new URL(`${name}.png`, output)),
    fullPage: true,
    animations: "disabled",
  });
}

async function login(page: Page, user: "alice" | "viewer") {
  await page.getByLabel(t.username, { exact: true }).fill(user);
  await page.getByLabel(t.password, { exact: true }).fill(`${user}-he4rt`);
  await page.getByRole("button", { name: t.login, exact: true }).click();
  await expect(page.getByText(`${t.entity}:`, { exact: false })).toContainText(
    user,
  );
}

async function createLogin(
  page: Page,
  path: string,
  title: string,
  password: string,
) {
  await page.getByRole("button", { name: t.newSecret, exact: true }).click();
  await page.getByLabel(t.relativePath).fill(path);
  await page.getByLabel(t.title, { exact: true }).fill(title);
  await page.getByLabel(t.labels.username, { exact: true }).fill("playwright");
  await page.getByLabel(t.labels.password, { exact: true }).fill(password);
  await page.getByRole("button", { name: t.save }).click();
}

test("Alice cria, lê, edita, restaura e administra versões reais", async ({
  page,
}) => {
  const path = `e2e/login-${Date.now()}`;
  const title = "Login de teste";
  const v1 = "e2e-demo-original";
  const v2 = "e2e-demo-editado";
  await page.goto("/");
  await login(page, "alice");
  try {
    await createLogin(page, path, title, v1);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText("Versão 1 · Atual").first()).toBeVisible();
    await expect(page.getByText(v1, { exact: true })).not.toBeVisible();
    await page
      .getByRole("button", { name: `${t.reveal} ${t.labels.password}` })
      .click();
    await expect(page.getByText(v1, { exact: true })).toBeVisible();

    await page.getByRole("button", { name: t.edit, exact: true }).click();
    await page.getByLabel(t.labels.password, { exact: true }).fill(v2);
    await page.getByRole("button", { name: t.save }).click();
    await expect(page.getByText("Versão 2 · Atual").first()).toBeVisible();
    await page
      .getByRole("button", { name: `${t.reveal} ${t.labels.password}` })
      .click();
    await expect(page.getByText(v2, { exact: true })).toBeVisible();

    await page.getByRole("button", { name: t.history, exact: true }).click();
    const version1 = page.getByRole("region", {
      name: "Versão 1",
      exact: true,
    });
    await version1.getByRole("button", { name: t.view, exact: true }).click();
    await page.getByRole("button", { name: t.restore }).click();
    await expect(page.getByText("Versão 3 · Atual").first()).toBeVisible();
    await page
      .getByRole("button", { name: `${t.reveal} ${t.labels.password}` })
      .click();
    await expect(page.getByText(v1, { exact: true })).toBeVisible();

    await version1.getByRole("button", { name: t.delete, exact: true }).click();
    await expect(version1.getByText(t.deleted, { exact: true })).toBeVisible();
    await version1.getByRole("button", { name: t.view, exact: true }).click();
    await expect(page.getByText(t.deletedDetail)).toBeVisible();
    await version1
      .getByRole("button", { name: t.undelete, exact: true })
      .click();
    await expect(
      version1.getByText(t.available, { exact: true }),
    ).toBeVisible();

    await version1
      .getByRole("button", { name: t.destroy, exact: true })
      .click();
    const confirmation = page.getByRole("dialog", { name: t.destroyTitle });
    await confirmation
      .getByRole("button", { name: t.destroy, exact: true })
      .click();
    await expect(
      version1.getByText(t.destroyed, { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(t.destroyedDetail)).toBeVisible();
  } finally {
    await page.evaluate(async (path) => {
      const token = sessionStorage.getItem("he4rt-vault-token");
      if (token) {
        await fetch(`/v1/secret/metadata/users/alice/${path}`, {
          method: "DELETE",
          headers: { "X-Vault-Token": token },
        });
      }
    }, path);
  }

  await page.reload();
  await expect(page.getByText(`${t.entity}:`, { exact: false })).toContainText(
    "alice",
  );
  await page.getByRole("button", { name: t.renew, exact: true }).click();
  await expect(page.getByText(t.renewed)).toBeVisible();
  const revoke = page.waitForResponse((response) =>
    response.url().endsWith("/v1/auth/token/revoke-self"),
  );
  await page.getByRole("button", { name: t.logout }).click();
  expect((await revoke).ok()).toBe(true);
  await expect(
    page.getByRole("button", { name: t.login, exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => sessionStorage.getItem("he4rt-vault-token") === null,
    ),
  ).toBe(true);
});

test("viewer recebe o cartão 403 para uma escrita real", async ({ page }) => {
  await page.goto("/");
  await login(page, "viewer");
  await expect(
    page.getByRole("button", { name: "Wi-Fi da equipe" }),
  ).toBeVisible();
  await createLogin(page, "e2e/denied", "Operação negada", "e2e-demo-denied");
  const banner = page.getByRole("alert").filter({ hasText: t.denied });
  await expect(banner).toContainText(
    "create em /v1/secret/data/users/viewer/e2e/denied",
  );
  await expect(banner).toContainText("vault token capabilities");
  await expect(banner.getByRole("link")).toHaveAttribute(
    "href",
    /\/04-policies\.md#capabilities-e-caminhos$/,
  );
  await screenshot(page, "403-policy");
  await page.getByRole("button", { name: t.logout }).click();
});

test("Alice explora a árvore, a explicação HTTP, o Transit e o gerador", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: t.loginTitle })).toBeVisible();
  await screenshot(page, "login");
  await login(page, "alice");
  await expect(
    page.getByRole("button", { name: "GitHub", exact: true }),
  ).toBeVisible();
  await screenshot(page, "secret-list");

  await page.getByRole("textbox", { name: t.search }).fill("Chave de API");
  await expect(page.getByRole("button", { name: "Stripe" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "GitHub", exact: true }),
  ).not.toBeVisible();
  await page.getByRole("textbox", { name: t.search }).clear();
  await page.getByRole("button", { name: "GitHub", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "GitHub", exact: true }),
  ).toBeVisible();
  const panelToggle = page.getByRole("button", { name: new RegExp(t.how) });
  await panelToggle.click();
  const panel = page.getByRole("complementary", { name: t.how });
  await panel
    .getByText("/v1/secret/data/users/alice/personal/github", { exact: true })
    .click();
  await expect(panel).toContainText("X-Vault-Token: $VAULT_TOKEN");
  const details = panel.locator("details[open]");
  const link = details.getByRole("link", { name: t.showDocs });
  await expect(link).toBeVisible();
  expect(decodeURIComponent((await link.getAttribute("href")) ?? "")).toMatch(
    /\/05-kv-v2-segredos-e-versoes\.md#data-metadata-e-histórico$/,
  );
  expect(
    await panel.evaluate((element) => {
      const token = sessionStorage.getItem("he4rt-vault-token");
      return Boolean(token && element.textContent.includes(token));
    }),
  ).toBe(false);
  await screenshot(page, "secret-detail-panel");
  await panel.getByRole("button", { name: t.close }).click();

  await page.getByRole("button", { name: t.history }).click();
  await expect(
    page.getByRole("region", { name: "Versão 1", exact: true }),
  ).toBeVisible();
  await screenshot(page, "version-history");

  const plaintext = "Olá, He4rt! Café ☕";
  await page.getByRole("button", { name: t.transit, exact: true }).click();
  await page.getByLabel(t.plain).fill(plaintext);
  await page.getByRole("button", { name: t.encrypt, exact: true }).click();
  await expect(page.getByLabel(t.cipher)).toHaveValue(/^vault:v[1-9][0-9]*:/);
  await page.getByRole("button", { name: t.decrypt, exact: true }).click();
  await page.getByRole("button", { name: `${t.reveal} ${t.decoded}` }).click();
  await expect(page.locator(".secret-value")).toHaveText(plaintext);
  await screenshot(page, "transit");

  await page.getByRole("button", { name: t.generator, exact: true }).click();
  const generator = page.getByRole("dialog", { name: t.generator });
  await generator.getByRole("button", { name: t.vaultGenerate }).click();
  await generator
    .getByRole("button", { name: `${t.reveal} ${t.generated}` })
    .click();
  await expect(generator.locator(".secret-value")).toHaveText(/^[^•]{24}$/);
  await generator
    .getByRole("button", { name: `${t.hide} ${t.generated}` })
    .click();
  await screenshot(page, "password-generator");
  await generator.getByRole("button", { name: t.close }).click();
  await page.getByRole("button", { name: t.logout }).click();
});
