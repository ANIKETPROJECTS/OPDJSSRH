import assert from "node:assert/strict";
import test from "node:test";
import { sameOriginMutationAllowed } from "./same-origin-request.mjs";

test("allows safe read methods without an origin", () => {
  assert.equal(sameOriginMutationAllowed("GET", undefined, undefined), true);
  assert.equal(sameOriginMutationAllowed("HEAD", undefined, undefined), true);
  assert.equal(sameOriginMutationAllowed("OPTIONS", undefined, undefined), true);
});

test("allows a mutation from the same host and port", () => {
  assert.equal(
    sameOriginMutationAllowed("POST", "https://clinic.example:8443", "clinic.example:8443"),
    true,
  );
});

test("rejects cross-origin, missing, and malformed mutation origins", () => {
  assert.equal(sameOriginMutationAllowed("POST", "https://attacker.example", "clinic.example"), false);
  assert.equal(sameOriginMutationAllowed("PUT", undefined, "clinic.example"), false);
  assert.equal(sameOriginMutationAllowed("DELETE", "not an origin", "clinic.example"), false);
});
