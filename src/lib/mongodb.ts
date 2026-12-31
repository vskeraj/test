import mongoose from "mongoose";

const DEV_FALLBACK_URI = "mongodb://localhost:27017/firefly";

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

const globalWithMongoose = global as typeof globalThis & {
  mongoose?: MongooseCache;
};

let cached = globalWithMongoose.mongoose;

if (!cached) {
  cached = globalWithMongoose.mongoose = { conn: null, promise: null };
}

function resolveMongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (uri) return uri;
  if (process.env.NODE_ENV === "production") {
    throw new Error("MONGODB_URI environment variable is required in production");
  }
  return DEV_FALLBACK_URI;
}

async function dbConnect() {
  if (cached!.conn) return cached!.conn;

  if (!cached!.promise) {
    const uri = resolveMongoUri();
    cached!.promise = mongoose.connect(uri, {
      bufferCommands: false,
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
    });
  }

  try {
    cached!.conn = await cached!.promise;
  } catch (err) {
    // Reset failed promise so subsequent requests can retry instead of staying poisoned.
    cached!.promise = null;
    throw err;
  }

  return cached!.conn;
}

export default dbConnect;
