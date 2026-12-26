# 10 — Layer 6 · Hosting & Operations: Running What Was Built

> **Orientation.** *How a released product keeps running inside ShipYards: deployments, services, environments, health, logs, backups, incidents and rollback — and how operational facts feed back into the Yard.* **Built and verified today:** nothing in this layer for customers. The only health endpoint (`GET /api/health`) reports the platform's own status, not any customer application. Layer 6 has **no module codename** (open decision). **Planned:** services and environments, deployment records and promotions, rollback, health probes, logs/metrics, incidents as Deliverables, backups.
>
> Read after `docs/09-layer-5-slipway.md`. Product-level view: `docs/02-product.md` §5.7–§5.8. System rules: `docs/04-system.md` §3, §6. Original intent: `docs/reference/vision.md` §10, §12. Approach recorded in D9 (`platform/docs/ARCHITECTURE.md`) and P9: orchestrate established providers first, do not assume ShipYards must own the physical cloud.

## Contents

1. Purpose
2. Who and the job
3. Domain truths and invariants
4. What exists today
5. What does not exist today
6. Target shape
7. Quality bar and anti-goals
8. Boundaries and contracts
9. How we prove it
10. Open decisions
11. Tensions and risks

## 1. Purpose

Hosting is the layer where the Yard stops describing software and starts running it. Its job is a **connected operational layer that continues after the code is written**: releases go to environments through gates, the running service reports its health as recorded facts, and an incident becomes a Deliverable in the Yard that travels the same loop as any other work — evidence, a fix, a release, and a trace from the incident back to the commit that caused it.

## 2. Who and the job

- **A builder of hosting** — knows the objects, the truths that cannot be bent, the boundaries with Slipway and Keel, and the bar for a layer that will run customer production software.
- **A reviewer** — checks that nothing claims health that was not observed, that rollback is real, and that the platform's own `/api/health` is never presented as a customer's health.
- **A fresh agent** — learns what the founder should see about a deployed product, and how an incident links to releases, logs, agent runs and the task that fixes it.

## 3. Domain truths and invariants

### 3.1 Truths

- **A deployment is a link, not a status.** It connects organization, Yard, service, environment, the release/commit/artifact it runs, the approvals that allowed it, and timestamps. That chain is what makes an incident traceable to code and a release traceable to a Deliverable.
- **A deployment has a desired state and an observed state.** The desired state (what was asked for) is recorded when it is requested; the observed state (what the provider reports) is recorded when it is observed. The two are never merged into one field.
- **Health is an observation.** A health or probe result is a snapshot with a timestamp; a stale probe is stale, not still green.
- **An incident is a Deliverable.** Incidents use the same Contract, Stages, Verification Gate and Logbook as any other work item; logs, deployment links, commits and agent run ids are evidence attached to it. The operational loop feeds back into product planning and engineering work.
- **ShipYards owns the control plane first.** The workflow, configuration, visibility, policy, deployment history and integration logic are ours; the underlying compute and storage are supplied by providers until usage shows a reason to go deeper (P9, vision §10).
- **The platform's own health is not a customer's health.** `GET /api/health` reports the ShipYards server. It must never be described as, or shown as, the health of a deployed product.

### 3.2 Invariants

