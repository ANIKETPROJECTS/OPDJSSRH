import { strict as assert } from "node:assert";
import { test } from "node:test";
import { paymentsInRange } from "./collection-period.ts";

test("collections use India-local payment dates including day boundaries", () => {
  const payments = [
    { mode: "Cash", amountPaise: 100, paidAt: new Date("2026-12-10T18:29:59Z") },
    { mode: "UPI", amountPaise: 200, paidAt: new Date("2026-12-10T18:30:00Z") },
    { mode: "Card", amountPaise: 300, paidAt: new Date("2026-12-11T18:29:59Z") },
    { mode: "Cash", amountPaise: 400, paidAt: new Date("2026-12-11T18:30:00Z") },
    { mode: "Cash", amountPaise: 500 },
  ];
  assert.deepEqual(paymentsInRange(payments, "2026-12-11", "2026-12-11").map((item) => item.amountPaise), [200, 300]);
});
