const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const { normalizeWrite } = require("../db/validation");

const MAX_RETRIES = parseInt(process.env.DB_CONNECT_MAX_RETRIES, 10) || 5;
const RETRY_DELAY_MS =
  parseInt(process.env.DB_CONNECT_RETRY_DELAY_MS, 10) || 5000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let client = null;

// Every create/update goes through the write rules in db/validation.js (trim,
// lowercase, required, maxlength, safe URLs). Transaction clients created with
// $transaction inherit this extension, so the rules also apply inside them.
const writeRules = {
  query: {
    $allModels: {
      async create({ model, args, query }) {
        args.data = normalizeWrite(model, args.data, { isCreate: true });
        return query(args);
      },
      async createMany({ model, args, query }) {
        args.data = []
          .concat(args.data)
          .map((d) => normalizeWrite(model, d, { isCreate: true }));
        return query(args);
      },
      async createManyAndReturn({ model, args, query }) {
        args.data = []
          .concat(args.data)
          .map((d) => normalizeWrite(model, d, { isCreate: true }));
        return query(args);
      },
      async update({ model, args, query }) {
        args.data = normalizeWrite(model, args.data, { isCreate: false });
        return query(args);
      },
      async updateMany({ model, args, query }) {
        args.data = normalizeWrite(model, args.data, { isCreate: false });
        return query(args);
      },
      async upsert({ model, args, query }) {
        args.create = normalizeWrite(model, args.create, { isCreate: true });
        args.update = normalizeWrite(model, args.update, { isCreate: false });
        return query(args);
      },
    },
  },
};

/**
 * One PrismaClient per process, created lazily so that importing this module
 * (for example from a unit test that mocks it) never opens a connection.
 * Pool size is per process: with clustering the database sees roughly
 * workers * DB_MAX_POOL_SIZE connections, so keep the default modest.
 */
function getPrisma() {
  if (!client) {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL is not set");
    }
    const adapter = new PrismaPg({
      connectionString: process.env.DATABASE_URL,
      max: parseInt(process.env.DB_MAX_POOL_SIZE, 10) || 20,
      connectionTimeoutMillis: 30000,
    });
    client = new PrismaClient({ adapter }).$extends(writeRules);
  }
  return client;
}

/**
 * Connects with a bounded retry-with-backoff loop instead of killing the
 * process on the first failure: the HTTP server starts regardless, and
 * /api/v1/health reports 503 until the database answers, so a load balancer
 * can route around an instance that is still waiting for Postgres.
 */
async function connectDB() {
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const prisma = getPrisma();
      await prisma.$queryRaw`SELECT 1`;
      console.log("PostgreSQL connected");
      return prisma;
    } catch (error) {
      console.error(
        `PostgreSQL connection attempt ${attempt}/${MAX_RETRIES} failed: ${error.message}`,
      );
      if (attempt === MAX_RETRIES) {
        console.error(
          "Giving up on the initial connection. The server keeps running and " +
            "/api/v1/health reports 503 until the database becomes reachable.",
        );
        return null;
      }
      await sleep(RETRY_DELAY_MS);
    }
  }
  return null;
}

/** True when a trivial query succeeds right now. Used by the health check. */
async function isDbReady() {
  if (!client) return false;
  try {
    await client.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

async function disconnectDB() {
  if (client) {
    await client.$disconnect();
    client = null;
  }
}

// `const { prisma } = require(...)` is safe at import time: the real client is created on
// first use, so modules (and their unit tests) load without DATABASE_URL.
const prisma = new Proxy(
  {},
  {
    get(_target, prop) {
      const real = getPrisma();
      const value = real[prop];
      return typeof value === "function" ? value.bind(real) : value;
    },
  },
);

module.exports = {
  prisma,
  getPrisma,
  connectDB,
  isDbReady,
  disconnectDB,
};
