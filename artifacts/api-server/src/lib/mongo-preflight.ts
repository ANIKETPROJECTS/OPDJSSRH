import mongoose from "mongoose";
import {
  AdminModel,
  ReceptionistAccountModel,
  StaffAccountModel,
} from "../modules/accounts/models";
import { ClinicSettingsModel } from "../modules/settings/models";
import { RETAINED_RECEPTION_LOGIN } from "./login-allowlist.mjs";

export type MongoPreflightResult = {
  databaseName: string;
  replicaSetName: string;
  isWritablePrimary: true;
  transactionReadVerified: boolean;
  administratorExists: boolean;
  receptionistExists: boolean;
  clinicSettingsExist: boolean;
};

export async function verifyMongoPreflight(
  expectedReplicaSetName: string | null = "rs0",
  expectedDatabaseName: string | null = "PLOTCRM",
): Promise<MongoPreflightResult> {
  const db = mongoose.connection.db;
  if (!db) throw new Error("MongoDB connection is not ready.");
  if (expectedDatabaseName !== null && mongoose.connection.name !== expectedDatabaseName) {
    throw new Error(`MongoDB must connect to database ${expectedDatabaseName}.`);
  }

  const hello = await db.admin().command({ hello: 1 });
  if (
    typeof hello.setName !== "string" ||
    hello.setName.length === 0 ||
    (expectedReplicaSetName !== null && hello.setName !== expectedReplicaSetName) ||
    hello.isWritablePrimary !== true
  ) {
    throw new Error(expectedReplicaSetName === null
      ? "MongoDB must be the writable PRIMARY of a replica set."
      : `MongoDB must be the writable PRIMARY of replica set ${expectedReplicaSetName}.`);
  }

  const knownCollections = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map(
      (collection) => collection.name,
    ),
  );
  const transactionCollection = [
    AdminModel.collection.collectionName,
    ReceptionistAccountModel.collection.collectionName,
    StaffAccountModel.collection.collectionName,
    ClinicSettingsModel.collection.collectionName,
  ].find((name) => knownCollections.has(name));

  let transactionReadVerified = false;
  if (transactionCollection) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await db
          .collection(transactionCollection)
          .findOne({}, { projection: { _id: 1 }, session });
      });
      transactionReadVerified = true;
    } finally {
      await session.endSession();
    }
  }

  const [administrator, legacyReceptionist, managedReceptionist, clinicSettings] = await Promise.all([
    AdminModel.exists({ singleton: "primary" }),
    ReceptionistAccountModel.exists({ singleton: "tanya" }),
    StaffAccountModel.exists({
      username: RETAINED_RECEPTION_LOGIN,
      profile: "receptionist",
    }),
    ClinicSettingsModel.exists({ key: "primary" }),
  ]);

  return {
    databaseName: mongoose.connection.name,
    replicaSetName: hello.setName,
    isWritablePrimary: true,
    transactionReadVerified,
    administratorExists: Boolean(administrator),
    receptionistExists: Boolean(legacyReceptionist || managedReceptionist),
    clinicSettingsExist: Boolean(clinicSettings),
  };
}
