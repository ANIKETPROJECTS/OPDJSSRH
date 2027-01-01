import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { extractInvoice } from "./invoice-extraction";

test("sends image OCR requests to Vision and parses the returned text", async () => {
  const originalFetch = globalThis.fetch;
  const previousKey = process.env.GOOGLE_CLOUD_VISION_API_KEY;
  process.env.GOOGLE_CLOUD_VISION_API_KEY = "test-key";
  try {
    globalThis.fetch = async (url, init) => {
      assert.equal(String(url), "https://vision.googleapis.com/v1/images:annotate");
      assert.equal((init?.headers as Record<string,string>)["X-Goog-Api-Key"], "test-key");
      return Response.json({responses:[{fullTextAnnotation:{text:"EXAMPLE DISTRIBUTORS\nInvoice No: A123",pages:[]}}]});
    };
    const data = await extractInvoice(Buffer.from("test"), "image/jpeg");
    assert.equal(data.invoice_details.invoice_number, "A123");
    assert.equal(data.ocr_text, "EXAMPLE DISTRIBUTORS\nInvoice No: A123");
    assert.deepEqual(data.items, []);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousKey === undefined) delete process.env.GOOGLE_CLOUD_VISION_API_KEY;
    else process.env.GOOGLE_CLOUD_VISION_API_KEY = previousKey;
  }
});

test("processes every page of a PDF in batches of five", async () => {
  const originalFetch = globalThis.fetch;
  const previousKey = process.env.GOOGLE_CLOUD_VISION_API_KEY;
  process.env.GOOGLE_CLOUD_VISION_API_KEY = "test-key";
  const sizes: number[] = [];
  try {
    globalThis.fetch = async (url, init) => {
      assert.equal(String(url), "https://vision.googleapis.com/v1/files:annotate");
      const request = JSON.parse(String(init?.body)) as {requests:Array<{inputConfig:{content:string}}>};
      const split = await PDFDocument.load(Buffer.from(request.requests[0]!.inputConfig.content, "base64"));
      sizes.push(split.getPageCount());
      return Response.json({responses:[{responses:[{fullTextAnnotation:{text:"Example invoice",pages:[]}}]}]});
    };
    const pdf = await PDFDocument.create();
    for (let i=0; i<6; i++) pdf.addPage();
    await extractInvoice(Buffer.from(await pdf.save()), "application/pdf");
    assert.deepEqual(sizes, [5,1]);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousKey === undefined) delete process.env.GOOGLE_CLOUD_VISION_API_KEY;
    else process.env.GOOGLE_CLOUD_VISION_API_KEY = previousKey;
  }
});