- **INV-HOST-1 — Deployments carry their full lineage.** Every deployment record names organization, Yard, service, environment, the artifact/commit/release it runs, the approvals or checks that allowed it, and timestamps. *A standing review rule.*
- **INV-HOST-2 — State transitions are server-enforced and logged.** A deployment, service or incident changes state only through its definition's allowed transitions, and each change writes its Logbook event in the same transaction, attributed to the actor (user, and agent slug when an agent acted). *Target* — the same pattern as Keel's lifecycle.
- **INV-HOST-3 — Promotion to production requires an approval.** An approved release may be promoted to staging or production; an unapproved one is refused with a clear code, and the refusal is not recorded as a state change. *Target.*
- **INV-HOST-4 — Observed health is recorded, never synthesized.** Health, probe, metric and log facts are observations from a provider or probe with `observedAt`; when a probe fails or the provider is unreachable the observed status says so — no fallback "healthy" default. *Target.*
- **INV-HOST-5 — Incidents are Deliverables.** An incident created from an operational alert or a human report is a Deliverable in its Yard with the same lifecycle and gate; its links to service, deployment, logs, agent runs and commits are stored as evidence or references, not as free text alone. *Target.*
- **INV-HOST-6 — Tenant isolation of runtime resources, secrets and logs.** One organization's services, secrets, environment values, logs and metrics are never readable by another; provider credentials live server-side only. *Target.*
- **INV-HOST-7 — Provider credentials and outbound calls follow the system rule.** Provider API calls use configured server-side credentials, fixed base URLs, timeouts, and happen outside any transaction. *Target* — pattern already proven by the GitHub client (`docs/09-layer-5-slipway.md` INV-SLIPWAY-5).
- **INV-HOST-8 — Rollback is a recorded deployment, not an undo.** Rolling back to a previous release creates a new deployment record that references the earlier artifact, with its actor, reason and approvals; history is never rewritten. *Target.*

## 4. What exists today

| Surface | What it is | Where | Status |
|---|---|---|---|
| `GET /api/health` | The **platform's own** liveness: `{status, name, version, uptimeSec, db:{ok, latencyMs}, ai:{configured, provider}, timestamp}`; `200` healthy, `503` degraded | Ops module, mounted at `/api` | `built · verified` — not customer hosting |
| `GET /api/v1/meta` | Platform name, version, `api: "v1"`, modules, capabilities (`ai`, `github.tokenConfigured`) | Ops module | `built · verified` — not customer hosting |

That is all. The hosting layer has no module, tables, routes, events, codename or configuration.

## 5. What does not exist today

- No services, environments, deployments, releases consumed from Slipway, or artifacts.
- No deployment pipeline, preview environments, promotion or approval for deployments.
- No health probes or health history for customer applications.
- No logs, metrics or traces for customer applications.
- No secrets or configuration management for runtime.
- No incident object, incident → Deliverable link, alerts or on-call routing.
- No rollback or redeploy.
- No backups, restore tests or recovery records.
- No domains, TLS, CDN, managed databases, object storage, serverless or scheduled execution.
- No domain/DNS records, no provider integration.
- No notifications of operational problems.

## 6. Target shape

### 6.1 Deployment workflow (vision §10)

| Step | Target | Status |
|---|---|---|
| 1. Connect a repository and select the application or service to deploy | Service object bound to a Slipway repository | `planned` |
| 2. Configure build settings, runtime, environment variables and secrets | Per-environment configuration and secrets (Slipway owns secrets; hosting owns runtime binding) | `planned` |
| 3. Create preview deployments for changes and review them before release | Preview environment per change, tied to branch/PR/Deliverable | `planned` |
| 4. Run build checks, tests, security checks and required approvals | Release gates; checks come from Slipway as Evidence; approvals go through Foundry's Approval Gate | `planned` |
| 5. Promote an approved build to staging or production | Promotion is an explicit action; production needs approval (INV-HOST-3); a Logbook event | `planned` |
| 6. Monitor application health, logs, errors, performance and resource usage | Observed snapshots with `observedAt`; provider first | `planned` |
| 7. Roll back or redeploy safely when a release causes problems | Roll-forward or roll-back = new deployment record referencing an earlier artifact (INV-HOST-8) | `planned` |

### 6.2 Hosting and infrastructure capabilities (vision §10)

| Capability | Product role | Status |
|---|---|---|
| Application and container hosting | Run web applications, APIs, workers and background services | `planned` |
| Managed databases | Provision and manage database services with backup and access controls | `planned` |
| Object and file storage | Store uploaded assets, generated files, backups and application data | `planned` |
| Domains and TLS | Connect custom domains; certificates and renewal workflows | `planned` |
| CDN and delivery | Improve content delivery and support global access | `planned` |
| Serverless and scheduled execution | Event-driven functions, scheduled tasks, short-lived workloads | `planned` |
| Preview and staging environments | Isolated environments to inspect changes before production | `planned` |
| Logs, metrics and traces | Make application behavior and failures visible | `planned` |
| Backups and recovery | Protect data; tested recovery and rollback procedures | `planned` |
| Secrets and configuration | Credentials and environment-specific settings managed securely | `planned` |
| Scaling and reliability | Resource limits, health checks, alerts and capacity controls | `planned` |

