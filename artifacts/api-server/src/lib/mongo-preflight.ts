import mongoose from "mongoose";
import {
  AdminModel,
  ReceptionistAccountModel,
} from "../modules/accounts/models";
import { ClinicSettingsModel } from "../modules/settings/models";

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
  expectedReplicaSetName = "rs0",
  expectedDatabaseName = "PLOTCRM",
): Promise<MongoPreflightResult> {
  const db = mongoose.connection.db;
  if (!db) throw new Error("MongoDB connection is not ready.");
  if (mongoose.connection.name !== expectedDatabaseName) {
    throw new Error(`MongoDB must connect to database ${expectedDatabaseName}.`);
  }

  const hello = await db.admin().command({ hello: 1 });
  if (
    hello.setName !== expectedReplicaSetName ||
    hello.isWritablePrimary !== true
  ) {
    throw new Error(
      `MongoDB must be the writable PRIMARY of replica set ${expectedReplicaSetName}.`,
    );
  }

  const knownCollections = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map(
      (collection) => collection.name,
    ),
  );
  const transactionCollection = [
    AdminModel.collection.collectionName,
    ReceptionistAccountModel.collection.collectionName,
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

  const [administrator, receptionist, clinicSettings] = await Promise.all([
    AdminModel.exists({ singleton: "primary" }),
    ReceptionistAccountModel.exists({ singleton: "tanya" }),
    ClinicSettingsModel.exists({ key: "primary" }),
  ]);

  return {
    databaseName: mongoose.connection.name,
    replicaSetName: hello.setName,
    isWritablePrimary: true,
    transactionReadVerified,
    administratorExists: Boolean(administrator),
    receptionistExists: Boolean(receptionist),
    clinicSettingsExist: Boolean(clinicSettings),
  };
}
