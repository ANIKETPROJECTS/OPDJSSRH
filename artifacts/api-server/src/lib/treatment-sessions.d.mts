export type TreatmentSessionFrequency = "daily" | "alternateDays";

export function treatmentSessionDates(input: {
  firstDate: string;
  durationDays: number;
  frequency: TreatmentSessionFrequency;
}): string[];