### 6.3 Do not assume ShipYards must own the physical cloud (vision §10; P9)

An early version could orchestrate established cloud providers and managed services through a unified control plane. ShipYards can own the workflow, configuration experience, visibility, policy, deployment history and integration logic while the underlying compute or storage is supplied by partners. Deeper proprietary infrastructure should be added only where it meaningfully improves reliability, developer experience, control or portability. The question of whether the first offering is a deployment-orchestration layer over external providers or a narrower managed hosting product is an explicit open decision (vision §18; `docs/01-aim.md` §10).

### 6.4 Operational lifecycle (vision §10, §12)

After launch, the Yard stays connected to the running service. The loop the layer must support:

```
alert or human report
  → Incident = Deliverable in the Yard (with service link, last deployment, logs, recent commits, agent run ids)
  → agent (or human) investigation recorded as an agent run → evidence on the incident
  → fix deliverable → build & test (Slipway) → review → release
  → deployment (new record) → probe health → incident closed with evidence
  → lessons feed back into product planning / new deliverables
```

An incident must link to the affected service, recent deployment, relevant commits, investigation task, agent run and final remediation (vision §12).

### 6.5 Conceptual objects (names are proposals, not settled)

Service · Environment · Deployment · Release (owned by Slipway) · Health probe / health snapshot · Log / metric query result (observations) · Incident (a Deliverable with a hosting `kind` or an incident-specific Deliverable) · Backup / restore record · Alert.

### 6.6 What the founder sees (vision §11)

**Whether the deployed product is healthy and what needs attention** — stated as an observed fact: last deployment and when, probe status and its timestamp, open incidents and their state. Never a green light without an observation behind it.

## 7. Quality bar and anti-goals

- **Running customer production software is a serious reliability obligation** (`docs/01-aim.md` §11). Mature providers first; clear service boundaries; tested backups and recovery.
- **No fake health, no silent redeploy, no silent state change.** Every action is an event; every observation is timestamped.
- **Rollback is tested or it does not exist.** A recovery procedure is claimed only after a restore test is recorded.
- **Portability** — export code, tasks, documentation, agent traces and deployment configuration (vision §18 open decision on export) must remain possible; records carry commit/artifact identity, not only vendor ids.
- **Anti-goals:** becoming a cloud provider prematurely; a dashboard of synthetic green checkmarks; treating the platform's `/api/health` as a customer signal; hidden auto-redeploys; uncontrolled cost; lock-in without an export path; ops features that bypass the Deliverable loop.

## 8. Boundaries and contracts

- **Hosting owns (target):** services, environments, deployments, health probes and snapshots, runtime logs/metrics/traces queries, incidents (or the incident view of a Deliverable), backups and recovery, rollback, alerts, runtime secrets binding.
- **Reads from other layers:** Slipway — releases, artifacts, commits, build/test evidence; Keel — Deliverables (for incidents and linked work), the Verification Gate; Evidence — observations that become evidence; Foundry — agent runs and approvals (production promotion approval); Logbook — events; Helm — organization, members, roles.
- **Evidence and events:** new evidence kinds (health snapshot, deployment observation, restore test) and new approval kinds (production promotion — possibly `deployment` or `status_transition` shaped) must be decided with Keel's gate rules (`docs/06-layer-2-keel.md` §11) and Foundry's approval kinds (`docs/08-layer-4-foundry.md` §12).
- **Codenames:** layer 6 has **no codename yet** — an open engineering convenience decision (`docs/03-vocabulary.md` §8, §13).
- **Config today:** `GITHUB_TOKEN`, `GEMINI_API_KEY`, `AI_PROVIDER` — no hosting provider credentials exist. New provider credentials follow `config.ts` and are never exposed to clients (`GET /api/v1/meta` reports only booleans of what is configured).

## 9. How we prove it

