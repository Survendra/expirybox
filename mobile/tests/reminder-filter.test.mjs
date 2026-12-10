import assert from "node:assert/strict";
import test from "node:test";

import {
  getMostRelevantReminderFilter,
} from "../src/storage/reminder-filter.ts";

const referenceDate = new Date(2026, 11, 10, 12);
const activeReminder = { expiryDate: "10/01/2027" };
const soonReminder = { expiryDate: "20/12/2026" };
const expiredReminder = { expiryDate: "09/12/2026" };

test("prefers active reminders when multiple filters contain reminders", () => {
  assert.equal(
    getMostRelevantReminderFilter(
      [soonReminder, expiredReminder, activeReminder],
      referenceDate
    ),
    "active"
  );
});

test("falls back to expiring soon before expired reminders", () => {
  assert.equal(
    getMostRelevantReminderFilter(
      [expiredReminder, soonReminder],
      referenceDate
    ),
    "soon"
  );
});

test("selects expired when it is the only non-empty filter", () => {
  assert.equal(
    getMostRelevantReminderFilter([expiredReminder], referenceDate),
    "expired"
  );
});

test("defaults to active when there are no reminders", () => {
  assert.equal(
    getMostRelevantReminderFilter([], referenceDate),
    "active"
  );
});
