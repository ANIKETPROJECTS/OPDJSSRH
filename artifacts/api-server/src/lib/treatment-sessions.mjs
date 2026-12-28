export function treatmentSessionDates({ firstDate, durationDays, frequency }) {
  if (typeof firstDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(firstDate)) {
    throw new Error("Choose a valid first treatment date.");
  }
  const start = new Date(`${firstDate}T00:00:00.000Z`);
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== firstDate) {
    throw new Error("Choose a valid first treatment date.");
  }
  if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 90) {
    throw new Error("Treatment duration must be between 1 and 90 days.");
  }
  if (frequency !== "daily" && frequency !== "alternateDays") {
    throw new Error("Choose daily or alternate-day sessions.");
  }

  const interval = frequency === "daily" ? 1 : 2;
  const dates = [];
  for (let offset = 0; offset < durationDays; offset += interval) {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + offset);
    dates.push(date.toISOString().slice(0, 10));
  }
  return dates;
}
