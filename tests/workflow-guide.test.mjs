import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { ACCOUNT_ROUTES } from "../src/routing/accountRoutes.ts";
import { guidePages, guideTopics, selectGuideTopic } from "../src/pages/workflowGuideContent.ts";

const readSource = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

test("the sidebar guide and every application cross-link use a protected route", () => {
  const app = readSource("App.tsx");
  const [publicRoutes, protectedRoutes] = app.split("<Route element={<RequireAuth />}>");
  assert.doesNotMatch(publicRoutes, /path="\/guide"/);
  assert.match(protectedRoutes, /path="\/guide" element=\{<WorkflowGuidePage \/>\}/);
  assert.match(readSource("components/layout/Sidebar.tsx"), /label: "Workflow guide",\s*path: "\/guide"/);

  const paths = new Set([...protectedRoutes.matchAll(/path="([^"]+)"/g)].map((match) => match[1]));
  for (const [key, path] of Object.entries(ACCOUNT_ROUTES)) {
    if (protectedRoutes.includes(`path={ACCOUNT_ROUTES.${key}}`)) paths.add(path);
  }
  for (const page of Object.values(guidePages)) assert.ok(paths.has(page.path), page.path);
});

test("every objective has actionable steps, prerequisites, outcomes, and valid alternative destinations", () => {
  const ids = new Set(guideTopics.map((topic) => topic.id));
  const visitedPages = new Set();
  assert.equal(ids.size, guideTopics.length);
  for (const topic of guideTopics) {
    assert.match(topic.id, /^[a-z]+(?:-[a-z]+)*$/);
    assert.ok(topic.prerequisites.length && topic.steps.length >= 2 && topic.outcome.trim());
    assert.ok(topic.next.length >= 2);
    assert.equal(new Set(topic.next.map((step) => step.topic)).size, topic.next.length);
    for (const next of topic.next) assert.ok(ids.has(next.topic) && next.topic !== topic.id, next.label);
    for (const node of topic.diagram?.nodes ?? []) {
      if (node.topic) assert.ok(ids.has(node.topic), node.label);
    }
    for (const step of [...topic.steps, ...(topic.notes ?? [])]) {
      assert.ok(step.title.trim() && step.detail.trim());
      if (step.page) {
        assert.ok(guidePages[step.page], step.page);
        visitedPages.add(step.page);
      }
    }
  }
  assert.deepEqual([...visitedPages].sort(), Object.keys(guidePages).sort());
});

test("deep links restore their topic and missing or invalid topics start the walkthrough", () => {
  for (const topic of guideTopics) assert.equal(selectGuideTopic(topic.id), topic);
  assert.equal(selectGuideTopic(null).id, "get-started");
  assert.equal(selectGuideTopic("unknown").id, "get-started");
});
