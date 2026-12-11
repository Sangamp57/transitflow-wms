"use strict";

/* Waypoint WMS — creates the MySQL database and application user.
 * Run: npm run db:admin   (requires the dedicated MySQL instance on port 3307)
 *
 * The admin connection uses MYSQL_ADMIN_USER / MYSQL_ADMIN_PASSWORD. For the
 * bundled development instance those default to root with no password.
 */

const mysql = require("mysql2/promise");
const config = require("./config");

function safeIdentifier(value, label) {
  if (!/^[A-Za-z0-9_]+$/.test(value)) {
    throw new Error(`${label} may only contain letters, numbers and underscores.`);
  }
  return value;
}

async function main() {
  const database = safeIdentifier(config.db.database, "MYSQL_DATABASE");
  const user = safeIdentifier(config.db.user, "MYSQL_USER");
  const adminUser = process.env.MYSQL_ADMIN_USER || "root";
  const adminPassword = process.env.MYSQL_ADMIN_PASSWORD || "";

  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: adminUser,
    password: adminPassword,
    multipleStatements: true,
    allowPublicKeyRetrieval: true
  });

  try {
    console.log(`Creating database ${database} on ${config.db.host}:${config.db.port}…`);
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${database}\`
       CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );

    const password = connection.escape(config.db.password);
    for (const host of ["127.0.0.1", "localhost"]) {
      await connection.query(`CREATE USER IF NOT EXISTS '${user}'@'${host}' IDENTIFIED BY ${password}`);
      await connection.query(`ALTER USER '${user}'@'${host}' IDENTIFIED BY ${password}`);
      await connection.query(`GRANT ALL PRIVILEGES ON \`${database}\`.* TO '${user}'@'${host}'`);
    }
    await connection.query("FLUSH PRIVILEGES");
    console.log(`Application user '${user}' can access '${database}'.`);
    console.log("Next: npm run db:seed");
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error("Database setup failed:", error.message);
  process.exitCode = 1;
});
