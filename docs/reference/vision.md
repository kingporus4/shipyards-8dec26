> **Reference copy — not a working document.**
> Faithful Markdown conversion of the product vision, `ShipYard_Product_Vision_and_Architecture.docx` (received 2026-12-26): product vision, users, workflows, modules, architecture, operating principles, roadmap and open product decisions. Every word is unchanged and in the original order — only heading, list and table formatting was applied (verified word-for-word against the source: 6,395 tokens, identical).
>
> This is the product intent in its original voice. Where it differs from what has been built, the layer docs, `docs/16-roadmap.md` and the code are the truth about the software. Spelling: the original writes "ShipYard" (singular); the platform's canonical spelling is "ShipYards" (plural) — see `docs/03-vocabulary.md`. The original's "Task" corresponds to today's **Deliverable**.

---

*PRODUCT VISION / CONCEPT & SYSTEM ARCHITECTURE*

# ShipYard

**The infrastructure for creating, building, and operating the next generation of software companies.**

> **The central idea**
>
> ShipYard is a connected environment where founders, AI-assisted developers, specialist AI agents, and software infrastructure work together. A company should be able to move from an idea to a working, deployed, maintained product without stitching together a disconnected collection of tools.

A product document consolidating the ideas discussed so far.

*Scope: product vision, users, workflows, modules, architecture, operating principles, roadmap and open product decisions. Commercial projections and financial discussions are intentionally excluded.*

## Contents

- 1. Executive overview
- 2. The problem ShipYard is built to solve
- 3. Product thesis and intended outcome
- 4. Users and their jobs-to-be-done
- 5. The ShipYard platform architecture
- 6. The Yard: the core collaborative workspace
- 7. Human talent: discovery, proof and hiring
- 8. Specialized AI workforce and agent ecosystem
- 9. Development environments and software creation
- 10. Deployment, hosting and operations
- 11. The end-to-end company journey
- 12. Shared data, identity, permissions and governance
- 13. Integrations and ecosystem strategy
- 14. Product principles and differentiation
- 15. Product roadmap and sequencing
- 16. Success measures
- 17. Risks, constraints and design responses
- 18. Open product decisions
- 19. Product glossary

*This document describes the intended product direction. It distinguishes the core vision from capabilities that would need to be validated, designed and built.*

## 1. Executive overview

ShipYard is envisioned as an integrated platform for the creation and operation of software companies. It combines people, collaborative workspaces, AI-assisted development, specialized agents, and deployment and operating infrastructure in one connected environment.

The idea began with a practical founder problem: having a product idea is not the same as having the people, technical execution capacity, tools and infrastructure needed to turn it into a reliable product. Traditional software teams can be expensive and difficult for an early founder to assemble. At the same time, AI-assisted development is expanding who can build software and how quickly individuals and small teams can work.

ShipYard responds to that shift by organizing the entire production process. It is not intended to be only a freelance marketplace, an AI coding tool, a project-management application, or a hosting provider. Those are components of a larger system.

> **Product definition**
>
> ShipYard is an AI-native software company operating environment: a place where people discover collaborators, form teams, build together, use specialized AI workers, deploy applications, and continue operating those applications.

### The five connected capabilities

| Capability | What it enables |
|---|---|
| Discover people | Find AI-assisted developers and other contributors through evidence of real work, not only resumes or credentials. |
| Organize work | Create a persistent Yard for a company or project, with shared context, roles, tasks, code and supervision. |
| Execute with AI | Use specialized agents for engineering and operational tasks, with appropriate permissions and human oversight. |
| Build software | Connect repositories, development environments, branches, tests, reviews and project documentation. |
| Run software | Deploy, host, monitor, secure, maintain and improve applications from the same company environment. |

### What makes the concept different

The central product bet is integration. If the project brief, people, source code, tasks, agent context, deployment environments and operational history share a common workspace, ShipYard can reduce the coordination gaps that appear when a founder assembles separate tools. The platform should make work easier to create, inspect, transfer and maintain—not merely place many features in one dashboard.

## 2. The problem ShipYard is built to solve

### The founder-side problem

- A founder may understand a customer problem but lack the technical team needed to turn the idea into software.
- Hiring is difficult when the founder cannot confidently evaluate a developer from a resume, degree or short interview alone.
- Freelance marketplaces can help find people, but the actual work then moves into separate repositories, chat tools, issue trackers, cloud accounts and deployment systems.
- Small companies often need specific engineering capabilities—security review, testing, monitoring or maintenance—without needing a full-time specialist for every function.
- The founder may have visibility into tasks but not into the quality, safety or operational health of the software being produced.

### The developer-side problem

