import { test } from "node:test";
import assert from "node:assert/strict";
import { extractInvoice } from "./invoice-extraction";

test("uses Datalab structured extraction and returns reviewable invoice fields", async () => {
  const originalFetch = globalThis.fetch;
  const previousKey = process.env.DATALAB_API;
  process.env.DATALAB_API = "test-datalab-key";
  let pollCount = 0;
  try {
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      assert.equal((init?.headers as Record<string, string>)["X-API-Key"], "test-datalab-key");
      if (url.pathname === "/api/v1/extract") {
        assert.equal(init?.method, "POST");
        assert.ok(init?.body instanceof FormData);
        const form = init.body as FormData;
        assert.equal(form.get("extraction_mode"), "fast");
        const schema = JSON.parse(String(form.get("page_schema"))) as {properties: Record<string, unknown>};
        assert.ok(schema.properties.supplier_details);
        assert.ok(schema.properties.items);
        const file = form.get("file") as File;
        assert.equal(file.name, "supplier-invoice.jpg");
        return Response.json({
          success: true,
          request_check_url: "https://www.datalab.to/api/v1/extract/test-request",
        });
      }
      assert.equal(url.pathname, "/api/v1/extract/test-request");
      assert.equal(url.searchParams.get("wait"), "8");
      pollCount++;
      return Response.json({
        status: "complete",
        success: true,
        markdown: "SAMPLE PHARMA\nInvoice No: INV-245\nGrand Total 118.00",
        extraction_schema_json: JSON.stringify({
          supplier_details: {
            supplier_name: "Sample Pharma",
            supplier_name_citations: ["/page/0/Text/1"],
            supplier_name_meta: {confidence: 0.98},
          },
          invoice_details: {invoice_number: "INV-245"},
          items: [{
            product_name: "Sample tablets",
            quantity: 10,
            free_quantity: 2,
            rate: 10,
            cgst_percentage: 9,
            sgst_percentage: 9,
            expiry_date: "2028-05",
            product_name_citations: ["/page/0/Table/1"],
            product_name_meta: {confidence: 0.93},
          }],
          invoice_totals: {grand_total: 118},
        }),
      });
    };

    const data = await extractInvoice(Buffer.from("sample image"), "image/jpeg");
    assert.equal(pollCount, 1);
    assert.equal(data.supplier_details.supplier_name, "Sample Pharma");
    assert.equal(data.invoice_details.invoice_number, "INV-245");
    assert.equal(data.items[0]?.product_name, "Sample tablets");
    assert.equal(data.items[0]?.quantity, 10);
    assert.equal(data.items[0]?.free_quantity, 2);
    assert.equal(data.invoice_totals.grand_total, 118);
    assert.equal(data.ocr_text, "SAMPLE PHARMA\nInvoice No: INV-245\nGrand Total 118.00");
    assert.equal("supplier_name_meta" in data.supplier_details, false);
    assert.equal("product_name_meta" in (data.items[0] ?? {}), false);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousKey === undefined) delete process.env.DATALAB_API;
    else process.env.DATALAB_API = previousKey;
  }
});

test("reports Datalab access failures without exposing provider response data", async () => {
  const originalFetch = globalThis.fetch;
  const previousKey = process.env.DATALAB_API;
  process.env.DATALAB_API = "test-datalab-key";
  try {
    globalThis.fetch = async () => new Response("sensitive provider response", {status: 403});
    await assert.rejects(
      extractInvoice(Buffer.from("sample image"), "image/png"),
      (error: unknown) => {
        assert.equal((error as {providerStatus?: number}).providerStatus, 403);
        assert.equal((error as Error).message, "Datalab could not process the supplier invoice.");
        return true;
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (previousKey === undefined) delete process.env.DATALAB_API;
    else process.env.DATALAB_API = previousKey;
  }
});
