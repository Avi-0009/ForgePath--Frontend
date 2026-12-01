import test from "node:test";
import assert from "node:assert/strict";
import { createRequestEpoch } from "../src/utils/requestEpoch.mjs";

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

const guarded = async (current, pending, updates) => {
  try {
    const value = await pending;
    if (current()) updates.push(value);
  } catch (error) {
    // Simulate asynchronous error decoding as in the actual page.
    const message = await Promise.resolve(error.message);
    if (current()) updates.push(message);
  } finally {
    if (current()) updates.push("finished");
  }
};

test("old success and finally cannot overwrite a new project", async () => {
  const scope = createRequestEpoch();
  const old = deferred(), updates = [];
  const first = guarded(scope.capture(), old.promise, updates);
  scope.invalidate();
  await guarded(scope.capture(), Promise.resolve("B"), updates);
  old.resolve("A");
  await first;
  assert.deepEqual(updates, ["B", "finished"]);
});

test("A -> B -> A does not revive the original A request", async () => {
  const scope = createRequestEpoch();
  const old = deferred(), updates = [];
  const first = guarded(scope.capture(), old.promise, updates);
  scope.invalidate(); scope.invalidate();
  await guarded(scope.capture(), Promise.resolve("new A"), updates);
  old.reject(new Error("old A"));
  await first;
  assert.deepEqual(updates, ["new A", "finished"]);
});

test("old polling result is discarded after a second await", async () => {
  const scope = createRequestEpoch();
  const current = scope.capture();
  const status = deferred(), updates = [];
  const poll = (async () => {
    await Promise.resolve("completed");
    const next = await status.promise;
    if (current()) updates.push(next);
  })();
  scope.invalidate(); status.resolve("obsolete status");
  await poll;
  assert.deepEqual(updates, []);
});
