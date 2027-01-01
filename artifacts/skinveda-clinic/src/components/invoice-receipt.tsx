import { displayDate, money, number, patientDisplayName, record, text, type ApiRow } from "./clinic-ui";
import skinVedaLogo from "@assets/image_1796997899164.png";

export function InvoiceReceipt({ bill, clinic, category, print = false }: {
  bill: ApiRow;
  clinic: ApiRow;
  category: string;
  print?: boolean;
}) {
  const patient = record(bill.patientId);
  const lines = Array.isArray(bill.lines) ? bill.lines.map(record) : [];
  const payments = Array.isArray(bill.payments) ? bill.payments.map(record) : [];
  const pharmacy = category === "Medicines";
  const consultation = category === "Consultation";
  const heading = pharmacy ? "Pharmacy Receipt" : consultation ? "OP Consultation Receipt" : category === "Procedure" ? "Procedures Receipt" : "Invoice Receipt";
  const ageGender = [
    typeof patient.age === "number" ? `${patient.age}Y` : "",
    text(patient.gender),
  ].filter(Boolean).join(" / ");

  return <article className={`receipt-document${print ? " print-only" : ""}${pharmacy ? " receipt-pharmacy" : ""}`} data-testid={print ? "print-invoice-receipt" : "preview-invoice-receipt"}>
    <header className="receipt-letterhead">
      <img src={skinVedaLogo} alt="SkinVeda clinic logo" />
      <div><h1>{text(clinic.name, "SkinVeda Skin, Hair and Laser Clinic")}</h1>
        {text(clinic.address) && <p>{text(clinic.address)}</p>}
        {text(clinic.phone) && <p>Phone: {text(clinic.phone)}</p>}
        {text(clinic.gstin) && <p>GSTIN: {text(clinic.gstin)}</p>}
      </div>
    </header>
    <h2 className="receipt-title">{heading}</h2>
    <div className="receipt-bill-bar"><span><strong>Bill No:</strong> {text(bill.invoiceNo, "—")}</span><span><strong>Bill Date:</strong> {displayDate(bill.date)}</span></div>
    <section className="receipt-patient-grid" aria-label="Patient details">
      <div><strong>Patient Name:</strong> {patientDisplayName(patient, text(bill.walkInName, "Walk-in"))}</div>
      <div><strong>Mobile Number:</strong> {text(patient.phone) || "—"}</div>
      <div><strong>Patient ID:</strong> {text(patient.patientId) || "—"}</div>
      <div><strong>Age/Gender:</strong> {ageGender || "—"}</div>
      <div className="receipt-address"><strong>Address:</strong> {text(patient.address) || "—"}</div>
    </section>
    <div className="receipt-table-wrap"><table className="receipt-table">
      {consultation ? <thead><tr><th>Services</th><th>Amount</th></tr></thead>
        : pharmacy ? <thead><tr><th>S.No</th><th>Product Name</th><th>Batch No</th><th>Exp Date</th><th>Qty</th><th>Rate</th><th>GST</th><th>Amount</th></tr></thead>
          : <thead><tr><th>S.No</th><th>{category === "Procedure" ? "Procedure Name" : "Description"}</th><th>Qty</th><th>Base Price</th><th>Amount</th></tr></thead>}
      <tbody>{lines.map((line, index) => {
        const batch = record(line.batchDetails);
        return <tr key={index}>
          {!consultation && <td>{index + 1}</td>}
          <td>{text(line.name, "—")}</td>
          {pharmacy && <><td>{text(batch.batchNo) || "—"}</td><td>{text(batch.expiry) ? displayDate(batch.expiry) : "—"}</td></>}
          {!consultation && <><td>{number(line.quantity)}</td><td>{money(number(line.unitPricePaise))}</td></>}
          {pharmacy && <td>{number(line.gstPercent)}%</td>}
          <td>{money(number(line.totalPaise))}</td>
        </tr>;
      })}</tbody>
    </table></div>
    <div className="receipt-bottom">
      <div className="receipt-payment-modes"><strong>Payment Modes: </strong>{payments.length ? payments.map((payment) => `${text(payment.mode)} ${money(number(payment.amountPaise))}`).join(", ") : "No payment recorded"}</div>
      <div className="receipt-totals">
        <p><strong>Discount Amount</strong><span>{money(number(bill.discountPaise))}</span></p>
        {(pharmacy || number(bill.gstPaise) > 0) && <p><strong>Total GST</strong><span>{money(number(bill.gstPaise))}</span></p>}
        <p><strong>Total Amount{number(bill.discountPaise) > 0 ? " after discount" : ""}</strong><span>{money(number(bill.totalPaise))}</span></p>
        <p><strong>Amount Paid</strong><span>{money(number(bill.paidPaise))}</span></p>
        {number(bill.duePaise) > 0 && <p><strong>Amount Due</strong><span>{money(number(bill.duePaise))}</span></p>}
        {number(bill.returnedPaise) > 0 && <p><strong>Amount Returned</strong><span>{money(number(bill.returnedPaise))}</span></p>}
      </div>
    </div>
    {["Cancelled", "Returned", "Adjusted"].includes(text(bill.status)) && <p className="receipt-status">Status: {text(bill.status)}</p>}
  </article>;
}
