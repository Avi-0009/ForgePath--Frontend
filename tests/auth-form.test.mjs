import assert from "node:assert/strict";
import { test } from "node:test";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = new URL("../src/pages/authForm.ts", import.meta.url).href;
registerHooks({
  load(url, context, nextLoad) {
    if (url === source) return {
      format: "module", shortCircuit: true,
      source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      }).outputText,
    };
    return nextLoad(url, context);
  },
});

const { loginSchema, signupSchema, resetEmailSchema, resetPasswordSchema } = await import("../src/pages/authForm.ts");

test("login accepts the backend password limit and normalizes the identifier", () => {
  const result = loginSchema.parse({ identifier: "  STRYKER  ", password: "x".repeat(128) });
  assert.equal(result.identifier, "stryker");
  assert.equal(result.password.length, 128);
  assert.equal(loginSchema.safeParse({ identifier: " ", password: "secret" }).success, false);
  assert.equal(loginSchema.safeParse({ identifier: "stryker", password: "x".repeat(129) }).success, false);
});

test("signup matches backend username, email and password rules", () => {
  const data = { fullName: "  Example User  ", username: "  USER_1  ", email: "  User@Example.com  ", password: "12345678" };
  const parsed = signupSchema.parse(data);
  assert.deepEqual(parsed, { fullName: "Example User", username: "user_1", email: "user@example.com", password: "12345678" });
  assert.equal(signupSchema.safeParse({ ...data, password: "1234567" }).success, false);
  assert.equal(signupSchema.safeParse({ ...data, password: "x".repeat(128) }).success, true);
  assert.equal(signupSchema.safeParse({ ...data, username: "bad-name" }).success, false);
});

test("password recovery requires the backend six-digit code and 8-128 character password", () => {
  assert.equal(resetEmailSchema.parse(" User@Example.com "), "user@example.com");
  assert.equal(resetPasswordSchema.safeParse({ otp: "123456", newPassword: "12345678" }).success, true);
  assert.equal(resetPasswordSchema.safeParse({ otp: "1234", newPassword: "12345678" }).success, false);
  assert.equal(resetPasswordSchema.safeParse({ otp: "123456", newPassword: "1234567" }).success, false);
  assert.equal(resetPasswordSchema.safeParse({ otp: "123456", newPassword: "x".repeat(129) }).success, false);
});
