import { test } from "node:test";
import assert from "node:assert/strict";
import { parseVisionInvoice } from "./vision-invoice-parser.mjs";

function word(text,x,y) {
  return {symbols:[...text].map(text=>({text})),boundingBox:{vertices:[{x:x-2,y:y-3},{x:x+2,y:y-3},{x:x+2,y:y+3},{x:x-2,y:y+3}]}};
}
test("copies labelled fields and recognized table columns without inventing values", () => {
  const headers=["HSN","Qty","Free","Pack","Product","Batch","Exp","Dis","SGST","CGST","MRP","PTR","Rate","Amount"];
  const row=["33049910","5","3","40ML","SERUM","B123","09/29","0.00","9.0","9.0","1350.00","915.25","915.25","4576.25"];
  const words=[...headers.map((t,i)=>word(t,20+i*60,100)),...row.map((t,i)=>word(t,20+i*60,125))];
  const result=parseVisionInvoice([{text:"EXAMPLE DISTRIBUTORS\nInvoice No: A123\nDate: 12-12-2026\nDue Date: 15-12-2026\nGRAND TOTAL 5400.00",pages:[{height:1000,blocks:[{paragraphs:[{words}]}]}]}]);
  assert.equal(result.supplier_details.supplier_name,"EXAMPLE DISTRIBUTORS");
  assert.equal(result.invoice_details.invoice_number,"A123");
  assert.equal(result.invoice_details.invoice_date,"2026-12-12");
  assert.equal(result.invoice_details.due_date,"2026-12-15");
  assert.equal(result.invoice_totals.grand_total,5400);
  assert.equal(result.items.length,1);
  assert.equal(result.items[0].batch_number,"B123");
  assert.equal(result.items[0].quantity,5);
  assert.equal(result.items[0].free_quantity,3);
  assert.equal(result.items[0].expiry_date,"2029-09");
  assert.equal(result.items[0].rate,915.25);
  assert.equal(result.items[0].pts,null);
});

test("does not invent rows or confuse the due date for the invoice date", () => {
  const result=parseVisionInvoice([{text:"Due Date: 15-12-2026\nunclear product",pages:[]}]);
  assert.equal(result.invoice_details.invoice_date,null);
  assert.equal(result.invoice_details.due_date,"2026-12-15");
  assert.deepEqual(result.items,[]);
  assert.equal(result.invoice_totals.grand_total,null);
});
