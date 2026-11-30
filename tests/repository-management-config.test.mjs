import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
test("Docker nginx resolves the backend service dynamically without rewriting API paths", () => {
  const config = read("nginx.conf");
  assert.match(config, /zone forgepath_api 64k;/);
  assert.match(config, /resolver 127\.0\.0\.11 valid=5s ipv6=off;/);
  assert.match(config, /server backend:8000 resolve;/);
  assert.match(config, /proxy_pass http:\/\/forgepath_api;/);
});
