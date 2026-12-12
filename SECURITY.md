# Security policy

## Supported versions

Waypoint WMS is a course project. Security fixes are applied to the current `main` branch and the latest 2.x release.

| Version | Supported |
|---|---|
| 2.x | Yes |
| 1.x | No |

## Reporting a vulnerability

Please do not open a public issue containing exploit details, credentials or personal data.

Report the problem privately to the project maintainer through GitHub ([@Sangamp57](https://github.com/Sangamp57)) or to the course team. Include:

- the affected route, screen or component;
- the steps needed to reproduce the issue;
- the expected and observed behaviour;
- the possible impact;
- any suggested fix, if known.

This is an educational project, so there is no commercial response-time guarantee. Reports will still be reviewed and acknowledged as soon as practical.

## Security model

- Passwords are hashed with `scrypt`; plaintext passwords are never stored.
- Authentication uses random server-side session tokens. Only a token hash is stored in the `sessions` table.
- Sensitive routes enforce permission checks on the server, not only in the browser interface.
- SQL values are passed through parameterised queries; dynamic identifiers are allow-listed.
- Stock changes use explicit transactions, row locks and an append-only movement ledger.
- Login attempts are rate-limited, and sensitive actions are written to the audit log.
- Uploaded proof-of-delivery files are type- and size-checked before being stored under `server/uploads/`.
- `.env` files, database dumps, local certificates, uploads and runtime data are excluded from version control.

## Deployment notes

- Replace the seeded demo password before exposing the application to anyone outside the course environment.
- Set a unique `MYSQL_PASSWORD` and `SEED_PASSWORD` in `.env`; do not reuse a personal or production password.
- Keep MySQL bound to the local machine unless a firewall and TLS are in place.
- Use the optional HTTPS setup when camera scanning, device GPS or PWA installation is required.
- Do not commit database dumps or copies of the live MySQL data directory.
- Take backups separately and store them outside the project folder.

## Known limitations

Waypoint is a demonstration system and has not been hardened for public production use. The course release does not include an external penetration test, a bug bounty programme, multi-factor authentication for every role, or a production secrets manager. Carrier and GPS integrations are simulated. Review the [as-built note](docs/00-as-built.md) before adapting the project for a real warehouse.
