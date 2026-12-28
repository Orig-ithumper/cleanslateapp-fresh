import assert from "node:assert/strict";
import test from "node:test";
import {
  CHECKOUT_INTAKE_TTL_MS,
  INTAKE_DRAFT_TTL_MS,
  clearIntakeBrowserState,
  clearPersistedIntakeDraft,
  forgetCheckoutSecrets,
  loadPersistedIntakeDraft,
  mergeCheckoutSecrets,
  packBrowserDraft,
  readBrowserDraft,
  recallCheckoutSecrets,
  rememberCheckoutSecrets,
  savePersistedIntakeDraft,
  type BrowserStorage,
} from "./intake-browser-store.ts";
import { INTAKE_DRAFT_KEY } from "./intake-validation.ts";

const NOW = Date.parse("2026-12-15T12:00:00.000Z");
const SIGNATURE = "data:image/png;base64,SIGNATUREDATA";

function memoryStorage(initial: Record<string, string> = {}): BrowserStorage & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    get length() {
      return Object.keys(data).length;
    },
    key(index: number) {
      return Object.keys(data)[index] ?? null;
    },
    getItem(key: string) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key: string, value: string) {
      data[key] = String(value);
    },
    removeItem(key: string) {
      delete data[key];
    },
  };
}

function throwingStorage(): BrowserStorage {
  return {
    get length() {
      throw new Error("storage blocked");
    },
    key() {
      throw new Error("storage blocked");
    },
    getItem() {
      throw new Error("storage blocked");
    },
    setItem() {
      throw new Error("QuotaExceededError");
    },
    removeItem() {
      throw new Error("storage blocked");
    },
  };
}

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

test("drafts persist in localStorage and leave sessionStorage empty", () => {
  const local = memoryStorage();
  const session = memoryStorage();
  const packed = packBrowserDraft(
    {
      fullName: "Ada Lopez",
      phone: "(415) 555-0100",
      ssn4: "9087",
      ssnFull: "000001234",
      signature: SIGNATURE,
    },
    NOW
  );
  assert.equal(savePersistedIntakeDraft(packed, { local, session }), true);
  assert.equal(typeof local.getItem(INTAKE_DRAFT_KEY), "string");
  assert.equal(session.getItem(INTAKE_DRAFT_KEY), null);
  const loaded = loadPersistedIntakeDraft({ local, session }, NOW + 1000);
  assert.equal(loaded?.data.fullName, "Ada Lopez");
  assert.equal(loaded?.data.phone, "(415) 555-0100");
});

test("saving a draft never writes sensitive fields to localStorage or sessionStorage", () => {
  const local = memoryStorage();
  const session = memoryStorage();
  const packed = JSON.stringify({
    v: 1,
    savedAt: NOW,
    data: {
      fullName: "Ada Lopez",
      ssn4: "9087",
      ssnFull: "000001234",
      ssn_full: "000-00-1234",
      signature: SIGNATURE,
      serverSignature: "data:image/png;base64,SERVERDATA",
    },
  });
  savePersistedIntakeDraft(packed, { local, session });
  const stored = `${local.getItem(INTAKE_DRAFT_KEY) ?? ""}${session.getItem(INTAKE_DRAFT_KEY) ?? ""}`;
  assert.equal(stored.includes("9087"), false);
  assert.equal(stored.includes("000001234"), false);
  assert.equal(stored.includes("000-00-1234"), false);
  assert.equal(stored.includes("SIGNATUREDATA"), false);
  assert.equal(stored.includes("SERVERDATA"), false);
  assert.equal(stored.includes("ssn4"), false);
  assert.equal(stored.includes("ssnFull"), false);
  assert.equal(stored.includes("ssn_full"), false);
  assert.equal(stored.includes("signature"), false);
  assert.equal(stored.includes("serverSignature"), false);
});

test("a leftover sessionStorage draft is migrated into localStorage", () => {
  const packed = packBrowserDraft({ fullName: "Ada Lopez", email: "ada@example.com" }, NOW);
  const local = memoryStorage();
  const session = memoryStorage({ [INTAKE_DRAFT_KEY]: packed });
  const loaded = loadPersistedIntakeDraft({ local, session }, NOW + 1000);
  assert.equal(loaded?.data.fullName, "Ada Lopez");
  assert.equal(local.getItem(INTAKE_DRAFT_KEY), packed);
  assert.equal(session.getItem(INTAKE_DRAFT_KEY), null);
});

test("an expired localStorage draft is removed and not restored", () => {
  const packed = packBrowserDraft({ fullName: "Ada Lopez" }, NOW);
  const local = memoryStorage({ [INTAKE_DRAFT_KEY]: packed });
  const session = memoryStorage({ [INTAKE_DRAFT_KEY]: packed });
  assert.equal(loadPersistedIntakeDraft({ local, session }, NOW + INTAKE_DRAFT_TTL_MS), null);
  assert.equal(local.getItem(INTAKE_DRAFT_KEY), null);
  assert.equal(session.getItem(INTAKE_DRAFT_KEY), null);
});

test("a draft saved just under twelve hours earlier is still restored", () => {
  const packed = packBrowserDraft({ fullName: "Ada Lopez" }, NOW);
  const local = memoryStorage({ [INTAKE_DRAFT_KEY]: packed });
  const session = memoryStorage();
  const loaded = loadPersistedIntakeDraft({ local, session }, NOW + INTAKE_DRAFT_TTL_MS - 1);
  assert.equal(loaded?.data.fullName, "Ada Lopez");
});

test("when localStorage throws, the draft falls back to sessionStorage", () => {
  const local = throwingStorage();
  const session = memoryStorage();
  const packed = packBrowserDraft({ fullName: "Ada Lopez" }, NOW);
  assert.equal(savePersistedIntakeDraft(packed, { local, session }), true);
  assert.equal(session.getItem(INTAKE_DRAFT_KEY)?.includes("Ada Lopez"), true);
  const loaded = loadPersistedIntakeDraft({ local, session }, NOW + 1000);
  assert.equal(loaded?.data.fullName, "Ada Lopez");
});

test("when both stores throw, load and save fail closed without throwing", () => {
  const storages = { local: throwingStorage(), session: throwingStorage() };
  assert.equal(savePersistedIntakeDraft(packBrowserDraft({ fullName: "Ada Lopez" }, NOW), storages), false);
  assert.equal(loadPersistedIntakeDraft(storages, NOW), null);
  clearPersistedIntakeDraft(storages);
});

test("submit and reset clear the draft from both localStorage and sessionStorage", () => {
  const packed = packBrowserDraft({ fullName: "Ada Lopez" }, NOW);
  const local = memoryStorage({
    [INTAKE_DRAFT_KEY]: packed,
    "intake:token-1": packed,
    unrelated: "keep",
  });
  const session = memoryStorage({
    [INTAKE_DRAFT_KEY]: packed,
    "intake:token-1": packed,
  });
  clearPersistedIntakeDraft({ local, session });
  assert.equal(local.getItem(INTAKE_DRAFT_KEY), null);
  assert.equal(session.getItem(INTAKE_DRAFT_KEY), null);
  local.setItem(INTAKE_DRAFT_KEY, packed);
  session.setItem(INTAKE_DRAFT_KEY, packed);
  clearIntakeBrowserState(local, session);
  assert.equal(local.getItem(INTAKE_DRAFT_KEY), null);
  assert.equal(session.getItem(INTAKE_DRAFT_KEY), null);
  assert.equal(local.getItem("intake:token-1"), null);
  assert.equal(session.getItem("intake:token-1"), null);
  assert.equal(local.getItem("unrelated"), "keep");
});
