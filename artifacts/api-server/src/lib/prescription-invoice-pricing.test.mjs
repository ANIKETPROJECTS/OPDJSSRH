import assert from "node:assert/strict";
import test from "node:test";
import { CreatePrescriptionInvoicesBody } from "../../../../lib/api-zod/src/generated/api.ts";

test("prescription invoice input accepts per-service and per-medicine prices", () => {
  const parsed = CreatePrescriptionInvoicesBody.safeParse({
    includeMedicines: true,
    servicePriceOverrides: [{ serviceId: "consultation-service", unitPricePaise: 12500 }],
    medicinePriceOverrides: [{ itemIndex: 0, unitPricePaise: 25000 }],
  });

  assert.equal(parsed.success, true);
});

test("prescription invoice input rejects negative, excessive, and invalid-index prices", () => {
  for (const override of [
    { itemIndex: 0, unitPricePaise: -1 },
    { itemIndex: 0, unitPricePaise: 100000001 },
    { itemIndex: 100, unitPricePaise: 1000 },
  ]) {
    const parsed = CreatePrescriptionInvoicesBody.safeParse({
      includeMedicines: true,
      medicinePriceOverrides: [override],
    });
    assert.equal(parsed.success, false);
  }
});
