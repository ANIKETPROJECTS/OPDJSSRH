import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import { AppointmentModel } from "../modules/clinical/models.ts";

test("scheduled appointments validate without a walk-in token", async () => {
  const appointment = new AppointmentModel({
    patientId: new mongoose.Types.ObjectId(),
    date: "2026-12-17",
    slot: "09:00",
    scheduledSlot: "09:00",
    history: [{ action: "Booked", status: "Booked", date: "2026-12-17", slot: "09:00", at: new Date() }],
    token: "",
    type: "New consultation",
    isWalkIn: false,
  });

  await assert.doesNotReject(appointment.validate());
});

test("walk-in appointments keep their queue token", async () => {
  const appointment = new AppointmentModel({
    patientId: new mongoose.Types.ObjectId(),
    date: "2026-12-17",
    slot: null,
    scheduledSlot: null,
    history: [{ action: "Booked", status: "Booked", date: "2026-12-17", slot: null, at: new Date() }],
    token: "W-001",
    type: "New consultation",
    isWalkIn: true,
  });

  await assert.doesNotReject(appointment.validate());
});