- Capable AI-assisted builders may have strong project evidence but lack conventional credentials or employment histories that hiring systems use as filters.
- A builder may need teammates, review, project context and a clear way to demonstrate what they personally contributed.
- AI tools are often fragmented. The builder must repeatedly move context between an editor, repository, project tracker, model interface and deployment provider.
- A contributor can complete a task but still struggle to hand over maintainable code, documentation and operational knowledge.

### The system-level problem

The tools required to create and operate software are distributed across many products. A team may use one service for discovery, another for hiring, another for collaboration, one or more coding tools, separate AI agents, a source-control provider, cloud hosting, observability and security products. The gaps between them create repeated setup, fragmented context, unclear ownership and weak continuity.

> **The opportunity**
>
> Make the software-production lifecycle feel like one continuous environment—from finding the right contributors to maintaining the deployed product—while still integrating with external tools and allowing customers to retain control of their code and data.

## 3. Product thesis and intended outcome

### The thesis

AI will allow more people and smaller teams to participate in software creation. The most capable builders will not necessarily be those with the most traditional credentials; they will be people who can define problems, direct AI effectively, reason about architecture, validate outputs, debug failures and maintain what they ship. Companies will increasingly combine human judgment with specialized AI execution.

ShipYard aims to provide the infrastructure around that new way of working. It should let a founder assemble the right mix of people and agents, give them a shared working environment, supervise quality and move the product into production without losing continuity.

### The intended user outcome

> **From idea to operation**
>
> A founder creates a company workspace, describes the product, brings in verified contributors, assigns work in a Yard, connects repositories and AI agents, reviews implementation and quality, deploys the application, and continues to monitor and maintain it from the same environment.

### What ShipYard is—and is not

| ShipYard is intended to be | It is not intended to be |
|---|---|
| A connected software-company creation and operating environment. | Only a listing site for freelance developers. |
| A place where human contributors and AI agents collaborate. | A claim that AI can replace every specialist or engineering role. |
| A shared system for project context, execution, quality and operations. | A superficial dashboard that merely links unrelated tools. |
| An infrastructure layer that can orchestrate external providers and later add deeper capabilities. | A requirement to own data centres or rebuild every infrastructure primitive from day one. |
| A platform that measures outcomes, quality and reliability. | A system that treats lines of code, hours online or token consumption as proof of productivity. |

## 4. Users and their jobs-to-be-done

| User | What they need to accomplish | ShipYard should provide |
|---|---|---|
| Founder / company operator | Turn an idea into a product and coordinate the people and systems involved. | Company workspace, project brief, talent discovery, Yard, agent controls, deployment and operating overview. |
| AI-assisted developer / builder | Show capability, find meaningful work and contribute effectively. | Evidence-led profile, verified project history, collaboration tools, task context, Git integration and contribution record. |
| Technical lead / supervisor | Guide execution, review quality and manage risk. | Task assignment, code review, test status, permission controls, agent approvals, change history and quality signals. |
| Specialist / consultant | Contribute expertise to a defined part of a product. | Scoped access, relevant documentation, task ownership, review workflow and clear handoff. |
| Agent creator / provider | Publish an agent that performs a useful, bounded capability. | Agent listing, capability description, integrations, permissions manifest, evaluation evidence and version management. |
| Business using software | Keep applications secure, reliable and useful after launch. | Monitoring, incident context, backups, maintenance agents, deployment history and operational controls. |

### The founder is the coordinating user

The founder should not need to understand every implementation detail to supervise the company. They should be able to see what is being built, who or what is responsible, what has passed review, what is blocked, which changes need approval, and whether the running product is healthy. Technical users should still have access to the detail needed to make sound engineering decisions.

### The developer is not just a profile

A developer on ShipYard should be represented through evidence and work history: projects, repositories, concrete contributions, technical decisions, tests, deployments, maintenance and peer feedback. AI usage should not automatically reduce credibility. The important signal is whether the person can direct, evaluate and take responsibility for the resulting work.

## 5. The ShipYard platform architecture

The platform can be understood as a set of connected layers. They should share identity, project context, permissions, events and activity history so work can move between them without repeatedly starting from zero.

| Layer | Primary responsibility | Core objects |
|---|---|---|
| 1. Identity and talent | Represent companies and contributors; establish evidence, skills and trust. | Organization, member, profile, portfolio item, verified contribution, reputation signal. |
| 2. Project and planning | Translate a business idea into a product brief, scope and work plan. | Product, project, requirement, milestone, task, dependency, decision. |
| 3. Yard collaboration | Coordinate people, agents, code and decisions in a persistent workspace. | Yard, team, role, task, thread, document, review, activity event. |
| 4. AI development and agent runtime | Give agents bounded tools and context to perform engineering work. | Agent, skill, run, tool, context package, approval, execution log. |
| 5. Build and delivery | Connect source code, environments, builds, tests and releases. | Repository, branch, pull request, build, test run, artifact, deployment. |
| 6. Hosting and operations | Run applications and manage reliability, security and maintenance. | Service, environment, database, secret, metric, incident, backup, rollback. |