- **Today:** nothing to prove in this layer; the ops routes are covered by `spine.test.ts` (`/api/health`, `/api/v1/meta`).
- **For hosting, the proof recipe by slice:**
  - **Fake-provider tests** for every provider call: deploy, read status, read logs, rollback, probe — success and every failure path (unauthorized, rate-limited, timeout, provider error, missing resource).
  - **State machine tests:** every allowed and refused transition of a deployment/incident; a refused promotion is not recorded as a change; every transition writes its event in the same transaction.
  - **Failure-path tests:** provider unreachable → observed status says so, nothing turns green; a failed deploy leaves the previous deployment state intact and recorded.
  - **Rollback test:** rollback creates a new deployment record that references the earlier artifact; history is unchanged.
  - **Backup-restore test:** an actual restore is performed and its record is the proof a table row cannot fake.
  - **Isolation test:** org A cannot read org B's services, logs, secrets or metrics through any route.
  - **Secrets leak test:** provider credentials and env values never appear in logs, events, evidence or error bodies.
  - **Real-provider smoke test** against the chosen provider on a non-production test service, recorded as an owner checkpoint.
  - **Browser walkthrough** at the owner checkpoint for what the founder sees.
- **Not verified:** everything in this layer — nothing exists to verify.

## 10. Open decisions

The register is `docs/17-decisions.md`. None may be assumed by a builder:

- **Orchestration layer vs narrower managed hosting product** for the first offering (vision §18; `docs/01-aim.md` §10).
- **Layer 6 codename** (engineering only).
- **First providers / first workload class** — e.g. static + web service + API first; which cloud(s); whether a database is offered in the first slice.
- **Where "services" live in the model** — per Yard, per organization, or both; whether a Service is a new object or derived from linked repositories.
- **Secrets ownership** — Slipway manages secrets and hosting binds them at runtime, or hosting owns runtime secrets itself.
- **Health and metrics source** — provider-native probes only, ShipYards probes, or both; probe intervals; staleness rules; retention.
- **Alerting and notification channels** — in-app only first, email/webhook later; who receives alerts; escalation.
- **Incident model** — an incident as a Deliverable with `kind = "incident"` or a separate object that links to a Deliverable; who can open an incident; severity; closure requires evidence.
- **Approvals for deployment** — production promotion uses the existing Approval Gate (new approval kind `deployment_promotion`?) or `status_transition`; who may approve; whether staging also requires approval.
- **Backup and recovery obligations** — what is backed up, frequency, retention, RPO/RTO targets, restore tests cadence.
- **Export format** — how deployment configuration, logs and traces leave if a customer leaves (vision §18).
- **Data retention and privacy** — how long logs and metrics are kept; per-tenant deletion.
- **Uptime and service boundaries** — what ShipYards commits to (draft SLAs), what providers carry.
- **Cost model** — who pays the provider; how resource usage is shown to the founder without becoming a score.

## 11. Tensions and risks

| Tension | Risk | Response |
|---|---|---|
| Running customer production software | An outage is the customer's downtime, not a feature bug | Mature providers first; clear service boundaries; tested backups; rollback that is proven (P9) |
| Control plane vs provider dependence | Provider outage or API change breaks deploys or health views | Observed-state honesty (INV-HOST-4); record provider errors; design for provider swap; export |
| Secrets and runtime access | Deploy credentials leak into logs, events or evidence | INV-HOST-6/7; secrets leak tests; credentials server-side only |
| Health without noise | Fake greens or alert floods | Observations with `observedAt`; staleness rules (open); proportional alerts |
| Incident volume | Every alert becomes a Deliverable and drowns the Yard | Dedup at the alert layer; incidents only when actionable; severity rules (open) |
| Cost | Cloud spend grows quietly | Resource limits and usage views; cost model open decision |
| Lock-in vs portability | Hosting is sticky and customers fear it | Export configuration and records; commit/artifact identity carried everywhere |
| Scope creep | Hosting becomes a cloud provider before the loop works | P9: own the workflow, not the physical cloud, until usage proves the need |
| Trust | The founder cannot verify a green checkmark | Show the observation behind every claim; link incident → deployment → commit → Deliverable → agent run → fix → release |
| Platform vs customer health | Confusion between `/api/health` and customer health | Explicit wording everywhere; separate concepts in UI and docs |
