import assert from "node:assert/strict";
import test from "node:test";

import { translateText } from "../src/constants/translations.ts";

test("translates app labels and dynamic expiry messages", () => {
  assert.equal(translateText("Settings", "hi"), "सेटिंग्स");
  assert.equal(
    translateText("Expires in 12 days", "hi"),
    "12 दिनों में समाप्त होगा"
  );
  assert.equal(
    translateText("Expires in 12 days", "en"),
    "Expires in 12 days"
  );
});
