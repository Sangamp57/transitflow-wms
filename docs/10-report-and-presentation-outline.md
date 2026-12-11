# 10. Final Report and Presentation Outline

This document turns the design package into the two remaining course deliverables: the final report and the PowerPoint presentation.

---

## 10.1 Final report structure

| Chapter | Title | Content | Source material | Suggested pages |
|---------|-------|---------|-----------------|-----------------|
| — | Title page, abstract, acknowledgements, table of contents | Project identity, team, supervisor, summary | This package | 3 |
| 1 | Introduction | Background, problem statement, objectives, scope, stakeholders | `01-project-proposal.md` | 3–4 |
| 2 | Requirements analysis | Methodology, actors, functional requirements, non-functional requirements, business rules | `02-srs.md` | 8–10 |
| 3 | Software architecture | Architectural drivers, style selection, C4 views, modules, cross-cutting concerns, ADRs | `03-software-architecture.md` | 8–10 |
| 4 | UML design | Use case, class, sequence, activity, state, component, package, deployment | `04-uml-design.md` | 10–12 |
| 5 | Database design | ERD, data dictionary, constraints, indexing, transactions, reporting views | `05-database-design.md` | 7–9 |
| 6 | API and integration design | Conventions, endpoint catalogue, examples, webhooks, idempotency, security | `06-api-design.md` | 6–8 |
| 7 | UI/UX design | Personas, information architecture, wireframes, design system, accessibility | `07-ui-ux-design.md` | 6–8 |
| 8 | Implementation | Stack, module implementation, key code excerpts, screenshots | `server/` + `webapp/` | 8–12 |
| 9 | Testing and results | Strategy, test cases, execution evidence, performance/security results, defects | `08-test-plan.md` + evidence | 7–9 |
| 10 | Discussion | Trade-offs, limitations, lessons learned, what would change at scale | Architecture + results | 2–3 |
| 11 | Conclusion and future work | Requirements met, contributions, roadmap (multi-warehouse, analytics, mobile) | All | 2 |
| — | References | IEEE 830, ISO 29148, C4 model, Express/MySQL docs, carrier API docs | — | 1–2 |
| — | Appendices | SRS traceability matrix, API samples, schema, test logs, user guide | `09-...`, `database/` | 10+ |

### Formatting checklist

- Consistent heading numbering and figure/table captions.
- Every diagram referenced in the text and listed in a figure index.
- Requirements IDs used consistently across chapters.
- Screenshots annotated with the screen ID (S-01, S-02, …).
- Test evidence linked to test IDs (TC-…, E2E-…).
- Page limit: follow the course rubric; trim appendices first, not analysis.

---

## 10.2 Presentation structure (delivered deck: 18 slides)

> The delivered presentation gives a **brief overview of the whole project**, then focuses on **Group G4's Inventory Management** section in detail. It includes a team slide, inventory stock-flow figure, receipts-to-bucket flow, FEFO allocation, controls, health/KPIs, UI/API, evidence and a short demo path. Every slide has speaker notes.

| Slide | Title | Key message | Visual |
|-------|-------|-------------|--------|
| 1 | Title | Waypoint WMS — course project | Logo, names, course |
| 2 | The problem | Paper/spreadsheet operations lose stock and visibility | Photo/illustration + 3 pain points |
| 3 | Objectives and scope | Digitise the transit warehouse end to end | 7 objectives, in/out of scope |
| 4 | Users and modules | Six business modules, six roles plus the carrier system | Module map (slide 4 image redrawn) |
| 5 | Requirements | 65 requirements (49 must-have) and measurable NFRs | SRS highlights |
| 6 | Architecture | Modular monolith + clean layers | C4 container diagram |
| 7 | Why this architecture | Correctness, traceability, simplicity, evolution | Trade-off table + ADR highlights |
| 8 | Stock integrity model | Ledger + row locks + constraints + audit | Receive/put-away sequence |
| 9 | Use cases | Actor-to-module coverage | Use case overview |
| 10 | Domain model | Core classes and relationships | Class diagram (core) |
| 11 | Database design | 40+ tables, domain ERDs, views | ERD overview |
| 12 | Key workflows | Receiving and dispatch end to end | Two sequence/activity diagrams |
| 13 | Tracking and exceptions | Signed webhooks, timeline, POD | Webhook sequence + timeline screenshot |
| 14 | UI design | Scanner-first, role-based, accessible | 2–3 wireframes/screenshots |
| 15 | Demonstration | Live or recorded walkthrough of the running app (`http://localhost:3000`) | E2E-01, E2E-02 |
| 16 | Testing | Coverage, concurrency, performance, security | Metrics table + k6/ZAP summary |
| 17 | Conclusion and future work | Requirements met; next steps | Roadmap slide |
| 18 | Q&A | — | Contact/thank-you |

