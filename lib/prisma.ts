import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { getEnv } from "@/lib/env";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pool?: Pool;
};

const env = getEnv();

if (!globalForPrisma.pool) {
  globalForPrisma.pool = new Pool({
    connectionString: env.DATABASE_URL,
  });
}

const adapter = new PrismaPg(globalForPrisma.pool);

if (!globalForPrisma.prisma) {
  globalForPrisma.prisma = new PrismaClient({
    adapter,
    log: ["warn", "error"],
  });
}

export const prisma = globalForPrisma.prisma;
