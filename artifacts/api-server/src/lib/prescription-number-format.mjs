export function formatPrescriptionNumber(date, timestamp) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(timestamp instanceof Date) || Number.isNaN(timestamp.getTime())) {
    throw new Error("A valid prescription date and timestamp are required.");
  }

  const timeParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(timestamp);
  const part = (type) => timeParts.find((value) => value.type === type)?.value ?? "";
  const dateCode = date.slice(2).replaceAll("-", "");
  return `RX${dateCode}${part("hour")}${part("minute")}${part("second")}`;
}
