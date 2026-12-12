# Documentation images

These diagrams are rendered from the Mermaid sources in `src/` and are committed because they are part of the as-built documentation.

| Image | Source | Used in |
|---|---|---|
| `architecture.png` | `src/architecture.mmd` | `docs/03-software-architecture.md` and the README |
| `database-erd.png` | `src/database-erd.mmd` | `docs/05-database-design.md` |
| `inventory-flow.png` | `src/inventory-flow.mmd` | `docs/00-as-built.md` |
| `uml-class.png` | `src/uml-class.mmd` | `docs/04-uml-design.md` |
| `sequence-order-dispatch.png` | `src/sequence-order-dispatch.mmd` | `docs/04-uml-design.md` |

The PNGs are rendered at 2× resolution. Edit the `.mmd` source and re-render with a Mermaid renderer such as Kroki or Mermaid CLI. The presentation file stays local and is not part of this folder.

## Application screenshots

The [`screens/`](screens/) folder contains resized screenshots of the running application. They are used in the root README and show the current Waypoint theme and demo data.

| Image | View |
|---|---|
| `screens/dashboard.png` | Operations dashboard with shift metrics, stock health and alerts |
| `screens/inventory.png` | Inventory ledger with stock, allocation, expiry and row actions |
| `screens/landing.png` | Public landing page |
| `screens/mobile-dashboard.png` | Responsive dashboard at phone width |