### A persistent company workspace

The proposed experience is that each startup or product receives a persistent digital workspace. This workspace is the organizational home for its people, projects, repositories, agents, environments, documentation and operating history. A founder can invite collaborators into the relevant Yard rather than distributing context through disconnected messages and accounts.

### A connected system, not a closed system

ShipYard should integrate with external source-control, model, cloud, communication, identity and monitoring services. Customers should be able to use existing infrastructure where it makes sense. The platform’s value should come from orchestration, shared context, governance and workflow—not from making it impossible to leave.

## 6. The Yard: the core collaborative workspace

A Yard is the central workspace in which a project or product team works. The name reflects the idea of a shared place where contributors bring their skills, tools and work together to build something. A company may have one Yard for its product or multiple Yards for separate products, teams or major workstreams.

### What a Yard contains

- Project overview: product purpose, current priorities, scope, milestones, status and important decisions.
- People and roles: founder, administrator, supervisor, developer, specialist, reviewer and guest access.
- Work management: tasks, issues, dependencies, owners, acceptance criteria, blockers and review states.
- Source-code context: connected repositories, branches, pull requests, commit history and code review links or embedded views.
- Shared knowledge: requirements, architecture notes, product decisions, API documentation, runbooks and handover notes.
- AI workforce: installed agents, active runs, assigned tasks, allowed tools, approvals and execution history.
- Resource controls: per-person or per-agent token and compute allocations, usage visibility, limits and approval requests.
- Quality and delivery: test results, build status, review status, deployment state and unresolved issues.

### Collaboration model

A founder creates a Yard and invites contributors. Each person receives access appropriate to their role. Work is organized into tasks with clear outcomes and acceptance criteria. Contributors can work in parallel while shared project context keeps their implementation aligned. Supervisors review changes and can see which tasks are complete, blocked, awaiting review or dependent on another task.

### Token and compute allocation

The user specifically described a model in which a founder or supervisor can allocate tokens or AI-compute capacity to individual contributors. In the product, this should be treated as a resource-governance capability rather than a measure of work quality. A contributor or agent can request additional capacity; a supervisor can set limits, approve exceptions and inspect usage by project, task or agent.

### Supervisor visibility

Supervisors should be able to assess progress and quality without relying on superficial activity counters. Useful signals include accepted task outcomes, review findings, test coverage and pass rates, unresolved defects, dependency health, security findings, deployment outcomes and whether work meets its acceptance criteria.

### What should not be measured as productivity

- Lines of code written: more code can mean unnecessary complexity.
- Tokens consumed: high usage may indicate difficult work, inefficient prompting or an unproductive agent run.
- Time online or keystrokes: these are weak proxies for contribution and can encourage performative activity.
- Number of commits alone: commit volume does not establish correctness, maintainability or user value.

> **Yard design principle**
>
> The Yard should make collaboration inspectable, not make people feel watched. Measure the quality and completion of work, preserve a useful audit trail, and keep monitoring proportional to the project and role.

## 7. Human talent: discovery, proof and hiring

### The marketplace premise

ShipYard should help founders find AI-assisted developers and other contributors who can demonstrate that they build useful software. The platform should not assume that a conventional degree or employer brand is the best proxy for ability. At the same time, it must not treat an attractive portfolio or public GitHub profile as sufficient proof on its own.

### Developer identity and portfolio

- Profile: skills, domains, preferred work, tools and collaboration preferences.
- Project portfolio: applications, demos, repositories, documentation and deployment links where available.
- Contribution evidence: commits, pull requests, issues, code ownership evidence and project-specific responsibilities.
- Execution story: the problem addressed, the developer’s role, technical decisions, AI tools used and what they personally validated.
- Quality evidence: tests, documentation, security practices, performance and maintenance history where available.
- References and feedback: structured feedback from people who have worked with the contributor, with safeguards against abuse.

### How verification could work

1. Connect a source-control account with explicit permission and verify repository ownership or contribution access.

2. Let the developer select projects and explain their role. Do not infer ownership from repository visibility alone.

3. Inspect contribution evidence such as pull requests, commits, releases, tests and project history.

4. Where appropriate, request a practical work sample or structured task relevant to the role.

5. Allow a project owner or collaborator to confirm the contributor’s responsibilities, while clearly labeling the source and confidence of each signal.

