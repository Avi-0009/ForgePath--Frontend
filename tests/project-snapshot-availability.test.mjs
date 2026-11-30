
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import ts from "typescript";

const activationUrl = new URL(
  "../src/Api/ProjectActivation.ts",
  import.meta.url,
).href;

const authUrl = new URL(
  "./snapshot-test-auth-stub.mjs",
  import.meta.url,
).href;

const refreshUrl = new URL(
  "./snapshot-test-refresh-stub.mjs",
  import.meta.url,
).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL === activationUrl) {
      if (specifier === "./Auth") {
        return { url: authUrl, shortCircuit: true };
      }

      if (specifier === "./AuthenticatedRequest") {
        return { url: refreshUrl, shortCircuit: true };
      }
    }

    if (specifier === authUrl) {
      return { url: authUrl, shortCircuit: true };
    }

    return nextResolve(specifier, context);
  },

  load(url, context, nextLoad) {
    if (url === activationUrl) {
      return {
        format: "module",
        shortCircuit: true,
        source: ts.transpileModule(
          readFileSync(new URL(url), "utf8"),
          {
            compilerOptions: {
              module: ts.ModuleKind.ESNext,
              target: ts.ScriptTarget.ES2022,
            },
          },
        ).outputText,
      };
    }

    if (url === authUrl) {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          import ky from "ky";

          let handler;

          export const setFetchHandler = (next) => {
            handler = next;
          };

          export const apiClient = ky.create({
            prefix: "https://forgepath.test/api/v1",
            retry: 0,
            fetch: (...args) => handler(...args),
          });
        `,
      };
    }

    if (url === refreshUrl) {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          export const requestWithTokenRefresh =
            (token, action) => action(token);
        `,
      };
    }

    return nextLoad(url, context);
  },
});

const {
  checkSnapshotAvailability,
  projectErrorDetail,
  deleteProject,
} = await import(activationUrl);

const { setFetchHandler } = await import(authUrl);

const projectId = "66540806-403a-4555-b9b4-d318dee327e4";

const jsonResponse = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });

const scenarios = [
  [
    "available metadata",
    200,
    { snapshot_id: "snapshot" },
    "ready",
  ],
  [
    "missing snapshot (Ky parsed HTTP error)",
    404,
    { detail: "Project snapshot not found" },
    "missing",
  ],
  [
    "missing or unauthorized project",
    404,
    { detail: "Project not found" },
    "unavailable",
  ],
  [
    "expired session",
    401,
    { detail: "Invalid or expired access token" },
    "unavailable",
  ],
  [
    "storage unavailable",
    503,
    { detail: "Project snapshot is unavailable" },
    "unavailable",
  ],
];

for (const [name, status, body, expected] of scenarios) {
  test(`snapshot availability: ${name}`, async () => {
    setFetchHandler(async (request) => {
      assert.equal(request.method, "GET");

      assert.equal(
        new URL(request.url).pathname,
        `/api/v1/projects/${projectId}/snapshot`,
      );

      return jsonResponse(status, body);
    });

    assert.equal(
      await checkSnapshotAvailability(
        "test-token",
        projectId,
      ),
      expected,
    );
  });
}

test("snapshot availability: non-JSON 404 is not recoverable", async () => {
  setFetchHandler(async () =>
    new Response("Not found", { status: 404 }),
  );

  assert.equal(
    await checkSnapshotAvailability(
      "test-token",
      projectId,
    ),
    "unavailable",
  );
});

test("snapshot availability: network failure is not recoverable", async () => {
  setFetchHandler(async () => {
    throw new TypeError("Failed to fetch");
  });

  assert.equal(
    await checkSnapshotAvailability(
      "test-token",
      projectId,
    ),
    "unavailable",
  );
});

test("deletion conflict preserves the server error detail", async () => {
  const detail =
    "Wait for the active initial review to finish before archiving or deleting this project.";

  setFetchHandler(async () =>
    jsonResponse(409, { detail }),
  );

  try {
    await deleteProject("test-token", projectId);

    assert.fail("Expected a deletion conflict");
  } catch (error) {
    assert.equal(error.response?.status, 409);

    assert.equal(
      await projectErrorDetail(error, "fallback"),
      detail,
    );
  }
});
