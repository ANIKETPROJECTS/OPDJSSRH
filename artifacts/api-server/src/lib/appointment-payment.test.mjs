import { test } from "node:test";
import assert from "node:assert/strict";
import { allocateAppointmentDiscount } from "./appointment-payment.mjs";

test("allocates a discount between consultation and procedure invoices", () => {
  assert.deepEqual(allocateAppointmentDiscount(40000, 80000, 15000), { consultation: 5000, procedure: 10000 });
  assert.deepEqual(allocateAppointmentDiscount(1, 2, 1), { consultation: 0, procedure: 1 });
  assert.deepEqual(allocateAppointmentDiscount(0, 500, 500), { consultation: 0, procedure: 500 });
  assert.deepEqual(allocateAppointmentDiscount(500, 0, 500), { consultation: 500, procedure: 0 });
  assert.deepEqual(allocateAppointmentDiscount(0, 0, 0), { consultation: 0, procedure: 0 });
});

test("rejects invalid discounts and monetary amounts", () => {
  assert.throws(() => allocateAppointmentDiscount(100, 0, 101));
  assert.throws(() => allocateAppointmentDiscount(100, -1, 0));
  assert.throws(() => allocateAppointmentDiscount(1.5, 0, 0));
});
