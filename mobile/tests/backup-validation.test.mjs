import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_BACKUP_JSON_LENGTH,
  createBackupData,
  isValidReminder,
  parseStoredReminders,
  parseBackupJson,
  parseStoredAlertDate,
  isAfterCalendarDay,
  selectNewReminders,
  restoreNewReminders,
} from "../src/storage/backup-domain.ts";

const validReminder = {
  id: "reminder-1",
  name: "Car insurance",
  category: "Insurance",
  expiryDate: "15/01/2027",
  reminderDate: "14/01/2027 09:30",
  notificationId: "device-specific-id",
};

const futureReminder = {
  ...validReminder,
  expiryDate: "31/01/2030",
  reminderDate: "14/01/2030 09:30",
};

function createBackup(reminders = [validReminder]) {
  return {
    app: "ExpiryBox",
    version: 1,
    exportedAt: "2026-12-07T10:00:00.000Z",
    reminders,
  };
}

test("parses a valid backup and validates calendar dates", () => {
  const parsed = parseBackupJson(
    JSON.stringify(createBackup([
      { ...validReminder, expiryDate: "29/02/2028" },
    ]))
  );

  assert.equal(parsed.reminders.length, 1);
});

test("compares alerts to expiry dates by calendar day", () => {
  const expiryDay = new Date(2026, 11, 10);

  assert.equal(
    isAfterCalendarDay(new Date(2026, 11, 10, 23, 59), expiryDay),
    false
  );
  assert.equal(
    isAfterCalendarDay(new Date(2026, 11, 11), expiryDay),
    true
  );
});

test("export data excludes device-specific notification IDs", () => {
  const backup = createBackupData(
    [validReminder],
    "2026-12-07T10:00:00.000Z"
  );

  assert.equal(backup.reminders[0].notificationId, undefined);
  assert.equal(
    parseBackupJson(JSON.stringify(backup)).reminders[0].id,
    validReminder.id
  );
});

test("rejects malformed dates and empty fields", () => {
  const invalidReminders = [
    { ...validReminder, expiryDate: "31/02/2027" },
    { ...validReminder, reminderDate: "15/01/2027 24:00" },
    { ...validReminder, reminderDate: "31/02/2027 09:30" },
    { ...validReminder, name: "   " },
  ];

  for (const reminder of invalidReminders) {
    assert.throws(
      () => parseBackupJson(JSON.stringify(createBackup([reminder]))),
      /valid ExpiryBox backup/
    );
  }
});

test("validates optional reminder alerts", () => {
  const alert = {
    id: "alert-1",
    reminderId: validReminder.id,
    type: "preset",
    offsetDays: 7,
    scheduledDate: "2027-01-08T09:00:00.000Z",
    enabled: true,
  };
  const reminderWithAlert = { ...validReminder, alerts: [alert] };
  assert.equal(isValidReminder(reminderWithAlert), true);
  assert.deepEqual(reminderWithAlert.alerts, [alert]);

  const invalidAlerts = [
    [alert, alert],
    [{ ...alert, offsetDays: 0 }],
    [{ ...alert, reminderId: "another-reminder" }],
  ];

  for (const alerts of invalidAlerts) {
    assert.equal(isValidReminder({ ...validReminder, alerts }), false);
  }
});

test("parses stored alert dates from both current and legacy formats", () => {
  const legacyDate = parseStoredAlertDate("05/01/2030 09:30");

  assert.ok(legacyDate);
  assert.equal(legacyDate.getFullYear(), 2030);
  assert.equal(legacyDate.getMonth(), 0);
  assert.equal(legacyDate.getDate(), 5);
  assert.equal(legacyDate.getHours(), 9);
  assert.equal(legacyDate.getMinutes(), 30);
  assert.equal(
    parseStoredAlertDate("31/02/2030 09:30"),
    undefined
  );
});

test("preserves valid legacy reminders scheduled after their expiry date", () => {
  const parsed = parseBackupJson(
    JSON.stringify(
      createBackup([
        {
          ...validReminder,
          expiryDate: "13/01/2027",
          reminderDate: "14/01/2027 09:30",
        },
      ])
    )
  );

  assert.equal(parsed.reminders[0].reminderDate, "14/01/2027 09:30");
});

test("migrates a legacy object wrapper containing a reminders array", () => {
  const result = parseStoredReminders({
    app: "ExpiryBox",
    version: 1,
    reminders: [validReminder],
  });

  assert.equal(result.migrated, true);
  assert.deepEqual(result.reminders, [validReminder]);
});

