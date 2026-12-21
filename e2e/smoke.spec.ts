import { expect, test } from "@playwright/test"

test("landing question opens the chat view", async ({ page }) => {
  // Mock the chat API so the test never needs a real Gemini key
  await page.route("**/api/chat", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ response: "Mocked reply from the assistant." }),
    }),
  )

  await page.goto("/")
  await page.getByPlaceholder("Ask me anything…").fill("What are your skills?")
  await page.getByRole("button", { name: "Submit question" }).click()

  await expect(page).toHaveURL(/\/chat\?query=/)
  await expect(page.getByPlaceholder("Ask me anything")).toBeVisible()
  await expect(page.getByText("What are your skills?").first()).toBeVisible()
})
