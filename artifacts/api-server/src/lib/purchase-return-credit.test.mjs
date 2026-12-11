import { strict as assert } from "node:assert";
import { test } from "node:test";
import { purchaseReturnCredit } from "./purchase-return-credit.ts";

test("a full return credits no more than the original discounted total", () => {
  assert.equal(purchaseReturnCredit(1080, 12, 0, 0, 12), 1080);
});

test("partial returns including free units allocate the total consistently", () => {
  const first = purchaseReturnCredit(1001, 12, 0, 0, 5);
  const second = purchaseReturnCredit(1001, 12, 5, first, 7);
  assert.equal(first + second, 1001);
});

test("previously overcredited historical returns cannot produce negative credit", () => {
  assert.equal(purchaseReturnCredit(1000, 10, 5, 700, 1), 0);
});

test("returns beyond purchased units are rejected", () => {
  assert.throws(() => purchaseReturnCredit(1000, 10, 9, 900, 2));
});