### Evaluate AI-era capability fairly

AI-assisted development is a defining part of the marketplace, not a reason to disqualify someone. Evaluation should focus on problem-solving, specification quality, context management, architecture, debugging, critical review of AI outputs, testing, security awareness and the ability to maintain the result. A developer should be able to explain what the AI produced, what they changed and how they established that the result works.

### Hiring workflow

1. Founder describes the product, work package, required outcomes, constraints and relevant skills.

2. ShipYard recommends contributors using capability evidence, project relevance, availability and collaboration signals.

3. Founder reviews portfolios and evidence, then shortlists or invites candidates to a discussion or work sample.

4. The parties agree on scope, responsibilities, acceptance criteria, access and communication expectations.

5. The founder adds the selected contributor to the appropriate Yard with the minimum access needed.

6. The completed work becomes part of the project’s documented history, subject to the contributor’s privacy and the company’s permissions.

### Trust and abuse prevention

- Clearly distinguish verified facts from self-reported claims.
- Detect copied portfolios, fabricated project ownership and misleading contribution claims.
- Provide a dispute and correction process for inaccurate reviews or evidence.
- Avoid ranking contributors solely by popularity, follower counts or raw activity.
- Make profile visibility and connected-account permissions configurable.
## 8. Specialized AI workforce and agent ecosystem

The agent layer is intended to let companies add specific engineering and operational capabilities without having to assemble a full department for every specialized responsibility. Agents should be treated as workers with defined capabilities, context, permissions, execution records and review requirements—not as unconstrained chatbots.

### Specialized agent roles discussed

| Agent type | Potential responsibilities | Typical guardrail |
|---|---|---|
| Security engineer | Review code and dependencies, identify vulnerabilities, explain risk and propose fixes. | No production changes without review; findings should cite affected files and evidence. |
| Frontend engineer | Implement interface components, responsive layouts and frontend behavior. | Use design system and acceptance criteria; tests and human review before merge. |
| Backend engineer | Implement APIs, business logic, integrations and background jobs. | Contract tests, schema review and access to only required services. |
| QA / testing engineer | Generate test plans, write tests, reproduce defects and run regression checks. | Report reproducible evidence; do not silently change expected behavior. |
| DevOps / infrastructure engineer | Configure build and deployment pipelines, inspect runtime health and automate operational tasks. | Separate read-only diagnostics from privileged deployment actions. |
| Database engineer | Review schemas, queries, migrations and performance. | Use migration previews, backups and approval before destructive operations. |
| Code reviewer | Inspect diffs for correctness, maintainability, security and standards. | Explain findings and distinguish blockers from suggestions. |
| Debugging agent | Investigate error reports, logs and failing tests; propose a fix. | Reproduce the issue and verify the fix against regression tests. |
| Maintenance agent | Track dependency updates, technical debt and recurring failures. | Open proposed changes as reviewable work, not silent edits. |
| Monitoring / SRE agent | Watch service health, detect anomalies and summarize incidents. | Escalate uncertain or high-impact actions to a human. |
| Documentation agent | Maintain API docs, architecture notes, runbooks and release notes. | Keep documentation tied to source changes and reviewed facts. |
| Performance agent | Profile application behavior and recommend optimization. | Use measurements and baselines; avoid speculative optimizations. |
| Accessibility agent | Audit interfaces and propose accessible implementations. | Validate against agreed standards and manual review where needed. |
| Integration agent | Connect APIs and third-party services. | Use scoped credentials and explicit data-flow permissions. |

### Agent lifecycle

1. Discover: find an agent by task, supported tools, domain, quality evidence and compatibility.

2. Install: add it to a company workspace or Yard and configure its role.

3. Authorize: grant the minimum tools, repositories, environments and data scopes required.

4. Assign: give it a task, relevant context, constraints and a definition of done.

5. Execute: the agent works in an isolated, observable runtime and records actions, outputs and tool calls.

6. Review: tests, policy checks and human approval gates determine whether the result can be merged or deployed.

7. Learn: preserve useful task outcomes and evaluations in the project history without exposing confidential data across tenants.

### Agent marketplace and third-party ecosystem

Over time, ShipYard could support external agent creators. A published agent should include a capability description, supported languages and tools, required permissions, known limitations, evaluation results, version history and maintainer information. Companies should be able to install, configure, update, disable or remove agents. Private agents built for one company should also be supported.

### Reliability and safety requirements

- Use isolated execution environments for untrusted code and tool calls.
- Keep secrets out of prompts, logs and agent-visible context unless access is necessary and scoped.
- Require confirmation for destructive operations, production changes, permission changes and sensitive data access.
- Maintain a trace of agent instructions, context, tool calls, outputs, approvals and resulting code changes.
- Support stop, cancel, timeout, retry, rollback and escalation behavior.
- Evaluate agents on task success, regression rate, security, cost/resource efficiency and review outcomes—not only speed.

