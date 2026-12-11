# Database — Waypoint WMS

The application uses **MySQL 8.0** as its single system of record. The schema, seed loader and helper scripts in `database/mysql/` are the source of truth.

## Working implementation (MySQL 8.0)

| File | Purpose |
|------|---------|
| `mysql/schema.sql` | Working MySQL 8 schema: users, sessions, customers, suppliers, products, stock buckets, movement ledger, adjustments, quarantine actions, receipts, orders, allocations, pick tasks, shipments, positions, events, exceptions, notifications, reports, audit, settings and daily metrics |
| `mysql/start-mysql.ps1` | Starts a dedicated MySQL instance on `127.0.0.1:3307` and initialises its data directory if needed |
| `mysql/stop-mysql.ps1` | Stops the dedicated instance gracefully |
| `../server/setup.js` | Creates the `transitflow` database and application user (`npm run db:admin`) |
| `../server/seed.js` | Applies `mysql/schema.sql` and loads realistic seed data (`npm run db:seed`) |

### Dedicated development instance

The start script creates:

- Data directory: `%LOCALAPPDATA%\TransitFlow\mysql-data`
- Config: `%LOCALAPPDATA%\TransitFlow\my.ini`
- Error log: `%LOCALAPPDATA%\TransitFlow\mysql-error.log`
- Port: `3307`

It is separate from any existing MySQL installation, so the project does not touch your other databases.

### First-time setup

From the project root:

```powershell
npm run mysql:start
npm run db:admin
npm run db:seed
```

`db:admin` creates:

- Database: `transitflow`
- User: `transitflow`
- Password: the value of `MYSQL_PASSWORD` from `.env`
- Seeded demo users: the value of `SEED_PASSWORD` from `.env`

`db:seed` drops and recreates every Waypoint table, then loads:

- 6 users across all roles
- 13 products with opening stock buckets
- 5 customers
- 4 receipts in different states
- 8 outbound orders
- 4 shipments with routes, events, positions and exceptions
- reports, notifications, audit entries and 7 days of throughput metrics

### Connecting

```powershell
mysql --host=127.0.0.1 --port=3307 --user=transitflow -p transitflow
```

Enter the password from your local `.env` when prompted. The bundled MySQL instance is intended for local development only and is bound to `127.0.0.1`. Do not expose port 3307 outside the development machine.

### Resetting

```powershell
npm run db:seed
```

This is destructive: it drops and recreates the Waypoint tables.

### Using a different MySQL server

Set `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD` and `MYSQL_DATABASE` before running `npm run db:admin`, `npm run db:seed` and `npm start`. Apply `mysql/schema.sql` through `db:seed` (or the seed script) after the database and user exist.
