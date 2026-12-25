// The edit and "new" addresses share one form page, so moving between them must start a fresh form.
import { test, expect } from "@playwright/test";
import { api, disposableAdmin, OLD_PASSWORD, signIn } from "./support";

test("going from an edit page straight to the new page gives an empty form", async ({
  page,
}) => {
  const user = await disposableAdmin("form-reset");
  const list = await api("GET", "/societies", user.token);
  const society = list.json.data[0];

  await signIn(page, user.email, OLD_PASSWORD);
  await page.goto(
    `/societies/${society.slug || society._id || society.id}/edit`,
  );
  const name = page.locator("form input").first();
  await expect(name).toHaveValue(society.name, { timeout: 20_000 });

  // A move inside the app, without reloading the page.
  await page.evaluate(() => {
    window.history.pushState({}, "", "/societies/new");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.getByText("Edit society")).toHaveCount(0);
  await expect(name).toHaveValue("");
});
