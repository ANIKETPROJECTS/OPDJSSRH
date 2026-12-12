// Run against a disposable clinic database: node src/lib/invoice-extraction.integration.test.cjs
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const express = require("express");
const fs = require("node:fs");
const { default: router } = require("../../dist/invoice-route-test.cjs");
const { default: pharmacyRouter } = require("../../dist/pharmacy-route-test.cjs");

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;
  const testId = new mongoose.Types.ObjectId();
  const docId = new mongoose.Types.ObjectId();
  const medicineId = new mongoose.Types.ObjectId();
  const supplierId = new mongoose.Types.ObjectId();
  const label = `integration-${testId}`;
    const collections = ["invoiceextractions", "purchases", "medicines", "suppliers", "batches", "stockmovements", "patients", "bills"];
  let server;
  let uploadedDraft;
  let autoSupplierId;
  let autoMedicineId;
  const transferDocId = new mongoose.Types.ObjectId();
  const ledgerPatientId = new mongoose.Types.ObjectId();
  const ledgerBillId = new mongoose.Types.ObjectId();
  try {
    await db.collection("invoiceextractions").insertOne({_id:docId,fileId:new mongoose.Types.ObjectId(),mimeType:"image/jpeg",fileName:"test.jpg",purchaseId:null});
    await db.collection("medicines").insertOne({_id:medicineId,name:label,category:"other",unit:"unit",packSize:1,gstPercent:18,active:true});
    await db.collection("suppliers").insertOne({_id:supplierId,name:label});
    const blank = null;
    const data = {
      supplier_details:{supplier_name:label,supplier_address:blank,gstin:blank,phone:blank,email:blank,drug_license_number:blank,fssai_license_number:blank},
      invoice_details:{invoice_type:blank,invoice_number:label,invoice_date:"2026-12-12",due_date:blank,sale_type:blank,invoice_copy_type:blank},
      items:[{hsn_code:"1234",product_name:label,quantity:5,free_quantity:3,unit:"unit",pack_size:blank,batch_number:label,manufacturing_date:blank,expiry_date:"2029-09",discount_percentage:blank,discount_amount:0,gst_percentage:18,cgst_percentage:9,sgst_percentage:9,igst_percentage:blank,mrp:1350,ptr:915.25,pts:blank,rate:915.25,amount:4576.25}],
      tax_summary:{taxable_value:4576.25,cgst_amount:411.86,sgst_amount:411.86,igst_amount:blank,total_gst:823.72,other_tax:blank,total_discount:0,tax_slabs:[]},
      invoice_totals:{subtotal:4576.25,discount:0,taxable_amount:4576.25,total_gst:823.72,round_off:0.03,grand_total:5400,amount_in_words:blank},
    };
    const app = express();
    app.use(express.json(), router, pharmacyRouter);
    app.use((err, _req, res, _next) => res.status(err.statusCode || 500).json({error:err.message}));
    server = await new Promise(resolve => { const s=app.listen(0,"127.0.0.1",()=>resolve(s)); });
    const uploadUrl = `http://127.0.0.1:${server.address().port}/pharmacy/invoice-extraction`;
    const bytes = fs.readFileSync("../../attached_assets/WhatsApp_Image_2026-12-12_at_9.41.21_PM_1797092430581.jpeg");
    const form = new FormData();
    form.append("file",new Blob([bytes],{type:"image/jpeg"}),"invoice.jpg");
    const upload = await fetch(uploadUrl,{method:"POST",body:form});
    const extraction = await upload.json();
    if (extraction.id) uploadedDraft = await db.collection("invoiceextractions").findOne({_id:new mongoose.Types.ObjectId(extraction.id)});
    assert.equal(upload.status,200,extraction.error || "Upload failed");
    assert.ok(extraction.data.items.length > 0);
    const original = await fetch(`${uploadUrl}/${extraction.id}/file`);
    assert.equal(original.status,200);
    assert.deepEqual(Buffer.from(await original.arrayBuffer()), bytes);
    const url = `http://127.0.0.1:${server.address().port}/pharmacy/invoice-extraction/${docId}/commit`;
    const body = {data,supplierId:String(supplierId),medicineIds:[String(medicineId)]};
    const post = () => fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    data.invoice_totals.grand_total = 1;
    const invalid = await post();
    assert.equal(invalid.status,400);
    assert.equal(await db.collection("purchases").countDocuments({supplierId}),0);
    assert.equal(await db.collection("batches").countDocuments({medicineId}),0);
    data.invoice_totals.grand_total = 5400;
    const first = await post();
    assert.equal(first.status,201,await first.text());
    const batch = await db.collection("batches").findOne({medicineId});
    assert.equal(batch.quantity,8);
    assert.equal(batch.expiry,"2029-09-30");
    const purchase = await db.collection("purchases").findOne({supplierId});
    assert.equal(purchase.totalPaise,540000);
    assert.equal(purchase.otherTaxPaise,0);
    assert.equal(purchase.roundOffPaise,3);
    assert.equal(purchase.items[0].totalPaise,539997);
    assert.equal(purchase.items[0].freeQuantity,3);
    assert.equal((await db.collection("stockmovements").findOne({medicineId})).quantityChange,8);
    const second = await post();
    assert.equal(second.status,409);
    assert.equal((await db.collection("batches").findOne({medicineId})).quantity,8);
    const manualPurchaseData = {supplierId:String(supplierId),invoiceNo:`${label}-manual`,date:"2026-12-12",dueDate:"2026-12-30",roundOffPaise:3,items:[{
        medicineId:String(medicineId),category:"custom serum",hsn:"33049910",packSize:"40ML",
        batchNo:`${label}-manual`,expiry:"2029-09-30",quantity:5,freeQuantity:2,
        purchaseRatePaise:91525,mrpPaise:135000,ptrPaise:91525,ptsPaise:85000,
        sellingPricePaise:91525,discountPaise:0,discountPercent:0,gstPercent:18,
        cgstPercent:9,sgstPercent:9,igstPercent:0,
      }],payments:[]};
    const invalidTaxData = structuredClone(manualPurchaseData);
    invalidTaxData.invoiceNo = `${label}-invalid-tax`;
    invalidTaxData.items[0].cgstPercent = 80;
    invalidTaxData.items[0].sgstPercent = 40;
    const invalidTaxResponse = await fetch(`http://127.0.0.1:${server.address().port}/purchases`, {
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(invalidTaxData),
    });
    assert.equal(invalidTaxResponse.status,400);
    const purchaseResponse = await fetch(`http://127.0.0.1:${server.address().port}/purchases`, {
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(manualPurchaseData),
    });
    const purchaseResult = await purchaseResponse.json();
    assert.equal(purchaseResponse.status,201,purchaseResult.error || "Manual purchase failed");
    const manual = await db.collection("purchases").findOne({invoiceNo:`${label}-manual`});
    assert.equal(manual.dueDate,"2026-12-30");
    assert.equal(manual.roundOffPaise,3);
    assert.equal(manual.totalPaise,540000);
    assert.equal(manual.items[0].ptrPaise,91525);
    assert.equal(manual.items[0].hsn,"33049910");
    assert.equal(manual.items[0].packSize,"40ML");
    assert.equal(manual.items[0].cgstPaise,41186);
    assert.equal(manual.items[0].sgstPaise,41186);
    const paidData = structuredClone(manualPurchaseData);
    paidData.invoiceNo = `${label}-paid`;
    paidData.items[0].batchNo = `${label}-paid`;
    paidData.payments = [{mode:"Bank transfer",amountPaise:540000,paidAt:"2026-12-12"}];
    const paidResponse = await fetch(`http://127.0.0.1:${server.address().port}/purchases`, {
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(paidData),
    });
    assert.equal(paidResponse.status,201,JSON.stringify(await paidResponse.json()));
    const paid = await db.collection("purchases").findOne({invoiceNo:`${label}-paid`});
    assert.equal(paid.status,"Paid");
    assert.equal(paid.payments[0].mode,"Bank transfer");
    assert.equal(paid.payments[0].paidAt.toISOString().slice(0,10),"2026-12-12");
    assert.equal((await db.collection("medicines").findOne({_id:medicineId})).category,"custom serum");
    assert.equal((await db.collection("batches").findOne({medicineId,batchNo:`${label}-manual`})).quantity,7);
    const autoPurchase = structuredClone(manualPurchaseData);
    autoPurchase.invoiceNo = `${label}-auto`;
    autoPurchase.roundOffPaise = 0;
    autoPurchase.items[0].batchNo = "";
    const oldAutoBatchPrefix = label.toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,8);
    const legacyBatchNo = `${oldAutoBatchPrefix}-${new mongoose.Types.ObjectId().toString().toUpperCase()}`;
    await db.collection("batches").insertOne({
      medicineId,batchNo:legacyBatchNo,expiry:"2029-09-30",quantity:1,
      purchaseRatePaise:100,mrpPaise:100,sellingPricePaise:100,ptrPaise:null,ptsPaise:null,
    });
    autoPurchase.items[0].cgstPercent = 0;
    autoPurchase.items[0].sgstPercent = 0;
    autoPurchase.items[0].gstPercent = 0;
    autoPurchase.items[0].cgstPaise = 41000;
    autoPurchase.items[0].sgstPaise = 42000;
    const autoResponse = await fetch(`http://127.0.0.1:${server.address().port}/purchases`, {
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(autoPurchase),
    });
    assert.equal(autoResponse.status,201,JSON.stringify(await autoResponse.json()));
    const auto = await db.collection("purchases").findOne({invoiceNo:`${label}-auto`});
    assert.equal(auto.items[0].cgstPaise,41000);
    assert.equal(auto.items[0].sgstPaise,42000);
    assert.equal(auto.totalPaise,540625);
    const generatedPrefix = label.split(/[^A-Za-z0-9]+/).map(word => word.slice(0,2).toUpperCase()).join("-");
    assert.equal(auto.items[0].batchNo,`${generatedPrefix}-02`);
    assert.ok(await db.collection("batches").findOne({medicineId,batchNo:auto.items[0].batchNo}));
    const secondAutoPurchase = structuredClone(autoPurchase);
    secondAutoPurchase.invoiceNo = `${label}-auto-2`;
    const secondAutoResponse = await fetch(`http://127.0.0.1:${server.address().port}/purchases`, {
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(secondAutoPurchase),
    });
    assert.equal(secondAutoResponse.status,201,JSON.stringify(await secondAutoResponse.json()));
    const secondAuto = await db.collection("purchases").findOne({invoiceNo:`${label}-auto-2`});
    assert.equal(secondAuto.items[0].batchNo,`${generatedPrefix}-03`);
    await db.collection("invoiceextractions").insertOne({_id:transferDocId,fileId:new mongoose.Types.ObjectId(),mimeType:"image/jpeg",fileName:"test.jpg",purchaseId:null,data});
    const transferred = structuredClone(autoPurchase);
    transferred.invoiceNo = `${label}-transfer`;
    transferred.supplierId = "";
    transferred.newSupplier = {name:`${label}-new-supplier`,gstin:"",phoneNumbers:[],contactPersons:[]};
    transferred.invoiceExtractionId = String(transferDocId);
    transferred.items[0].medicineId = "";
    transferred.items[0].medicineName = `${label}-new-medicine`;
    const transferResponse = await fetch(`http://127.0.0.1:${server.address().port}/purchases`, {
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(transferred),
    });
    const transferBody = await transferResponse.json();
    assert.equal(transferResponse.status,201,JSON.stringify(transferBody));
    autoSupplierId = new mongoose.Types.ObjectId(transferBody.supplierId);
    autoMedicineId = new mongoose.Types.ObjectId(transferBody.items[0].medicineId);
    assert.equal((await db.collection("invoiceextractions").findOne({_id:transferDocId})).purchaseId.toString(),transferBody._id);
    assert.equal((await db.collection("medicines").findOne({_id:autoMedicineId})).name,`${label}-new-medicine`);
    const reuse = structuredClone(transferred);
    reuse.invoiceNo = `${label}-reuse`;
    delete reuse.invoiceExtractionId;
    reuse.newSupplier.name = reuse.newSupplier.name.toUpperCase();
    reuse.items[0].medicineName = reuse.items[0].medicineName.toUpperCase();
    const reuseResponse = await fetch(`http://127.0.0.1:${server.address().port}/purchases`, {
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(reuse),
    });
    const reuseBody = await reuseResponse.json();
    assert.equal(reuseResponse.status,201,JSON.stringify(reuseBody));
    assert.equal(reuseBody.supplierId,String(autoSupplierId));
    assert.equal(reuseBody.items[0].medicineId,String(autoMedicineId));
    const repeatTransfer = await fetch(`http://127.0.0.1:${server.address().port}/purchases`, {
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(transferred),
    });
    assert.equal(repeatTransfer.status,409);
    const expiredBatchId = new mongoose.Types.ObjectId();
    const billingBatchId = new mongoose.Types.ObjectId();
    await db.collection("batches").insertMany([
      {_id:expiredBatchId,medicineId,batchNo:`${label}-expired`,expiry:"2020-01-01",quantity:3,mrpPaise:135000,purchaseRatePaise:91525,sellingPricePaise:91525,createdAt:new Date("2019-12-01")},
      {_id:billingBatchId,medicineId,batchNo:`${label}-billing`,expiry:"2029-09-30",quantity:4,mrpPaise:135000,purchaseRatePaise:91525,sellingPricePaise:91525,createdAt:new Date("2026-12-12")},
    ]);
    await db.collection("patients").insertOne({_id:ledgerPatientId,patientId:"LEDGER-TEST",name:`${label} Patient`,phone:"0000000000"});
    await db.collection("bills").insertOne({_id:ledgerBillId,invoiceNo:`SV/26/${testId.toString().slice(-4)}`,date:"2026-12-12",patientId:ledgerPatientId,walkInName:""});
    await db.collection("stockmovements").insertMany([
      {_id:new mongoose.Types.ObjectId(),medicineId,batchId:expiredBatchId,type:"purchase",quantityChange:6,referenceId:null,reason:"",createdAt:new Date("2019-12-30")},
      {_id:new mongoose.Types.ObjectId(),medicineId,batchId:expiredBatchId,type:"adjustment",quantityChange:-3,referenceId:null,reason:"Expired stock write-off",createdAt:new Date("2021-01-02")},
      {_id:new mongoose.Types.ObjectId(),medicineId,batchId:billingBatchId,type:"purchase",quantityChange:5,referenceId:null,reason:"",createdAt:new Date("2026-12-12")},
      {_id:new mongoose.Types.ObjectId(),medicineId,batchId:billingBatchId,type:"sale",quantityChange:-1,referenceId:ledgerBillId,reason:"",createdAt:new Date("2026-12-12T12:00:00Z")},
    ]);
    const ledgerResponse = await fetch(`http://127.0.0.1:${server.address().port}/stock/${medicineId}/ledger`);
    const ledger = await ledgerResponse.json();
    assert.equal(ledgerResponse.status,200);
    const purchaseLedgerRow = ledger.items.find((row) => row.type === "purchase" && row.reference?.invoiceNo === `${label}-manual`);
    assert.equal(purchaseLedgerRow.reference.partyName,label);
    const billingLedgerRow = ledger.items.find((row) => row.type === "sale" && row.reference?.invoiceNo.startsWith("SV/26/"));
    assert.equal(billingLedgerRow.reference.partyName,`${label} Patient`);
    const expiryLedgerRow = ledger.items.find((row) => row.type === "expiry" && String(row.batchId._id) === String(expiredBatchId));
    assert.equal(expiryLedgerRow.expiredQuantityAtExpiry,6);
    console.log("Invoice, purchase and stock-ledger integration passed: source invoices, patient billing, expiry snapshots and purchase protection.");
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    if (uploadedDraft) {
      await new mongoose.mongo.GridFSBucket(db,{bucketName:"purchaseInvoices"}).delete(uploadedDraft.fileId);
      await db.collection("invoiceextractions").deleteOne({_id:uploadedDraft._id});
    }
    await db.collection("invoiceextractions").deleteOne({_id:transferDocId});
    if (autoSupplierId) {
      await db.collection("purchases").deleteMany({supplierId:autoSupplierId});
      await db.collection("suppliers").deleteOne({_id:autoSupplierId});
    }
    if (autoMedicineId) {
      await db.collection("batches").deleteMany({medicineId:autoMedicineId});
      await db.collection("stockmovements").deleteMany({medicineId:autoMedicineId});
      await db.collection("medicines").deleteOne({_id:autoMedicineId});
    }
    await Promise.all(collections.map(name => db.collection(name).deleteMany(name === "invoiceextractions" ? {_id:docId} : name === "suppliers" ? {_id:supplierId} : name === "medicines" ? {_id:medicineId} : name === "purchases" ? {supplierId} : name === "patients" ? {_id:ledgerPatientId} : name === "bills" ? {_id:ledgerBillId} : {medicineId})));
    await mongoose.disconnect();
  }
}
main().catch(error => {console.error(error.message); process.exitCode=1;});
