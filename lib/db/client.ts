import { Pool as NeonPool } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool as PgPool } from "pg";
import * as schema from "./schema";

function isLoopbackDatabaseUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

const connectionString = process.env.DATABASE_URL;

type DvinteDb = ReturnType<typeof drizzleNeon<typeof schema>>;

function createDb(): DvinteDb {
  if (isLoopbackDatabaseUrl(connectionString)) {
    const pgPool = new PgPool({ connectionString });
    return drizzlePg({ client: pgPool, schema }) as unknown as DvinteDb;
  }
  const neonPool = new NeonPool({ connectionString });
  return drizzleNeon({ client: neonPool, schema });
}

export const db: DvinteDb = createDb();
