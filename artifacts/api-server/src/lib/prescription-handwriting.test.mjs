import test from "node:test";
import assert from "node:assert/strict";
import { prescriptionInput } from "./clinical-validation.ts";

const patientId = "test-patient";
const point = { x: 5000, y: 5000, pressure: 500 };
const stroke = { width: 3, points: [point] };

test("handwriting survives validation and may accompany an otherwise empty prescription", () => {
  const result = prescriptionInput.parse({ patientId, items: [], handwriting: [stroke] });
  assert.deepEqual(result.handwriting, [stroke]);
});

test("omitted handwriting remains omitted while an explicit empty array clears it", () => {
  assert.equal(prescriptionInput.parse({ patientId, items: [] }).handwriting, undefined);
  assert.deepEqual(prescriptionInput.parse({ patientId, items: [], handwriting: [] }).handwriting, []);
});

test("multiple pages validate independently and preserve the legacy first page", () => {
  const pages = [[stroke], []];
  const parsed = prescriptionInput.parse({
    patientId,
    items: [],
    handwriting: pages[0],
    handwritingPages: pages,
  });
  assert.deepEqual(parsed.handwritingPages, pages);
  assert.deepEqual(parsed.handwriting, pages[0]);
  assert.equal(
    prescriptionInput.safeParse({ patientId, items: [], handwritingPages: Array.from({ length: 11 }, () => []) }).success,
    false,
  );
});

test("invalid and oversized strokes are rejected", () => {
  assert.equal(prescriptionInput.safeParse({ patientId, items: [], handwriting: [{ ...stroke, points: [{ ...point, x: -1 }] }] }).success, false);
  assert.equal(prescriptionInput.safeParse({ patientId, items: [], handwriting: [{ ...stroke, points: [] }] }).success, false);
  const fullStroke = { width: 3, points: Array.from({ length: 1500 }, () => point) };
  assert.equal(prescriptionInput.safeParse({ patientId, items: [], handwriting: Array.from({ length: 6 }, () => fullStroke) }).success, false);
});

test("the maximum supported page fits the API request limit", () => {
  const strokes = Array.from({ length: 8 }, () => ({ width: 3, points: Array.from({ length: 1000 }, () => ({ x: 10000, y: 10000, pressure: 1000 })) }));
  const body = { patientId, items: [], handwriting: strokes };
  assert.equal(prescriptionInput.safeParse(body).success, true);
  assert.ok(Buffer.byteLength(JSON.stringify(body)) < 1024 * 1024);
});