test("migrates valid date-only reminder dates to 9:00 AM", () => {
  const result = parseStoredReminders([
    { ...validReminder, reminderDate: "20/12/2027" },
  ]);

  assert.equal(result.migrated, true);
  assert.equal(result.reminders[0].reminderDate, "20/12/2027 09:00");
});

test("rejects invalid date-only reminder dates instead of migrating them", () => {
  assert.throws(
    () =>
      parseStoredReminders([
        { ...validReminder, reminderDate: "31/02/2027" },
      ]),
    /position 1 has an invalid format/
  );
});

test("rejects duplicate IDs, unsupported versions, and invalid JSON", () => {
  assert.throws(
    () =>
      parseBackupJson(
        JSON.stringify(createBackup([validReminder, validReminder]))
      ),
    /duplicate reminder IDs/
  );
  assert.throws(
    () =>
      parseBackupJson(
        JSON.stringify({ ...createBackup(), version: 3 })
      ),
    /valid ExpiryBox backup/
  );
  assert.throws(() => parseBackupJson("{"), /invalid JSON/);
});

test("rejects backups exceeding the file and field size limits", () => {
  assert.throws(
    () => parseBackupJson(" ".repeat(MAX_BACKUP_JSON_LENGTH + 1)),
    /too large/
  );
  assert.throws(
    () =>
      parseBackupJson(
        JSON.stringify(createBackup([
          { ...validReminder, name: "x".repeat(1_025) },
        ]))
      ),
    /valid ExpiryBox backup/
  );
});

test("rejects backups with too many reminders or alerts", () => {
  assert.throws(
    () =>
      parseBackupJson(
        JSON.stringify(createBackup(Array.from(
          { length: 10_001 },
          (_, index) => ({ ...validReminder, id: `reminder-${index}` })
        )))
      ),
    /valid ExpiryBox backup/
  );

  const alerts = Array.from({ length: 101 }, (_, index) => ({
    id: `alert-${index}`,
    reminderId: validReminder.id,
    type: "custom",
    scheduledDate: "2027-01-08T09:00:00.000Z",
    enabled: true,
  }));
  assert.throws(
    () =>
      parseBackupJson(
        JSON.stringify(createBackup([{ ...validReminder, alerts }]))
      ),
    /valid ExpiryBox backup/
  );
});

test("restore selection skips existing IDs and drops old notification IDs", () => {
  const existingReminder = { ...validReminder, notificationId: "current-id" };
  const backupReminders = [
    existingReminder,
    { ...validReminder, id: "reminder-2" },
  ];

  const selection = selectNewReminders(backupReminders, [
    existingReminder,
  ]);

  assert.equal(selection.skipped, 1);
  assert.equal(selection.reminders.length, 1);
  assert.equal(selection.reminders[0].id, "reminder-2");
  assert.equal(selection.reminders[0].notificationId, undefined);
  assert.equal(backupReminders[1].notificationId, "device-specific-id");
});

test("restore reschedules notifications and keeps existing IDs unchanged", async () => {
  const backupReminders = [
    { ...futureReminder, id: "existing" },
    { ...futureReminder, id: "new" },
  ];
  const existingReminders = [
    { ...futureReminder, id: "existing", notificationId: "current-id" },
  ];
  const merged = [];
  const scheduled = [];
  const summary = await restoreNewReminders(
    backupReminders,
    existingReminders,
    {
      now: () => new Date(2030, 0, 1, 8).getTime(),
      requestPermission: async () => true,
      schedule: async (name, date) => {
        scheduled.push({ name, date });
        return "replacement-id";
      },
      cancel: async () => {},
      merge: async (reminders) => {
        merged.push(...reminders);
        return { imported: reminders, skipped: 0 };
      },
    }
  );

  assert.equal(summary.imported, 1);
  assert.equal(summary.skipped, 1);
  assert.equal(summary.notificationsScheduled, 1);
  assert.equal(scheduled.length, 1);
  assert.equal(merged[0].id, "new");
  assert.equal(merged[0].notificationId, "replacement-id");
  assert.equal(existingReminders[0].notificationId, "current-id");
});