> **Important boundary**
>
> A specialized agent may be able to inspect, recommend, draft and test independently. High-impact actions should remain permissioned and reviewable. Autonomy should increase only when reliability has been demonstrated for a specific task class.

## 9. Development environments and software creation

### A connected development experience

ShipYard should connect the planning workspace to the actual software being built. A task should be able to reference relevant requirements, documents, repository paths, branches, pull requests, test results and agent runs. Developers should not need to reconstruct project context from scattered conversations every time they start work.

### Core development capabilities

- Repository connections with explicit organization and project permissions.
- Branch and pull-request workflows, including review status and linked tasks.
- Development, preview, staging and production environments.
- Build and test execution with readable logs and repeatable results.
- Secrets and environment-variable management with role-based access.
- Shared project context for human contributors and agents.
- Technical documentation, architecture decisions and change history.
- A clear handoff from an individual contributor or agent to the next owner.

### AI context management

The platform should assemble task-specific context from approved project sources: product requirements, code, architecture decisions, relevant issues, API contracts, prior changes, tests and team conventions. Context should be scoped to the task and permission of the user or agent. It should be version-aware so an agent does not unknowingly act on outdated requirements or stale code.

### Human-in-the-loop workflow

AI-generated code should enter normal engineering controls: diff inspection, automated tests, static analysis, dependency checks, review and acceptance criteria. The platform should make it easy to understand what changed, why it changed, which agent or person performed the work and what evidence supports the change.

## 10. Deployment, hosting and operations

The long-term product vision includes allowing companies to build, deploy and host their applications within the ShipYard ecosystem. This is not simply an export button. It is a connected operational layer that continues after the code is written.

### Deployment workflow

1. Connect a repository and select the application or service to deploy.

2. Configure build settings, runtime, environment variables and secrets.

3. Create preview deployments for changes and review them before release.

4. Run build checks, tests, security checks and required approvals.

5. Promote an approved build to staging or production.

6. Monitor application health, logs, errors, performance and resource usage.

7. Roll back or redeploy safely when a release causes problems.

### Hosting and infrastructure capabilities

| Capability | Product role |
|---|---|
| Application and container hosting | Run web applications, APIs, workers and background services. |
| Managed databases | Provision and manage database services with backup and access controls. |
| Object and file storage | Store uploaded assets, generated files, backups and application data. |
| Domains and TLS | Connect custom domains and manage certificates and renewal workflows. |
| CDN and delivery | Improve content delivery and support global access. |
| Serverless and scheduled execution | Run event-driven functions, scheduled tasks and short-lived workloads. |
| Preview and staging environments | Give teams isolated environments to inspect changes before production. |
| Logs, metrics and traces | Make application behavior and failures visible. |
| Backups and recovery | Protect data and provide tested recovery and rollback procedures. |
| Secrets and configuration | Manage credentials and environment-specific settings securely. |
| Scaling and reliability | Support resource limits, health checks, alerts and capacity controls. |

### Do not assume ShipYard must own the physical cloud

An early version could orchestrate established cloud providers and managed services through a unified control plane. ShipYard can own the workflow, configuration experience, visibility, policy, deployment history and integration logic while the underlying compute or storage is supplied by partners. Deeper proprietary infrastructure should be added only where it meaningfully improves reliability, developer experience, control or portability.

### Operational lifecycle

After launch, the Yard should remain connected to the running service. An incident can create a task, attach relevant logs, identify the last deployment, ask an agent to investigate, route findings to a developer and track the fix through tests and release. The operational loop should feed back into product planning and engineering work.

## 11. The end-to-end company journey

The following scenario illustrates how the pieces should work together. It is an example workflow, not a claim that all capabilities already exist.

### A founder starts a software company

1. Create a company workspace and describe the customer problem, intended users and product outcome.

2. Turn the description into an initial product brief, feature areas, constraints and open questions.

3. Create a Yard for the product and invite an initial supervisor or technical collaborator.

4. Discover AI-assisted developers through evidence-backed profiles and select contributors for specific responsibilities.

5. Connect repositories and documents; assign tasks with context and acceptance criteria.

6. Install agents for code review, testing, security and documentation, granting only the permissions each needs.

7. Allocate and monitor AI resources by person, task or agent, with limits and approvals.

8. Review implementation through pull requests, tests, code-quality signals and supervisor approval.

9. Deploy to preview and staging, validate behavior, then release to production under controlled permissions.

