export function treatmentSessionDates({ firstDate, durationDays, frequency, weekdays = [] }) {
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
  if (!["daily", "alternateDays", "selectedWeekdays"].includes(frequency)) {
    throw new Error("Choose a valid session frequency.");
  }

  if (frequency === "selectedWeekdays") {
    if (!Array.isArray(weekdays) || weekdays.length === 0) {
      throw new Error("Choose at least one treatment weekday.");
    }
    if (weekdays.some((weekday) => !Number.isInteger(weekday) || weekday < 0 || weekday > 6)
      || new Set(weekdays).size !== weekdays.length) {
      throw new Error("Choose valid treatment weekdays.");
    }
  }

  const interval = frequency === "daily" ? 1 : 2;
  const dates = [];
  for (let offset = 0; offset < durationDays; offset += frequency === "selectedWeekdays" ? 1 : interval) {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + offset);
    if (frequency !== "selectedWeekdays" || weekdays.includes(date.getUTCDay())) {
      dates.push(date.toISOString().slice(0, 10));
    }
  }
  if (dates.length === 0) {
    throw new Error("No session dates match the selected weekdays and course length.");
  }
  return dates;
}
