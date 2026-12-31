import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";

const pdf = fs.readFileSync(new URL("./invoice.pdf", import.meta.url));
const invoice = fs.readFileSync(new URL("./invoice.html", import.meta.url), "utf8");
const cda = fs.readFileSync(new URL("./cda.html", import.meta.url), "utf8");
const viewer = fs.readFileSync(new URL("./viewer.js", import.meta.url), "utf8");
const esign = fs.readFileSync(new URL("../esign/app.js", import.meta.url), "utf8");

test("client-name fields sit under both signature lines", () => {
  assert.ok(pdf.includes(Buffer.from("[ 75  86 253 100 ]")));
  assert.ok(pdf.includes(Buffer.from("[ 354  86 531 100 ]")));
  assert.equal(pdf.includes(Buffer.from("[ 75 104 253 126 ]")), false);
  assert.equal(pdf.includes(Buffer.from("[ 354 104 531 126 ]")), false);
});

test("invoice viewer sends the filled PDF into the existing E-Sign envelope", () => {
  assert.match(invoice, /id="esign">E-Sign</);
  assert.equal(invoice.includes('id="share"'), false);
  assert.match(invoice, /viewer\.js\?v=7/);
  assert.match(invoice, /id="saveCl"[^>]*>Save to Checklist</);
  assert.match(viewer, /Save to Checklist/);
  assert.match(viewer, /Saved to Checklist/);
  assert.match(viewer, /P_INVOICES/);
  assert.match(viewer, /invoiceTxnId/);
  assert.match(viewer, /location\.href = href/);
  assert.match(viewer, /prefillInvoice/);
  assert.match(viewer, /property_address_1/);
  assert.match(viewer, /invoice_date/);
  assert.match(viewer, /invoiceBackHref/);
  assert.match(viewer, /Back to Transaction/);
  assert.match(invoice, /invoice\.pdf\?v=2/);
  assert.match(viewer, /invoice: \["invoice\.pdf\?v=2"/);
  assert.match(viewer, /es_new_pdf/);
  assert.match(viewer, /\/esign\/#\/new/);
  assert.match(esign, /es_new_pdf/);
  assert.match(esign, /takeIntakePdf/);
});

test("CDA keeps its own Share button", () => {
  assert.match(cda, /id="share">Share</);
  assert.equal(cda.includes('id="esign"'), false);
  assert.match(viewer, /cda: \["cda\.pdf(\?v=\d+)?"/);
});