10. Monitor the application, respond to incidents, maintain dependencies and plan improvements from the same workspace.

### A typical task loop

> **Task → execution → evidence → review → release**
>
> Every work item should have an owner, context, expected outcome, constraints and acceptance criteria. A human or agent performs the work; the result is recorded as a reviewable change; automated checks provide evidence; an authorized person approves consequential changes; the resulting release and operational state remain linked to the original task.

### What the founder sees

- What is being built and why.
- Who is responsible for each workstream.
- Which work is complete, blocked, awaiting review or at risk.
- Which changes passed tests and security checks.
- Which agent runs are active and what permissions they have.
- Whether the deployed product is healthy and what needs attention.
## 12. Shared data, identity, permissions and governance

### The shared source of truth

The platform should maintain a coherent relationship between company, project, Yard, people, tasks, repositories, agents, execution runs, environments, releases and incidents. A change in one part should be traceable to the others. For example, an incident should link to the affected service, recent deployment, relevant commits, investigation task, agent run and final remediation.

### Conceptual core objects

| Object | Meaning |
|---|---|
| Organization | The company or independent business using ShipYard. |
| Workspace | The organization-level home for members, settings and products. |
| Product / project | A software product or initiative being built and operated. |
| Yard | A collaborative execution space for a product, team or workstream. |
| Member and role | A person or service identity with defined permissions. |
| Task / issue | A unit of work with owner, scope, status and acceptance criteria. |
| Repository and environment | Source code and the environments in which it is built or run. |
| Agent and agent run | A specialized capability and a recorded instance of its execution. |
| Approval | A human or policy decision authorizing a specific action. |
| Deployment and service | A released application component and its running instance. |
| Event / audit record | A traceable record of a relevant action or state change. |

### Permissions and access

- Role-based access for founders, administrators, supervisors, developers, specialists, guests and agents.
- Project- and repository-level scoping so a contributor sees only what is needed.
- Separate read, propose, edit, merge, deploy, administer and manage-secret permissions.
- Temporary access and expiration for external collaborators.
- Agent identities distinct from human identities, with individually scoped credentials.
- Approval gates for production releases, data deletion, permission changes and sensitive operations.

### Auditability and privacy

ShipYard should record consequential actions while avoiding unnecessary surveillance. Customers should be able to understand who accessed or changed what, which agent ran, what tools it used and which approvals were granted. Sensitive project data must be tenant-isolated and not silently reused to train or improve systems for other customers. Data retention, export and deletion controls should be explicit.

## 13. Integrations and ecosystem strategy

ShipYard is most useful when it connects to the tools teams already rely on. Integration should be treated as a foundational capability, not a late-stage add-on.

| Integration area | Examples of what to connect |
|---|---|
| Source control | Repositories, branches, pull requests, commits, issues and release tags. |
| AI model providers | Model APIs, model routing and approved inference providers. |
| Development tools | Editors, coding environments, terminals, build systems and package registries. |
| Cloud and hosting | Compute, containers, managed databases, storage, DNS, CDN and deployment APIs. |
| Communication | Team chat, email notifications, issue alerts and meeting/action summaries. |
| Identity | Single sign-on, organization directories and authentication providers. |
| Monitoring and security | Logs, traces, metrics, error reporting, vulnerability scanners and incident systems. |
| Business services | Analytics, customer support, documentation, CRM and billing integrations where relevant. |

### Third-party ecosystem

The long-term platform can allow external providers to offer agents, integrations, templates, project starters and specialized workflows. ShipYard should provide a consistent installation, permission, evaluation and versioning model. Third-party components must declare what data they access, what actions they can take and what dependencies they require.

### Relationship with EarlyBirdHire

> **Keep the products distinct but connected**
>
> EarlyBirdHire is the broader opportunity-discovery and hiring-discovery concept. ShipYard is the environment where software teams collaborate and build. A person or company may discover an opportunity or talent through EarlyBirdHire and then move into ShipYard for project execution. They should not be collapsed into one product identity or confused as the same workflow.

## 14. Product principles and differentiation

### Principles

1. Evidence over credentials: evaluate what people have actually built and maintained, while treating credentials as optional context rather than the sole signal.

2. Human judgment remains central: AI can accelerate execution, but people remain responsible for goals, architecture, acceptance and consequential decisions.

3. Shared context: requirements, code, decisions, tasks and operations should stay connected.

4. Quality over activity: measure correctness, reliability and outcomes rather than raw output volume.

5. Least privilege: people and agents receive only the access required for their work.

6. Reviewable autonomy: agents should explain actions, leave traces and respect approval boundaries.

7. Portability: customers retain control of code, data and deployment choices.

