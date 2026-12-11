# Documentation images

These diagrams are rendered from the Mermaid sources in `src/` and are committed because they are part of the as-built documentation. They intentionally cover the system architecture, database model and inventory flow only — not the full UML or sequence diagram set, which stays local.

| Image | Source | Used in |
|---|---|---|
| `architecture.png` | `src/architecture.mmd` | `docs/03-software-architecture.md` and the README |
| `database-erd.png` | `src/database-erd.mmd` | `docs/05-database-design.md` |
| `inventory-flow.png` | `src/inventory-flow.mmd` | `docs/00-as-built.md` |

The PNGs are rendered at 2× resolution. Edit the `.mmd` source and re-render with a Mermaid renderer such as Kroki or Mermaid CLI.
