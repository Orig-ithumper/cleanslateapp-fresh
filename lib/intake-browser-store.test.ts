import assert from "node:assert/strict";
import test from "node:test";
import {
  CHECKOUT_INTAKE_TTL_MS,
  INTAKE_DRAFT_TTL_MS,
  clearIntakeBrowserState,
  forgetCheckoutSecrets,
  mergeCheckoutSecrets,
  packBrowserDraft,
  readBrowserDraft,
  recallCheckoutSecrets,
  rememberCheckoutSecrets,
} from "./intake-browser-store.ts";
import { INTAKE_DRAFT_KEY } from "./intake-validation.ts";

const NOW = Date.parse("2026-12-15T12:00:00.000Z");
const SIGNATURE = "data:image/png;base64,SIGNATUREDATA";

test("a stored draft never keeps a full Social Security number", () => {
  const packed = packBrowserDraft(
    {
      fullName: "Ada Lopez",
      ssn4: "1234",
      ssnFull: "000001234",
      ssn_full: "000-00-1234",
    },
    NOW
  );
  assert.equal(packed.includes("000001234"), false);
  assert.equal(packed.includes("000-00-1234"), false);
  assert.equal(packed.includes("1234"), false);
  assert.equal(packed.includes("ssnFull"), false);
  assert.equal(packed.includes("ssn_full"), false);
  assert.equal(packed.includes("ssn4"), false);
  const read = readBrowserDraft(packed, NOW + 1000);
  assert.equal("ssnFull" in (read?.data ?? {}), false);
  assert.equal("ssn_full" in (read?.data ?? {}), false);
});

test("a stored draft never keeps the SSN last 4 or the signature image", () => {
  const packed = packBrowserDraft(
    {
      fullName: "Ada Lopez",
      dob: "1990-01-15",
      ssn4: "9087",
      signature: SIGNATURE,
      serverSignature: "data:image/png;base64,SERVERDATA",
    },
    NOW
  );
  assert.equal(packed.includes("9087"), false);
  assert.equal(packed.includes("SIGNATUREDATA"), false);
  assert.equal(packed.includes("SERVERDATA"), false);
  assert.equal(packed.includes("ssn4"), false);
  assert.equal(packed.includes("signature"), false);
  const read = readBrowserDraft(packed, NOW + 1000);
  assert.ok(read);
  assert.equal(read?.data.fullName, "Ada Lopez");
  assert.equal(read?.data.dob, "1990-01-15");
  assert.equal("ssn4" in (read?.data ?? {}), false);
  assert.equal(read?.rewritten, null);
});

test("an older draft is stripped and given an expiry", () => {
  const legacy = JSON.stringify({
    fullName: "Ada Lopez",
    ssn4: "9087",
    signature: SIGNATURE,
  });
  const read = readBrowserDraft(legacy, NOW);
  assert.ok(read?.rewritten);
  assert.equal(read?.rewritten?.includes("9087"), false);
  assert.equal(read?.rewritten?.includes("SIGNATUREDATA"), false);
  const again = readBrowserDraft(read?.rewritten ?? "", NOW + 1000);
  assert.equal(again?.data.fullName, "Ada Lopez");
  assert.equal(again?.rewritten, null);
});

test("a draft expires twelve hours after it was saved", () => {
  const packed = packBrowserDraft({ fullName: "Ada Lopez" }, NOW);
  assert.equal(readBrowserDraft(packed, NOW + INTAKE_DRAFT_TTL_MS - 1)?.data.fullName, "Ada Lopez");
  assert.equal(readBrowserDraft(packed, NOW + INTAKE_DRAFT_TTL_MS), null);
});

test("a checkout snapshot lasts for the Stripe session", () => {
  const packed = packBrowserDraft({ fullName: "Ada Lopez" }, NOW);
  const later = NOW + INTAKE_DRAFT_TTL_MS + 60_000;
  assert.equal(readBrowserDraft(packed, later), null);
  assert.equal(
    readBrowserDraft(packed, later, CHECKOUT_INTAKE_TTL_MS)?.data.fullName,
    "Ada Lopez"
  );
  assert.equal(readBrowserDraft(packed, NOW + CHECKOUT_INTAKE_TTL_MS, CHECKOUT_INTAKE_TTL_MS), null);
});

test("checkout uses in-memory secrets and ignores secrets saved in the draft", () => {
  forgetCheckoutSecrets();
  rememberCheckoutSecrets("token-1", {
    ssn4: "9087",
    ssnFull: "",
    signature: SIGNATURE,
    serverSignature: "data:image/png;base64,SERVERDATA",
  });
  const merged = mergeCheckoutSecrets(
    { fullName: "Ada Lopez", ssn4: "0000", ssnFull: "999999999", signature: "data:image/png;base64,OTHER" },
    recallCheckoutSecrets("token-1")
  );
  assert.equal(merged.ssn4, "9087");
  assert.equal(merged.ssnFull, "");
  assert.equal(merged.signature, SIGNATURE);
  assert.equal(merged.serverSignature, "data:image/png;base64,SERVERDATA");
  assert.equal(mergeCheckoutSecrets({ fullName: "Ada Lopez" }, null).signature, "");
  assert.equal(mergeCheckoutSecrets({ fullName: "Ada Lopez" }, null).serverSignature, "");
  forgetCheckoutSecrets();
});

test("the confirmation page clears both drafts even without a token", () => {
  forgetCheckoutSecrets();
  rememberCheckoutSecrets("token-1", {
    ssn4: "9087",
    ssnFull: "000001234",
    signature: SIGNATURE,
    serverSignature: "data:image/png;base64,SERVERDATA",
  });
  const keys = [INTAKE_DRAFT_KEY, "intake:token-1", "unrelated"];
  const storage = {
    get length() {
      return keys.length;
    },
    key(index: number) {
      return keys[index] ?? null;
    },
    removeItem(key: string) {
      const index = keys.indexOf(key);
      if (index >= 0) keys.splice(index, 1);
    },
  };
  clearIntakeBrowserState(storage);
  assert.deepEqual(keys, ["unrelated"]);
  assert.equal(recallCheckoutSecrets("token-1"), null);
});