8. Progressive complexity: a solo builder should be able to start simply; larger teams should be able to adopt deeper controls as they grow.

9. Composable infrastructure: integrate existing providers rather than rebuilding every layer prematurely.

### How ShipYard relates to adjacent product categories

| Adjacent category | What those products commonly focus on | ShipYard’s intended emphasis |
|---|---|---|
| Talent marketplaces | Finding and contracting people. | Connect hiring evidence directly to project execution and shared company context. |
| Code hosting and collaboration | Source control, review and developer workflows. | Connect people, agents, product planning, execution and operations around the repository. |
| AI coding tools | Helping an individual or team write and change code. | Coordinate multiple human contributors and specialized agents across a company’s software lifecycle. |
| Project-management tools | Tasks, schedules and team status. | Make work status traceable to code, agent execution, quality checks and deployed services. |
| Hosting platforms | Build, deploy and run applications. | Connect the running product back to its Yard, contributors, agents and engineering history. |
| Agent platforms | Build or run agents and workflows. | Place agents inside a governed software-production environment with project context and review. |

### The intended differentiation

The differentiation is not simply that ShipYard has talent, coding, agents and hosting tabs. It is that they share the same underlying company and project model. A founder should be able to trace a feature request to the task, contributor or agent, code change, tests, approval, deployment and resulting service behavior. That continuity is the product experience to build toward.

## 15. Product roadmap and sequencing

The complete vision is broad. It should be approached as a sequence of coherent product releases, each of which is useful on its own and creates a foundation for the next layer.

| Stage | Focus | Core deliverable | Why it comes here |
|---|---|---|---|
| 1. Evidence-led talent and project intake | Help founders find capable AI-assisted builders. | Profiles, portfolio evidence, project briefs, discovery, shortlists and contributor invitations. | Validates the demand and establishes the identity and evidence model. |
| 2. Core Yard | Make project execution happen in ShipYard. | Workspace, roles, tasks, documents, repository connection, review status and supervisor dashboard. | Moves ShipYard beyond discovery into daily work. |
| 3. AI-assisted execution | Bring AI work into the same context. | Task-specific context, agent runs, resource controls, tool permissions and run history. | Creates a governed human-plus-agent workflow. |
| 4. Specialized agent ecosystem | Add repeatable engineering capabilities. | Security, QA, code review, documentation, debugging and maintenance agents. | Builds depth through useful, bounded agent tasks. |
| 5. Delivery and hosting control plane | Connect code to running applications. | Build pipelines, preview environments, deployment workflows, logs and service status. | Makes the platform part of the product’s operating lifecycle. |
| 6. Operations and ecosystem | Support mature companies and third-party providers. | Monitoring, incident workflows, backups, governance, external agents and integrations. | Extends the platform from project workspace to company infrastructure. |

### A practical first release

A focused first release should prove one complete workflow rather than attempting all infrastructure capabilities at once. A founder should be able to describe a project, identify a suitable AI-assisted developer using real evidence, create a Yard, invite the contributor, connect a repository, assign a task, review the resulting change and see the work history. This is a coherent core loop. Agent execution and hosting can then be layered onto a stable project model.

### Build versus integrate

- Build the core Yard experience, identity and evidence model, task-to-code traceability, agent governance and unified project context as differentiated platform capabilities.
- Initially integrate mature source-control, model, cloud, identity and monitoring services where rebuilding them would not create a clear advantage.
- Add proprietary infrastructure only after usage reveals which workflows are constrained by external providers or fragmented experiences.
## 16. Product success measures

These measures are product and quality indicators, not commercial forecasts. They should help the team understand whether ShipYard makes it easier to build and operate software.

| Area | Useful measures |
|---|---|
| Activation | Time from signup to first useful Yard; percentage of new founders who create a project, invite a contributor or connect a repository. |
| Talent trust | Percentage of profiles with verifiable project evidence; accuracy of ownership claims; rate of successful project matches; dispute frequency. |
| Collaboration | Tasks with clear owners and acceptance criteria; task handoff success; review turnaround; repeat collaboration within a Yard. |
| Engineering quality | Test pass rate; escaped defect rate; regression frequency; review findings resolved; dependency and security issue status. |
| Agent reliability | Task completion with accepted results; human rework required; tool failure rate; policy violations; rollback and escalation frequency. |
| Delivery | Time from approved change to preview; deployment success rate; rollback rate; release traceability. |
| Operations | Service availability; incident detection and resolution time; backup success; recovery test success; recurring incident rate. |
| User experience | Founder confidence in project status; contributor clarity about ownership; setup friction; usability of permissions and approvals. |

## 17. Risks, constraints and design responses

