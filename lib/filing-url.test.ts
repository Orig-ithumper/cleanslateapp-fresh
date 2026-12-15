import assert from "node:assert/strict";
import test from "node:test";
import { httpsServiceBase } from "./filing-url.ts";

test("accepts an https filing API and drops a trailing slash", () => {
  assert.equal(
    httpsServiceBase("https://case-master.up.railway.app/"),
    "https://case-master.up.railway.app"
  );
  assert.equal(
    httpsServiceBase("  https://case-master.up.railway.app/v1/  "),
    "https://case-master.up.railway.app/v1"
  );
});

test("rejects addresses that do not use https", () => {
  assert.equal(httpsServiceBase("http://case-master.up.railway.app"), null);
  assert.equal(httpsServiceBase("http://127.0.0.1:8000"), null);
  assert.equal(httpsServiceBase(""), null);
  assert.equal(httpsServiceBase(undefined), null);
});

test("rejects an https address that is not usable", () => {
  assert.equal(httpsServiceBase("https://"), null);
  assert.equal(httpsServiceBase("https://user:secret@case-master.up.railway.app"), null);
});
