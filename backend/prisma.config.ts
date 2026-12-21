import "dotenv/config";
import { defineConfig } from "prisma/config";

// DATABASE_URL comes from the environment (backend/.env locally, compose or CI elsewhere).
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
