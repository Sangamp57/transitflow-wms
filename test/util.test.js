"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  formatDate, formatDateTime, isoDate, relativeTime, round, numberOr,
  required, integer, apiError
} = require("../server/util");

test("formatDate formats ISO dates and handles empty values", () => {
  assert.equal(formatDate("2026-12-11"), "11 Dec 2026");
  assert.equal(formatDate("2026-01-05"), "05 Jan 2026");
  assert.equal(formatDate(null), "—");
});

test("formatDateTime includes the time and can omit the year", () => {
  assert.equal(formatDateTime("2026-12-11 14:05:00"), "11 Dec 2026, 14:05");
  assert.equal(formatDateTime("2026-12-11 14:05:00", false), "11 Dec, 14:05");
});

test("isoDate normalises date input", () => {
  assert.equal(isoDate("2026-12-11"), "2026-12-11");
  assert.equal(isoDate("not-a-date"), null);
});

test("relativeTime describes a current timestamp", () => {
  assert.equal(relativeTime(new Date()), "Just now");
});

test("round and numberOr behave predictably", () => {
  assert.equal(round(12.345, 2), 12.35);
  assert.equal(round(12.6), 13);
  assert.equal(numberOr("not-a-number", 7), 7);
  assert.equal(numberOr("4.5", 7), 4.5);
});

test("required trims values and rejects blanks", () => {
  assert.equal(required("  hello  ", "Name"), "hello");
  assert.throws(() => required("", "Name"), (error) => {
    assert.equal(error.status, 400);
    assert.equal(error.code, "VALIDATION_ERROR");
    return true;
  });
});

test("integer parses values and enforces a minimum", () => {
  assert.equal(integer("12", "Quantity", 1), 12);
  assert.throws(() => integer("0", "Quantity", 1), (error) => {
    assert.equal(error.status, 400);
    return true;
  });
});

test("apiError carries a status, code, and details", () => {
  const error = apiError(409, "INVALID_STATE", "Already closed.", [{ field: "status" }]);
  assert.equal(error.status, 409);
  assert.equal(error.code, "INVALID_STATE");
  assert.deepEqual(error.details, [{ field: "status" }]);
});
