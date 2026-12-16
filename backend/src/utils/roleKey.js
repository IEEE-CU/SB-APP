/** "cs-webmaster", "sb-chair-elect": how a person's position is written. */
const roleKey = (roleName, shortName) => {
  if (!roleName) return null;
  if (!roleName.startsWith("society_")) return roleName.replace(/_/g, "-");
  const society = String(shortName || "society")
    .toLowerCase()
    .replace(/^ieee\s+/, "")
    .replace(/\s+/g, "-");
  return `${society}-${roleName.slice("society_".length).replace(/_/g, "-")}`;
};

module.exports = { roleKey };
