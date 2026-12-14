import assert from "node:assert/strict";
import test from "node:test";
import { blobClientUploadMode, blobStoreConfigured, missingBlobConfigNames } from "./blob-auth.ts";

const KEYS = [
  "BLOB_READ_WRITE_TOKEN",
  "BLOB_STORE_ID",
  "VERCEL_OIDC_TOKEN",
  "VERCEL",
] as const;

function withEnv(
  values: Partial<Record<(typeof KEYS)[number], string>>,
  run: () => void
) {
  const previous = new Map(KEYS.map((key) => [key, process.env[key]]));
  for (const key of KEYS) delete process.env[key];
  for (const [key, value] of Object.entries(values)) {
    process.env[key] = value;
  }
  try {
    run();
  } finally {
    for (const key of KEYS) {
      const value = previous.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("a read-write token is enough to use the Blob store", () => {
  withEnv({ BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_test" }, () => {
    assert.equal(blobStoreConfigured(), true);
    assert.equal(blobClientUploadMode(), "token");
  });
});

test("OIDC uses the store id and the Vercel OIDC token", () => {
  withEnv({ BLOB_STORE_ID: "store_signatures", VERCEL_OIDC_TOKEN: "oidc-test" }, () => {
    assert.equal(blobStoreConfigured(), true);
    assert.equal(blobClientUploadMode(), "presigned");
  });
});

test("OIDC is preferred for browser uploads when a token is also set", () => {
  withEnv(
    {
      BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_test",
      BLOB_STORE_ID: "store_signatures",
      VERCEL_OIDC_TOKEN: "oidc-test",
    },
    () => {
      assert.equal(blobStoreConfigured(), true);
      assert.equal(blobClientUploadMode(), "presigned");
    }
  );
});

test("on Vercel the store id is enough; the OIDC token arrives per request", () => {
  withEnv({ VERCEL: "1", BLOB_STORE_ID: "store_signatures" }, () => {
    assert.equal(blobStoreConfigured(), true);
    assert.equal(blobClientUploadMode(), "presigned");
    assert.deepEqual(missingBlobConfigNames(), []);
  });
});

test("off Vercel a store id still needs the pulled OIDC token", () => {
  withEnv({ BLOB_STORE_ID: "store_signatures" }, () => {
    assert.equal(blobStoreConfigured(), false);
    assert.equal(blobClientUploadMode(), null);
    assert.deepEqual(missingBlobConfigNames(), [
      "BLOB_READ_WRITE_TOKEN",
      "VERCEL_OIDC_TOKEN",
    ]);
  });
});

test("a store id or an OIDC token alone is not a configured store", () => {
  withEnv({ BLOB_STORE_ID: "store_signatures" }, () => {
    assert.equal(blobStoreConfigured(), false);
    assert.equal(blobClientUploadMode(), null);
  });
  withEnv({ VERCEL_OIDC_TOKEN: "oidc-test" }, () => {
    assert.equal(blobStoreConfigured(), false);
    assert.equal(blobClientUploadMode(), null);
  });
  withEnv({ BLOB_READ_WRITE_TOKEN: "   ", BLOB_STORE_ID: "  ", VERCEL: "1" }, () => {
    assert.equal(blobStoreConfigured(), false);
    assert.deepEqual(missingBlobConfigNames(), ["BLOB_READ_WRITE_TOKEN", "BLOB_STORE_ID"]);
  });
});
