import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as typeof globalThis & {
  prisma?: PrismaClient;
};

function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. On Railway, add it to the app service's Variables as ${{Postgres.DATABASE_URL}} " +
        "(use your PostgreSQL service's exact name) — see docs/DEPLOY-RAILWAY.md.",
    );
  }
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

/** Where DATABASE_URL points, with the password removed — safe to log. */
export function databaseTarget(): { host: string; port: string; database: string; label: string } {
  try {
    const url = new URL(process.env.DATABASE_URL ?? "");
    const host = url.hostname;
    const port = url.port || "5432";
    const database = url.pathname.replace(/^\//, "") || "(default)";
    return { host, port, database, label: `${url.protocol}//${url.username ? `${url.username}:***@` : ""}${host}:${port}/${database}` };
  } catch {
    return { host: "", port: "", database: "", label: "(DATABASE_URL is not a valid postgresql:// URL)" };
  }
}

/** Collects error codes from Prisma/driver errors, which nest the original cause. */
function errorCodes(error: unknown): string[] {
  const codes: string[] = [];
  const seen = new Set<unknown>();
  const visit = (value: unknown) => {
    if (!value || typeof value !== "object" || seen.has(value)) return;
    seen.add(value);
    const record = value as Record<string, unknown>;
    for (const key of ["code", "errno", "kind", "originalCode"]) {
      if (typeof record[key] === "string") codes.push(record[key] as string);
    }
    for (const key of ["cause", "meta", "driverAdapterError", "originalError"]) visit(record[key]);
  };
  visit(error);
  return codes;
}

const connectionCodes = ["AuthenticationFailed", "DatabaseDoesNotExist", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT", "ECONNRESET", "P1001", "P1002", "DatabaseNotReachable", "28P01", "28000", "3D000"];

/** True when an error means "the database cannot be reached", rather than a bad query. */
export function isDatabaseUnavailable(error: unknown): boolean {
  return errorCodes(error).some((code) => connectionCodes.includes(code));
}

/** A plain-language explanation of a database connection failure, for the deploy logs. */
export function explainDatabaseError(error: unknown): string {
  const codes = errorCodes(error);
  const { host, label } = databaseTarget();
  const local = ["localhost", "127.0.0.1", "::1", "0.0.0.0", "[::1]"].includes(host);
  const railwayInternal = host.endsWith(".railway.internal");
  const lines = [`Cannot connect to PostgreSQL at ${label} (${codes.join(", ") || "unknown error"}).`];
  if (!host) {
    lines.push("DATABASE_URL is missing or malformed. Set it to ${{Postgres.DATABASE_URL}} on the app service.");
  } else if (codes.some((code) => ["28P01", "28000", "AuthenticationFailed"].includes(code))) {
    lines.push("The server was reached but rejected the username or password. If the PostgreSQL service was recreated, re-select the reference so DATABASE_URL carries its current credentials.");
  } else if (codes.some((code) => ["3D000", "DatabaseDoesNotExist"].includes(code))) {
    lines.push("The server was reached but the database name in DATABASE_URL does not exist there.");
  } else if (local && process.env.NODE_ENV === "production") {
    lines.push(
      "DATABASE_URL points at this container itself (localhost), where no database runs — it was probably copied from .env.example.",
      "On Railway, set DATABASE_URL on the app service to the reference ${{Postgres.DATABASE_URL}} (your PostgreSQL service's exact name).",
    );
  } else if (local) {
    lines.push("Is the local PostgreSQL server running? (`docker compose up -d db`, or start your local PostgreSQL.)");
  } else if (codes.includes("ENOTFOUND") || codes.includes("EAI_AGAIN")) {
    lines.push(
      railwayInternal
        ? `The private hostname ${host} does not resolve. Check the PostgreSQL service exists in the same Railway project and environment, and that the variable reference uses its exact service name.`
        : `The hostname ${host} does not resolve. Check DATABASE_URL.`,
    );

  } else if (codes.includes("ECONNREFUSED") || codes.includes("DatabaseNotReachable") || codes.includes("P1001")) {
    lines.push(
      railwayInternal
        ? "The PostgreSQL service cannot be reached. In Railway check: (1) it is in the same project and environment as this app, (2) the variable reference uses its exact service name, e.g. ${{Postgres.DATABASE_URL}}, (3) its latest deployment is Active — not crashed, stopped or still starting — and its volume is not full."
        : `Nothing is accepting connections at ${host}. Check the PostgreSQL server is running and the host/port in DATABASE_URL are right.`,
    );
  } else if (codes.includes("ETIMEDOUT")) {
    lines.push("The connection timed out. If you use a public database URL, check it; on Railway prefer the private ${{Postgres.DATABASE_URL}}.");
  }
  return lines.join("\n  ");
}

/**
 * Waits for the database at startup (Railway can start the app a few seconds before its
 * private network or the database is ready). Returns false if it never becomes reachable.
 */
export async function waitForDatabase(attempts = 10, delayMs = 3000): Promise<boolean> {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return true;
    } catch (error) {
      console.error(`[database] attempt ${attempt}/${attempts}: ${explainDatabaseError(error)}`);
      // Only network-level failures can clear up by waiting; bad credentials or a wrong
      // database name cannot.
      const transient = !/28P01|28000|3D000|AuthenticationFailed|DatabaseDoesNotExist/.test(String(errorCodes(error)));
      if (!isDatabaseUnavailable(error) || !transient || attempt === attempts) return false;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  return false;
}

/** True when the migrations have created the schema (checks one core table). */
export async function schemaIsReady(): Promise<boolean> {
  const rows = await prisma.$queryRaw<Array<{ ready: boolean }>>`SELECT to_regclass('"StoreSetting"') IS NOT NULL AS ready`;
  return Boolean(rows[0]?.ready);
}