### Walkthrough script (8–10 minutes)

1. **Login as inbound clerk** → show role-specific navigation (30 s).
2. **Register a consignment** with two products (1 min).
3. **Create and receive a receipt**; scan a product, record damage, pass QC (2 min).
4. **Confirm put-away**; show the suggested location and live inventory (1.5 min).
5. **Switch to outbound clerk** → create an order, allocate, show shortage/available quantities (1.5 min).
6. **Pick, pack, dispatch**; show the shipment and tracking number (2 min).
7. **Send a signed webhook** (or use the simulator) → show the timeline and delivered status (1 min).
8. **Manager dashboard/report** → daily operations totals reconcile with the seeded dataset (1 min).
9. **Audit log** → show the trace of the whole flow (30 s).

If the live carrier API is unavailable, use the included simulator or add a manual tracking event; explain that the app separates carrier updates from the stock transaction.

---

## 10.3 Viva / defence preparation

### Likely questions and concise answers

| Question | Answer outline |
|----------|----------------|
| Why a modular monolith instead of microservices? | Stock transactions need ACID; a small team cannot operate 7 services; explicit route/service boundaries preserve the option to extract later. |
| How do you prevent overselling? | Row locks on stock buckets, allocation checks against available quantity, database constraints and rejected invalid deltas. |
| What happens if the carrier API is down? | Dispatch still commits and creates the shipment; tracking can be updated manually and notification failures are logged. |
| How is the stock ledger protected? | Application writes append movement rows; corrections are new movements; sensitive actions also write an audit row. |
| How do you handle two clerks updating the same record? | Stock changes lock the relevant buckets with `SELECT ... FOR UPDATE` inside a transaction; invalid or stale operations are rejected. |
| Why MySQL? | ACID transactions, foreign keys, row locks, wide hosting support and a simple local development path. |
| How is RBAC enforced? | The server stores a session and checks permissions on every sensitive route; the UI hides actions but the API is authoritative. |
| How do reports avoid slowing operations? | Indexed queries, pagination, in-app reports and CSV exports; a read replica is future work. |
| What is the outbox pattern? | A future option for guaranteed event publication. The current app publishes notifications after commit through the SSE layer. |
| How would you support multiple warehouses? | Schema already has `warehouse_id`; add row-level scoping, warehouse switcher, and transfer workflows. |
| What was the hardest trade-off? | Correctness vs. simplicity: choosing a single database and modular monolith over distributed services. |
| What would you do with two more months? | Multi-warehouse, customer tracking portal, analytics, mobile scanning, carrier integrations, read replica. |

### Evidence to have open during the defence

- Architecture and UML PDF.
- Database ERD and schema.
- Working full-stack application with seeded data.
- Postman/Bruno collection or webhook simulator.
- Test dashboard/screenshots.
- This traceability matrix.

---

## 10.4 Submission checklist

- [ ] Proposal
- [ ] SRS
- [ ] Architecture document with diagrams
- [ ] UML diagrams (all required types)
- [ ] Database design + executable schema + seed
- [ ] API documentation
- [ ] UI/UX design and wireframes
- [x] Working full-stack application (`server/` + `webapp/`)
- [x] Backend API integration and end-to-end smoke test evidence
- [x] Final report (PDF/DOCX)
- [x] PowerPoint presentation
- [x] Walkthrough script
- [ ] Backup recording
- [ ] Source code repository with README
- [ ] Traceability matrix
- [ ] Team contribution statement (if required)

---

## 10.5 Grading-rubric alignment

| Typical criterion | Where this package provides evidence |
|-------------------|--------------------------------------|
| Problem analysis and requirements | Proposal, SRS, use cases, acceptance criteria |
| Software architecture and design | C4 views, module design, ADRs, patterns, quality scenarios |
| UML modelling | Use case, class, sequence, activity, state, component, package, deployment diagrams |
| Database design | ERDs, normalisation, constraints, indexes, transactions, views |
| Implementation | Reference architecture, API contract, schema, prototype plan |
| Testing | Strategy, 60+ test cases, E2E scenarios, NFR tests, defect process |
| Documentation quality | Consistent IDs, cross-links, traceability, decision records |
| Presentation and demo | Slide outline, demo script, viva questions |
