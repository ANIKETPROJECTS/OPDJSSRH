export type TreatmentSessionFrequency = "daily" | "alternateDays" | "selectedWeekdays";

export function treatmentSessionDates(input: {
  firstDate: string;
  durationDays: number;
  frequency: TreatmentSessionFrequency;
  weekdays?: number[];
}): string[];
