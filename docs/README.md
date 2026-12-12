# Waypoint documentation

This folder contains the design, implementation and evaluation material for Waypoint WMS. The root [README](../README.md) covers installation, demo accounts and everyday usage.

## Document map

| Document | What it covers |
|---|---|
| [00-as-built.md](00-as-built.md) | The delivered stack, runtime shape and the differences from the original reference architecture |
| [01-project-proposal.md](01-project-proposal.md) | Problem statement, scope, stakeholders and planned approach |
| [02-srs.md](02-srs.md) | Functional and non-functional requirements with acceptance criteria |
| [03-software-architecture.md](03-software-architecture.md) | C4 views, quality attributes, deployment and architecture decisions |
| [04-uml-design.md](04-uml-design.md) | Use cases, class model and sequence diagrams |
| [05-database-design.md](05-database-design.md) | Entity-relationship model, table design and data rules |
| [06-api-design.md](06-api-design.md) | REST conventions, endpoint catalogue and request/response examples |
| [07-ui-ux-design.md](07-ui-ux-design.md) | Screen structure, navigation, responsive behaviour and accessibility notes |
| [08-test-plan.md](08-test-plan.md) | Test strategy, cases, environments and evidence |
| [09-traceability-matrix.md](09-traceability-matrix.md) | Requirement-to-design-to-test traceability |
| [images/](images/) | Mermaid diagram sources and rendered PNG exports |
| [waypoint.http](waypoint.http) | Ready-to-run API request examples for local testing |

## Suggested reading paths

**Quick review:** root README → [00-as-built.md](00-as-built.md) → [03-software-architecture.md](03-software-architecture.md) → [04-uml-design.md](04-uml-design.md) → [05-database-design.md](05-database-design.md).

**Requirements review:** [01-project-proposal.md](01-project-proposal.md) → [02-srs.md](02-srs.md) → [09-traceability-matrix.md](09-traceability-matrix.md).

**Implementation review:** [03-software-architecture.md](03-software-architecture.md) → [04-uml-design.md](04-uml-design.md) → [05-database-design.md](05-database-design.md) → [06-api-design.md](06-api-design.md) → [07-ui-ux-design.md](07-ui-ux-design.md).

**Evaluation review:** [00-as-built.md](00-as-built.md) → [08-test-plan.md](08-test-plan.md) → [09-traceability-matrix.md](09-traceability-matrix.md).

## Project policies

- [Security policy](../SECURITY.md)
- [Changelog](../CHANGELOG.md)
- [MIT licence](../LICENSE)

## Diagrams and screenshots

The [image catalog](images/README.md) lists every committed diagram, its Mermaid source and where it is used. Application screenshots are stored in [images/screens/](images/screens/) and shown in the root README.

Presentation material is maintained separately and is not part of this repository.
