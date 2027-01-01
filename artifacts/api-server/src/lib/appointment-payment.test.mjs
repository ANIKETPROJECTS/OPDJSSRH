import { test } from "node:test";
import assert from "node:assert/strict";
import { allocateAppointmentDiscount, planAppointmentInvoices } from "./appointment-payment.mjs";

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

test("booking creates separate fully paid plans for exactly the selected services", () => {
  const consultation = { id: "consult", category: "consultation", feePaise: 40000 };
  const procedure = { id: "under-eye", category: "procedure", feePaise: 700000 };
  const plans = planAppointmentInvoices([procedure, consultation], 20000);
  assert.deepEqual(plans.map((plan) => [plan.category, plan.services.map((service) => service.id)]), [
    ["consultation", ["consult"]],
    ["procedure", ["under-eye"]],
  ]);
  assert.equal(plans.reduce((sum, plan) => sum + plan.totalPaise, 0), 720000);
  assert.equal(plans.reduce((sum, plan) => sum + plan.discountPaise, 0), 20000);
  assert.deepEqual(planAppointmentInvoices([procedure], 0).map((plan) => plan.category), ["procedure"]);
  assert.deepEqual(planAppointmentInvoices([consultation], 0).map((plan) => plan.category), ["consultation"]);
});
