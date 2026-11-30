import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { HTTPError } from "ky";
import ts from "typescript";

const sourceRoot = new URL("../src/", import.meta.url).href;
registerHooks({
  load(url, context, nextLoad) {
    if (url.startsWith(sourceRoot) && url.endsWith(".ts")) {
      return {
        format: "module",
        shortCircuit: true,
        source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
          compilerOptions: {
            module: ts.ModuleKind.ESNext,
            target: ts.ScriptTarget.ES2022,
          },
        }).outputText,
      };
    }
    return nextLoad(url, context);
  },
});

const { apiErrorDetail, getApiError } = await import("../src/utils/apiError.ts");

const httpError = (data) => {
  const response = new Response(null, { status: 409 });
  const request = new Request("https://forgepath.test/api/v1/projects/example");
  const error = new HTTPError(response, request, {});
  error.data = data;
  return error;
};

test("Ky v2 parsed error details remain visible after the response body is consumed", async () => {
  const error = httpError({
    detail: "Project snapshot changed. Start a new conversation for this snapshot",
  });

  assert.equal(
    await getApiError(error, "fallback"),
    "Project snapshot changed. Start a new conversation for this snapshot",
  );
});

test("API error extraction accepts safe message payloads and rejects other shapes", () => {
  assert.equal(apiErrorDetail({ message: "Storage is unavailable" }), "Storage is unavailable");
  assert.equal(apiErrorDetail({ detail: { private: "value" } }), null);
  assert.equal(apiErrorDetail("raw provider body"), null);
});

test("HTTP errors without a safe parsed detail use the caller fallback", async () => {
  assert.equal(await getApiError(httpError(undefined), "Request failed"), "Request failed");
});