test("restore accepts and schedules legacy-formatted alert dates", async () => {
  let scheduledDate;
  let scheduledAlertType;
  const legacyReminder = {
    ...futureReminder,
    id: "legacy-alert",
    reminderDate: undefined,
    alerts: [{
      id: "legacy-alert-1",
      reminderId: "legacy-alert",
      type: "custom",
      scheduledDate: "05/01/2030 09:30",
      enabled: true,
    }],
  };

  const summary = await restoreNewReminders(
    [legacyReminder],
    [],
    {
      now: () => new Date(2030, 0, 1, 8).getTime(),
      requestPermission: async () => true,
      schedule: async (_name, date, _reminderId, alertType) => {
        scheduledDate = date;
        scheduledAlertType = alertType;
        return "legacy-notification";
      },
      cancel: async () => {},
      merge: async (reminders) => ({ imported: reminders, skipped: 0 }),
    }
  );

  assert.equal(summary.notificationsScheduled, 1);
  assert.ok(scheduledDate instanceof Date);
  assert.equal(scheduledDate.getDate(), 5);
  assert.equal(scheduledDate.getHours(), 9);
  assert.equal(scheduledDate.getMinutes(), 30);
  assert.equal(scheduledAlertType, "custom");
});

test("restore imports data when notification permission is denied", async () => {
  let scheduleCalls = 0;
  let mergedNotificationId;
  const summary = await restoreNewReminders(
    [{ ...futureReminder, id: "new" }],
    [],
    {
      now: () => new Date(2030, 0, 1, 8).getTime(),
      requestPermission: async () => false,
      schedule: async () => {
        scheduleCalls += 1;
        return "unexpected-id";
      },
      cancel: async () => {},
      merge: async (reminders) => {
        mergedNotificationId = reminders[0].notificationId;
        return { imported: reminders, skipped: 0 };
      },
    }
  );

  assert.equal(scheduleCalls, 0);
  assert.equal(mergedNotificationId, undefined);
  assert.equal(summary.imported, 1);
  assert.equal(summary.notificationsUnavailable, 1);
});

test("restore reports alerts that could not be scheduled", async () => {
  const summary = await restoreNewReminders(
    [{ ...futureReminder, id: "new" }],
    [],
    {
      now: () => new Date(2030, 0, 1, 8).getTime(),
      requestPermission: async () => true,
      schedule: async () => null,
      cancel: async () => {},
      merge: async (reminders) => ({ imported: reminders, skipped: 0 }),
    }
  );

  assert.equal(summary.imported, 1);
  assert.equal(summary.notificationsScheduled, 0);
  assert.equal(summary.notificationsUnavailable, 1);
});

test("restore imports reminders when notification scheduling reaches a limit", async () => {
  const cancelled = [];
  let mergeCalled = false;
  let scheduleCalls = 0;

  const summary = await restoreNewReminders(
    [
      { ...futureReminder, id: "first" },
      { ...futureReminder, id: "second" },
    ],
    [],
    {
      now: () => new Date(2030, 0, 1, 8).getTime(),
      requestPermission: async () => true,
      schedule: async () => {
        scheduleCalls += 1;
        if (scheduleCalls === 1) return "first-notification";
        throw new Error("schedule limit reached");
      },
      cancel: async (notificationId) => {
        cancelled.push(notificationId);
      },
      merge: async (reminders) => {
        mergeCalled = true;
        return { imported: reminders, skipped: 0 };
      },
    }
  );

  assert.deepEqual(cancelled, []);
  assert.equal(mergeCalled, true);
  assert.equal(summary.imported, 2);
  assert.equal(summary.notificationsScheduled, 1);
  assert.equal(summary.notificationsUnavailable, 1);
});

test("restore rolls back notifications when the storage merge fails", async () => {
  const cancelled = [];

  await assert.rejects(
    restoreNewReminders(
      [{ ...futureReminder, id: "new" }],
      [],
      {
        now: () => new Date(2030, 0, 1, 8).getTime(),
        requestPermission: async () => true,
        schedule: async () => "scheduled-notification",
        cancel: async (notificationId) => {
          cancelled.push(notificationId);
        },
        merge: async () => {
          throw new Error("storage unavailable");
        },
      }
    ),
    /storage unavailable/
  );

  assert.deepEqual(cancelled, ["scheduled-notification"]);
});

test("restore reports when rollback cannot cancel a scheduled notification", async () => {
  await assert.rejects(
    restoreNewReminders(
      [{ ...futureReminder, id: "new" }],
      [],
      {
        now: () => new Date(2030, 0, 1, 8).getTime(),
        requestPermission: async () => true,
        schedule: async () => "scheduled-notification",
        cancel: async () => {
          throw new Error("cancel failed");
        },
        merge: async () => {
          throw new Error("storage unavailable");
        },
      }
    ),
    /storage unavailable.*scheduled notification\(s\) could not be canceled/
  );
});
