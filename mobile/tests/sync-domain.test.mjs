import assert from "node:assert/strict";
import test from "node:test";

import {
  fromRemoteReminderRows,
  getNextSyncCursor,
  selectLocalRemindersToMigrate,
  shouldApplyRemoteRecord,
  toRemoteAlertRow,
  toRemoteReminderRow,
} from "../src/storage/sync-domain.ts";

test("toRemoteReminderRow and toRemoteAlertRow omit device notificationId", () => {
  const reminder = {
    id: "rem-1",
    name: "Passport",
    category: "Documents",
    expiryDate: "30/12/2027",
    reminderDate: "23/12/2027 09:00",
    notificationId: "local-os-id",
    updatedAt: "2026-12-23T05:00:00.000Z",
    alerts: [
      {
        id: "rem-1-preset-7",
        reminderId: "rem-1",
        type: "preset",
        offsetDays: 7,
        scheduledDate: "2027-12-23T09:00:00.000Z",
        notificationId: "local-alert-os-id",
        enabled: true,
      },
    ],
  };

  const remoteReminder = toRemoteReminderRow(
    reminder,
    "user-1",
    "2026-12-23T05:00:00.000Z"
  );
  assert.equal("notificationId" in remoteReminder, false);
  assert.equal("notification_id" in remoteReminder, false);
  assert.equal(remoteReminder.user_id, "user-1");
  assert.equal(remoteReminder.expiry_date, "30/12/2027");

  const remoteAlert = toRemoteAlertRow(
    reminder.alerts[0],
    "user-1",
    "2026-12-23T05:00:00.000Z"
  );
  assert.equal("notificationId" in remoteAlert, false);
  assert.equal("notification_id" in remoteAlert, false);
  assert.equal(remoteAlert.offset_days, 7);
});

test("fromRemoteReminderRows excludes soft-deleted alerts and marks synced", () => {
  const mapped = fromRemoteReminderRows(
    {
      id: "rem-1",
      user_id: "user-1",
      name: "Passport",
      category: "Documents",
      expiry_date: "30/12/2027",
      reminder_date: null,
      updated_at: "2026-12-23T05:10:00.000Z",
      deleted_at: null,
    },
    [
      {
        id: "a1",
        reminder_id: "rem-1",
        user_id: "user-1",
        type: "preset",
        offset_days: 7,
        scheduled_date: "2027-12-23T09:00:00.000Z",
        enabled: true,
        updated_at: "2026-12-23T05:10:00.000Z",
        deleted_at: null,
      },
      {
        id: "a2",
        reminder_id: "rem-1",
        user_id: "user-1",
        type: "custom",
        offset_days: null,
        scheduled_date: "2027-12-20T09:00:00.000Z",
        enabled: true,
        updated_at: "2026-12-23T05:10:00.000Z",
        deleted_at: "2026-12-23T05:09:00.000Z",
      },
    ]
  );

  assert.equal(mapped.syncState, "synced");
  assert.equal(mapped.alerts?.length, 1);
  assert.equal(mapped.alerts?.[0].id, "a1");
});

test("shouldApplyRemoteRecord applies last-write-wins", () => {
  assert.equal(
    shouldApplyRemoteRecord(
      "2026-12-23T05:00:00.000Z",
      "2026-12-23T05:05:00.000Z"
    ),
    true
  );
  assert.equal(
    shouldApplyRemoteRecord(
      "2026-12-23T05:10:00.000Z",
      "2026-12-23T05:05:00.000Z"
    ),
    false
  );
  assert.equal(
    shouldApplyRemoteRecord(null, "2026-12-23T05:05:00.000Z"),
    true
  );
});

test("getNextSyncCursor advances to the newest timestamp", () => {
  assert.equal(
    getNextSyncCursor("2026-12-23T05:00:00.000Z", [
      "2026-12-23T04:00:00.000Z",
      "2026-12-23T06:00:00.000Z",
      "2026-12-23T05:30:00.000Z",
      null,
    ]),
    "2026-12-23T06:00:00.000Z"
  );
});

test("selectLocalRemindersToMigrate skips deleted and existing remote IDs", () => {
  const local = [
    {
      id: "r1",
      name: "Keep local only",
      category: "Other",
      expiryDate: "30/12/2027",
      deletedAt: null,
    },
    {
      id: "r2",
      name: "Already in cloud",
      category: "Other",
      expiryDate: "30/12/2027",
      deletedAt: null,
    },
    {
      id: "r3",
      name: "Deleted locally",
      category: "Other",
      expiryDate: "30/12/2027",
      deletedAt: "2026-12-23T05:00:00.000Z",
    },
  ];

  const migrated = selectLocalRemindersToMigrate(local, ["r2"]);
  assert.deepEqual(
    migrated.map((item) => item.id),
    ["r1"]
  );
});
