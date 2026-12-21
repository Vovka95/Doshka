# Doshka engineering standards

These 54 decisions define the approved implementation and review standards for developers and AI coding agents. They describe the target across both npm workspaces. Existing code and passing checks provide evidence of current practice only.

| Guide | Use during |
| --- | --- |
| [General coding standards](general-coding-standards.md) | Every change, including shared contracts and exceptions |
| [Backend engineering standards](backend-engineering-standards.md) | NestJS operations, authorization, persistence and integrations |
| [Frontend engineering standards](frontend-engineering-standards.md) | React features, state, accessibility and API integration |
| [Code quality and tooling](code-quality-and-tooling.md) | Local verification, Pull Requests, CI and incremental enforcement |

## Applying the standards

1. Identify the behavior and actors in the [product baseline](../product/README.md). Check the [business rules](../product/business-rules.md) and [permissions](../product/roles-and-permissions.md).
2. Trace the affected boundaries through the [architecture guide](../architecture/README.md). Consult the [accepted ADRs](../adr/README.md) for decision rationale and trade-offs. Engineering standards govern implementation within those constraints. Report conflicts with source IDs and defer the disputed choice until clarified.
3. Apply the general and relevant application rules to the smallest coherent change. Review the diff for scope, access and failure paths. Use verified checks and report results, missing checks and exceptions in the handoff or Pull Request.

## Reading and maintaining decisions

Each decision’s first paragraph states the approved rule. Direct requirements and prohibitions are mandatory. Preferences and conditional guidance call for judgment based on the stated context. The next paragraph explains why and how to apply the rule. Examples illustrate choices without prescribing new APIs, filenames or tools.

For a justified exception follow GCS-012 and CQT-005. Identify the decision, explain the constraint and record follow-up work. Escalate conflicts with mandatory requirements for explicit review before proceeding.

Keep IDs stable and preserve traceability when decisions change. Update affected guides and links together after approval. Route significant architecture changes through the ADR process. Refresh implementation observations from repository evidence separately and verify coverage and links after edits.
