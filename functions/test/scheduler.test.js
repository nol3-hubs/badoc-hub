"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { _test } = require("../index");

test("Manila scheduler uses the expected operational date around midnight", () => {
  assert.deepEqual(_test.manilaParts(new Date("2026-12-17T15:00:00.000Z")), {
    date: "2026-12-17", hour: 23, minute: 0
  });
  assert.equal(_test.shiftDate("2026-12-18", -1), "2026-12-17");
});

test("scheduler only dispatches in the 11 PM through 1:15 AM Manila window", () => {
  assert.equal(_test.resetWindow(new Date("2026-12-17T14:59:00.000Z")), false);
  assert.equal(_test.resetWindow(new Date("2026-12-17T15:00:00.000Z")), true);
  assert.equal(_test.resetWindow(new Date("2026-12-17T17:15:00.000Z")), true);
  assert.equal(_test.resetWindow(new Date("2026-12-17T17:16:00.000Z")), false);
  assert.equal(_test.resetWindow(new Date("2026-12-17T18:00:00.000Z")), false);
});

test("Firebase Storage shim keys match the browser adapter encoding", () => {
  assert.equal(
    _test.storageKey("current/.badoc-daily-reset.json"),
    "current%2F%2Ebadoc-daily-reset%2Ejson"
  );
});