| Risk | Why it matters | Product response |
|---|---|---|
| Trying to build everything at once | The vision spans several complex product categories and may become unfocused. | Sequence around a complete core workflow; integrate commodity infrastructure first. |
| Weak talent verification | A profile or repository can misrepresent ownership and ability. | Show provenance, allow explanation, verify contributions and provide correction/dispute flows. |
| AI-generated code quality | AI output can be incorrect, insecure or difficult to maintain. | Require tests, review, security checks, documented acceptance criteria and accountable ownership. |
| Agent permissions and data exposure | Agents may access sensitive code, credentials or production systems. | Use isolation, least privilege, scoped secrets, audit logs and approval gates. |
| Token metrics become productivity scores | Consumption can be misleading and can encourage waste. | Treat usage as a resource signal; evaluate accepted outcomes and quality separately. |
| Founder dashboard oversimplifies engineering | A green status indicator can hide architectural or security problems. | Show evidence, explain uncertainty and let technical reviewers inspect detail. |
| Hosting reliability expectations | Running customer production software creates serious reliability obligations. | Use mature providers initially, define service boundaries, provide backups and test recovery. |
| Vendor lock-in concerns | Companies may hesitate to put source code and production operations into a new platform. | Support export, standard Git workflows, portable deployments and transparent data handling. |
| Marketplace trust and conduct | Fake portfolios, poor collaboration or abusive reviews can damage the ecosystem. | Provide moderation, verified evidence, dispute resolution and fair review controls. |
| Too much monitoring | Contributor surveillance can damage trust and encourage gaming. | Make monitoring role-appropriate, transparent and focused on work outcomes. |

## 18. Open product decisions

These are decisions that remain open in the current concept. They should be resolved through user research, prototypes and technical validation rather than treated as settled requirements.

- What is the first narrow customer segment: solo founders, early-stage startups, agencies, or small established businesses?
- Is a Yard primarily organized around one product, one company, one team or a defined project? Should a company have multiple Yards by default?
- What is the minimum verification standard for a developer profile, and which signals should be labeled as self-reported versus verified?
- Which source-control providers and development environments must be supported in the first release?
- How should a founder define acceptance criteria, and how much assistance should AI provide in breaking a product brief into tasks?
- Which initial agent roles are sufficiently bounded and useful to ship first: code review, QA, security triage, documentation or debugging?
- What actions can agents take autonomously, and which require explicit human approval?
- How should token and compute budgets be allocated, requested, limited and audited without treating usage as productivity?
- Will the first hosting experience be a deployment orchestration layer on external providers, or a narrower managed hosting product?
- What data can be used to improve project-level context, and what must remain isolated and private?
- How will customers export code, tasks, documentation, agent traces and deployment configuration if they leave?
- What is the smallest end-to-end workflow that proves ShipYard is more valuable than using separate tools?
## 19. Product glossary

| Term | Meaning in ShipYard |
|---|---|
| ShipYard | The overall platform for creating, collaborating on, deploying and operating software products. |
| Yard | A persistent collaborative workspace for a product, project, team or workstream. |
| AI-assisted developer / builder | A human contributor who uses AI tools as part of software development and remains responsible for directing and validating the work. |
| Specialized agent | An AI capability designed for a defined engineering or operational responsibility. |
| Agent run | A recorded execution of an agent against a task or trigger, including context, tools, outputs and approvals. |
| Supervisor | A person responsible for directing work, reviewing quality and approving defined actions. |
| Project context | The approved requirements, code, documentation, decisions, issues and history needed to perform work. |
| Execution environment | An isolated environment in which code, tests or agent tasks run. |
| Deployment | A release of an application or service into a target environment. |
| Control plane | The layer that manages configuration, permissions, integrations, deployment and operational workflows across underlying providers. |
| Acceptance criteria | Observable conditions that a task or feature must satisfy before it is considered complete. |
| Evidence-led profile | A contributor profile supported by attributable projects, contributions and quality signals rather than claims alone. |

## Closing perspective

ShipYard’s ambition is to make software-company creation and operation more accessible, coordinated and reliable. The platform brings together people who can build, a workspace where they can collaborate, specialized agents that can perform bounded work, and infrastructure that can take software into production and keep it running.

The most important design decision is to make these capabilities part of one coherent system. A project should preserve its context as it moves from idea to tasks, from tasks to code, from code to deployment, and from deployment to ongoing operations.

The platform should make it easier to assemble the right people, direct AI responsibly, preserve engineering quality and operate software beyond its first release. The company should grow with the product, rather than forcing the team to rebuild its working environment at every stage.

> **The long-term product statement**
>
> ShipYard is where the next generation of software companies can come to build, collaborate, deploy and operate—with people and AI working together inside one connected environment.
