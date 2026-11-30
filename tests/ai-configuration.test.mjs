import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";


test("personal AI settings expose all four BYOK providers", () => {
  const api = readFileSync(
    new URL("../src/Api/AIConfiguration.ts", import.meta.url),
    "utf8",
  );
  const page = readFileSync(
    new URL("../src/pages/SettingsPage.tsx", import.meta.url),
    "utf8",
  );

  for (const provider of ["nvidia", "openai", "anthropic", "huggingface"]) {
    assert.match(api, new RegExp(`"${provider}"`));
    assert.match(page, new RegExp(`value: "${provider}"`));
  }
});


test("platform mode uses ForgePath AI branding and never exposes a key", () => {
  const page = readFileSync(
    new URL("../src/pages/SettingsPage.tsx", import.meta.url),
    "utf8",
  );

  assert.match(page, /ForgePath AI/);
  assert.doesNotMatch(page, /ForgePath NVIDIA/);
  assert.match(page, /browser\s+never receives the provider API key/);
  assert.doesNotMatch(page, /NVIDIA_API_KEY/);
});
