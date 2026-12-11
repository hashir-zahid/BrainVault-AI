import { promises as dns } from "node:dns";
import { MongoClient } from "mongodb";

function getMongoUri() {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error("MONGODB_URI is missing");
  }
  return mongoUri;
}

const uri = getMongoUri();
const dbName = process.env.MONGODB_DB || "brainvault";

const dnsServers = (process.env.MONGODB_DNS_SERVERS || "1.1.1.1,8.8.8.8")
  .split(",")
  .map((server) => server.trim())
  .filter(Boolean);

const dnsResolver = new dns.Resolver();
dnsResolver.setServers(dnsServers);

const globalWithMongo = global as typeof globalThis & {
  _brainvaultMongoClientPromise?: Promise<MongoClient>;
};

function getClientPromise() {
  if (!globalWithMongo._brainvaultMongoClientPromise) {
    globalWithMongo._brainvaultMongoClientPromise = createClient()
      .then((client) => client.connect())
      .catch((error) => {
        globalWithMongo._brainvaultMongoClientPromise = undefined;
        throw error;
      });
  }

  return globalWithMongo._brainvaultMongoClientPromise;
}

async function createClient() {
  if (!uri.startsWith("mongodb+srv://")) {
    return new MongoClient(uri, {
      serverSelectionTimeoutMS: 10000,
    });
  }

  const parsedUri = new URL(uri);
  const records = await dnsResolver.resolveSrv(
    `_mongodb._tcp.${parsedUri.hostname}`
  );

  if (records.length === 0) {
    throw new Error("MongoDB Atlas returned no SRV records.");
  }

  const options = new URLSearchParams(parsedUri.search);

  try {
    const txtRecords = await dnsResolver.resolveTxt(parsedUri.hostname);

    for (const option of txtRecords.flat().join("&").split("&")) {
      const [key, value] = option.split("=", 2);

      if (key && value && !options.has(key)) {
        options.set(key, value);
      }
    }
  } catch {
    // Atlas TXT records are optional when all options are in the URI.
  }

  options.set("tls", "true");

  const seedList = records
    .map((record) => `${record.name.replace(/\.$/, "")}:${record.port}`)
    .join(",");
  const connectionUri = `mongodb://${parsedUri.username}:${parsedUri.password}@${seedList}/?${options}`;

  return new MongoClient(connectionUri, {
    serverSelectionTimeoutMS: 10000,
  });
}

export async function getDatabase() {
  const client = await getClientPromise();
  return client.db(dbName);
}