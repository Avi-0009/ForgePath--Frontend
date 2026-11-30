import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";


test("Code Intelligence exposes explicit semantic re-index confirmation", () => {
  const api = readFileSync(
    new URL("../src/Api/CodeIntelligence.ts", import.meta.url), "utf8",
  );
  const page = readFileSync(
    new URL("../src/pages/CodeIntelligencePage.tsx", import.meta.url), "utf8",
  );

  assert.match(api, /"reindex_required"/);
  assert.match(page, /incompatible embedding model/);
  assert.match(page, /Preview semantic re-indexing/);
  assert.match(page, /Confirm and start background indexing/);
});
