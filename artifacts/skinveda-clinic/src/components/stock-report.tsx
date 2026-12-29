import { useState } from "react";
import { Download } from "lucide-react";
import { Pagination, paginate } from "./pagination";
import { type ApiRow, Button, EmptyState, Field, Panel, displayDate, money, number, record, text, todayString } from "./clinic-ui";

const HEADERS = [
  "Name", "Batch No", "Pack Size", "Qty (in Loose)", "Status", "Expiry Date", "M.R.P", "M.R.P/unit", "Batch Barcode",
  "HSN Code", "GRN No", "Invoice No", "Supplier", "Rate", "Rate/unit", "Margin %", "Received Date", "Composition",
  "Category", "Rack No", "GST %", "Brand", "Value at Rate", "Value at MRP",
];
const MONEY_COLUMNS = new Set([6, 7, 13, 14, 22, 23]);

/** Margin on the selling price after removing the GST included in MRP. */
function margin(mrp: number, rate: number, gst: number): string {
  const net = mrp / (1 + gst / 100);
  return net > 0 ? `${(((net - rate) / net) * 100).toFixed(2)}%` : "";
}

function reportRows(stock: ApiRow[], suppliers: ApiRow[]) {
  const supplierNames = new Map(suppliers.map((supplier) => [text(supplier._id), text(supplier.name)]));
  const today = todayString();
  return stock.flatMap((entry) => {
    const medicine = record(entry.medicine);
    const batches = Array.isArray(entry.batches) ? entry.batches as ApiRow[] : [];
    return batches.filter((batch) => number(batch.quantity) > 0).map((batch) => {
      const size = number(batch.packSize, 1);
      const quantity = number(batch.quantity);
      // Older batches only hold per-unit prices.
      const mrp = typeof batch.packMrpPaise === "number" ? batch.packMrpPaise : number(batch.mrpPaise) * size;
      const rate = typeof batch.packRatePaise === "number" ? batch.packRatePaise : number(batch.purchaseRatePaise) * size;
      const gst = number(medicine.gstPercent);
      return [
        text(medicine.name), text(batch.batchNo), size, quantity,
        text(batch.expiry) < today ? "expired" : "in-stock", displayDate(batch.expiry), mrp, mrp / size, text(batch.barcode),
        text(medicine.hsn), text(batch.grnNo), text(batch.supplierInvoiceNo), supplierNames.get(text(batch.supplierId)) ?? "",
        rate, rate / size, margin(mrp, rate, gst), batch.receivedDate ? displayDate(batch.receivedDate) : "",
        text(medicine.genericName), text(medicine.category), text(medicine.rack), gst, text(medicine.manufacturer),
        Math.round(quantity * rate / size), Math.round(quantity * mrp / size),
      ] as Array<string | number>;
    });
  }).sort((left, right) => String(left[0]).localeCompare(String(right[0])));
}

function downloadReport(items: Array<Array<string | number>>) {
  const quote = (value: string | number) => {
    const raw = String(value);
    const safe = typeof value === "string" && /^\s*[=+\-@]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const csv = [HEADERS, ...items.map((row) => row.map((value, index) => MONEY_COLUMNS.has(index) ? (Number(value) / 100).toFixed(2) : value))]
    .map((row) => row.map(quote).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `pharmacy-stock-batch-wise-${todayString()}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function StockReport({ stock, suppliers }: { stock: ApiRow[]; suppliers: ApiRow[] }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = search.trim().toLowerCase();
  const items = reportRows(stock, suppliers).filter((row) =>
    !query || [0, 1, 8, 10, 11, 12, 21].some((index) => String(row[index]).toLowerCase().includes(query)));
  const pageData = paginate(items, page);
  const total = (index: number) => items.reduce((sum, row) => sum + Number(row[index]), 0);

  return (
    <Panel
      title="Batch-wise stock report"
      detail="Quantity is in single units. M.R.P and Rate are per pack."
      action={<Button type="button" onClick={() => downloadReport(items)} disabled={items.length === 0}><Download size={14} />Download CSV</Button>}
    >
      <div className="mb-4 grid gap-3 md:grid-cols-4 md:items-end">
        <Field label="Search"><input className="input-control" placeholder="Name, batch, supplier, GRN" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></Field>
        <p className="text-sm">Quantity<strong className="block text-lg">{total(3).toLocaleString("en-IN")}</strong></p>
        <p className="text-sm">Value at rate<strong className="block text-lg">{money(total(22))}</strong></p>
        <p className="text-sm">Value at MRP<strong className="block text-lg">{money(total(23))}</strong></p>
      </div>
      {items.length === 0 ? <EmptyState title="No stock to show" detail="Change the search or record a purchase." /> : <>
        <div className="table-scroll"><table className="data-table whitespace-nowrap">
          <thead><tr>{HEADERS.map((header) => <th key={header}>{header}</th>)}</tr></thead>
          <tbody>{pageData.items.map((row, rowIndex) => <tr key={rowIndex}>{row.map((value, index) => <td key={index}>{MONEY_COLUMNS.has(index) ? money(Number(value)) : value === "" ? "—" : value}</td>)}</tr>)}</tbody>
        </table></div>
        <Pagination total={items.length} page={pageData.page} onPageChange={setPage} id="pharmacy-stock-report" label="Batches" alwaysShow />
      </>}
    </Panel>
  );
}
