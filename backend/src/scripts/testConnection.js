require("dotenv").config();
const { connectDB, getPrisma, disconnectDB } = require("../config/prisma");

const testConnection = async () => {
  try {
    console.log("📡 Testing PostgreSQL connection...");
    const prisma = await connectDB();
    if (!prisma) throw new Error("Could not connect to the database");

    const [{ name }] = await getPrisma()
      .$queryRaw`SELECT current_database() AS name`;
    console.log("✓ Successfully connected to:", name);

    const tables = await getPrisma().$queryRaw`
      SELECT count(*)::int AS n FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name <> '_prisma_migrations'`;
    console.log(`✓ Application tables present: ${tables[0].n}`);
    if (tables[0].n === 0) {
      throw new Error(
        "No tables found. Run the migrations first: npx prisma migrate deploy",
      );
    }

    await disconnectDB();
    console.log("📡 Connection closed. Test successful!");
    if (require.main === module) process.exit(0);
  } catch (err) {
    console.error("❌ Connection test failed:", err);
    if (require.main === module) process.exit(1);
    throw err;
  }
};

module.exports = { testConnection };

if (require.main === module) {
  void testConnection();
}
