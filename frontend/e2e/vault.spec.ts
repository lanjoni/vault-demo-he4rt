import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from "@playwright/test";
import { t } from "../src/i18n";

const output = new URL("../../docs/assets/screenshots/", import.meta.url);
const vault = process.env.VAULT_ADDR || "http://127.0.0.1:8200";

function deferred() {
  let resolve = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function peer(request: APIRequestContext) {
  const login = await request.post(`${vault}/v1/auth/userpass/login/alice`, {
    data: { password: "alice-he4rt" },
  });
  expect(login.status()).toBe(200);
  const { auth } = (await login.json()) as { auth: { client_token: string } };
  return { "X-Vault-Token": auth.client_token };
}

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
  request,
}) => {
  const path = `e2e/login-${Date.now()}`;
  const dataURL = `${vault}/v1/secret/data/users/alice/${path}`;
  const metadataURL = `${vault}/v1/secret/metadata/users/alice/${path}`;
  const title = "Login de teste";
  const v1 = "e2e-demo-original";
  const v2 = "e2e-demo-editado";
  await page.goto("/");
  await login(page, "alice");
  const headers = await peer(request);
  try {
    await createLogin(page, path, title, v1);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText("Versão 1 · Atual").first()).toBeVisible();
    await expect(page.getByText(v1, { exact: true })).not.toBeVisible();
    await page
      .getByRole("button", { name: `${t.reveal} ${t.labels.password}` })
      .click();
    await expect(page.getByText(v1, { exact: true })).toBeVisible();

    const tagged = await request.patch(metadataURL, {
      headers: { ...headers, "Content-Type": "application/merge-patch+json" },
      data: { custom_metadata: { external: "workshop" } },
    });
    expect(tagged.status()).toBe(204);
    const patches: string[] = [];
    page.on("request", (incoming) => {
      if (incoming.method() === "PATCH") patches.push(incoming.url());
    });
    await page.getByRole("button", { name: t.edit, exact: true }).click();
    await page.getByLabel(t.labels.password, { exact: true }).fill(v2);
    await page.getByLabel(t.title, { exact: true }).fill("á".repeat(257));
    await page.getByRole("button", { name: t.save }).click();
    await expect(page.getByRole("alert")).toContainText(t.titleTooLong);
    const unchanged = await request.get(metadataURL, { headers });
    expect((await unchanged.json()).data.current_version).toBe(1);
    await page.getByLabel(t.title, { exact: true }).fill(title);
    await page.getByRole("button", { name: t.save }).click();
    await expect(page.getByText("Versão 2 · Atual").first()).toBeVisible();
    expect(patches).toHaveLength(0);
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

    await page.getByRole("button", { name: t.backToCurrent }).click();
    await page.getByRole("button", { name: t.edit, exact: true }).click();
    const patchRoute = `**/v1/secret/metadata/users/alice/${path}`;
    let failPatch = true;
    await page.route(patchRoute, async (route) => {
      if (failPatch && route.request().method() === "PATCH") {
        failPatch = false;
        await route.fulfill({ status: 503, json: { errors: ["unavailable"] } });
      } else await route.continue();
    });
    const newTitle = "Login renomeado";
    await page.getByLabel(t.title, { exact: true }).fill(newTitle);
    await page.getByRole("button", { name: t.save }).click();
    await expect(page.getByText(t.partialSave)).toBeVisible();
    await expect(page.getByText("Versão 4 · Atual").first()).toBeVisible();
    await page.getByRole("button", { name: t.retryMetadata }).click();
    await expect(page.getByRole("heading", { name: newTitle })).toBeVisible();
    expect(patches).toHaveLength(2);
    const renamed = await request.get(metadataURL, { headers });
    expect((await renamed.json()).data).toMatchObject({
      current_version: 4,
      custom_metadata: { type: "login", title: newTitle, external: "workshop" },
    });

    const latest = await request.post(dataURL, {
      headers,
      data: { options: { cas: 4 }, data: { username: "another-client" } },
    });
    expect(latest.status()).toBe(200);
    await page
      .getByRole("button", { name: t.deleteShown(4), exact: true })
      .click();
    await page
      .getByRole("dialog", { name: t.deleteConfirm(4) })
      .getByRole("button", { name: t.deleteShown(4), exact: true })
      .click();
    await expect(page.getByText("Versão 5 · Atual").first()).toBeVisible();
    const deleted = await request.get(`${dataURL}?version=4`, { headers });
    expect(deleted.status()).toBe(404);
    const live = await request.get(dataURL, { headers });
    expect(live.status()).toBe(200);
    expect((await live.json()).data.metadata.version).toBe(5);
  } finally {
    await request.delete(metadataURL, { headers });
    await request.post(`${vault}/v1/auth/token/revoke-self`, { headers });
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

test("Alice abre um caminho exato e vê a negativa de leitura do Vault", async ({
  page,
}) => {
  await page.goto("/");
  await login(page, "alice");
  await page.getByRole("button", { name: t.openByPath }).click();
  const path = page.getByLabel(t.exactPath);
  for (const invalid of [
    "users/alice/../bob",
    "users/bob?list=true",
    "users/bob#test",
  ]) {
    await path.fill(invalid);
    await page.getByRole("button", { name: t.open, exact: true }).click();
    await expect(page.getByRole("alert")).toContainText(t.invalidPath);
  }
  await path.fill("users/bob/personal/gitlab");
  await page.getByRole("button", { name: t.open, exact: true }).click();
  const banner = page.getByRole("alert").filter({ hasText: t.denied });
  await expect(banner).toContainText(
    "read em /v1/secret/data/users/bob/personal/gitlab",
  );
  await screenshot(page, "403-open-by-path");
  await page.getByRole("button", { name: t.logout }).click();
});

test("o painel não mantém chamadas de Alice ao trocar para viewer", async ({
  page,
}) => {
  await page.goto("/");
  await login(page, "alice");
  const github = page.getByRole("button", { name: "GitHub", exact: true });
  await github.click();
  await expect(
    page.getByRole("heading", { name: "GitHub", exact: true }),
  ).toBeVisible();
  const toggle = page.getByRole("button", { name: new RegExp(t.how) });
  const panel = page.getByRole("complementary", { name: t.how });
  await toggle.click();
  await expect(panel).toContainText(
    "/v1/secret/data/users/alice/personal/github",
  );

  const pendingPath = "/v1/secret/data/users/alice/work/stripe";
  const realResponse = deferred();
  const release = deferred();
  await page.route(`**${pendingPath}`, async (route) => {
    const response = await route.fetch();
    realResponse.resolve();
    await release.promise;
    await route.fulfill({ response });
  });
  try {
    await page.getByRole("button", { name: "Stripe", exact: true }).click();
    await realResponse.promise;
    await page.getByRole("button", { name: t.logout }).click();
    await expect(panel).not.toBeVisible();
    await login(page, "viewer");
    const completed = page.waitForResponse((response) =>
      response.url().endsWith(pendingPath),
    );
    release.resolve();
    expect((await completed).status()).toBe(200);
    await page.getByRole("button", { name: "Wi-Fi da equipe" }).click();
    await expect(
      page.getByRole("heading", { name: "Wi-Fi da equipe" }),
    ).toBeVisible();
    await toggle.click();
    await expect(panel).toContainText("/v1/secret/data/shared/team/wifi");
    await expect(panel).not.toContainText("users/alice");
  } finally {
    release.resolve();
  }
});

test("um token revogado pede novo login e fecha o painel", async ({ page }) => {
  await page.goto("/");
  await login(page, "viewer");
  const toggle = page.getByRole("button", { name: new RegExp(t.how) });
  await toggle.click();
  const revoked = await page.evaluate(async () => {
    const token = sessionStorage.getItem("he4rt-vault-token") ?? "";
    const response = await fetch("/v1/auth/token/revoke-self", {
      method: "POST",
      headers: { "X-Vault-Token": token, "Content-Type": "application/json" },
      body: "{}",
    });
    return response.status;
  });
  expect(revoked).toBe(204);
  await page.getByRole("button", { name: "Wi-Fi da equipe" }).click();
  await expect(page.getByRole("alert")).toContainText(t.sessionInvalid);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(
    await page.evaluate(
      () => sessionStorage.getItem("he4rt-vault-token") === null,
    ),
  ).toBe(true);
});

test("o painel em tela estreita é modal e devolve o foco com Escape", async ({
  page,
}) => {
  await page.setViewportSize({ width: 420, height: 800 });
  await page.goto("/");
  const username = page.getByLabel(t.username, { exact: true });
  const toggle = page.getByRole("button", { name: new RegExp(t.how) });
  await toggle.click();
  const dialog = page.getByRole("dialog", { name: t.how });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: t.close })).toBeFocused();
  await username.evaluate((element) => (element as HTMLInputElement).focus());
  await expect(dialog.getByRole("button", { name: t.close })).toBeFocused();
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("Tab");
    expect(
      await dialog.evaluate(
        (element) =>
          document.activeElement === document.body ||
          element.contains(document.activeElement),
      ),
    ).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(toggle).toBeFocused();
  await username.fill("alice");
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
