# Testing Doshka

Use this guide to plan verification, review evidence and decide what remains risky before integration or release. The 56 decisions below are approved targets for developers and AI agents. Examples illustrate possible implementations. Only the repository inventory in the infrastructure guide describes current tooling. The owner separately confirms the branch workflow.

| Start here | Question |
|---|---|
| [Testing strategy](testing-strategy.md) | Which failures matter and where should we catch them? |
| [Backend testing](backend-testing.md) | How do we prove policy, persistence and HTTP behavior? |
| [Frontend and E2E testing](frontend-and-e2e-testing.md) | Which interactions need a component, a simulated server or a full browser journey? |
| [Infrastructure and CI](test-infrastructure-and-ci.md) | What can we run safely today and what evidence should gate release? |

Read the [product rules](../product/README.md) for expected outcomes, [architecture](../architecture/README.md) for trust and component boundaries, [ADRs](../adr/README.md) for accepted tradeoffs and [engineering standards](../engineering/README.md) for implementation and review. Keep [open product questions](../product/deferred-decisions.md) open in tests.

Developers define acceptance examples, add or update tests with behavior changes, inspect failures and review the evidence. AI agents share those duties, verify command targets before execution and report actual results under TIC-012. Humans retain release authority.

When rules or tooling change, update affected scenarios, links and inventory together. Keep decision IDs stable. Follow GCS-012 and CQT-005 for exceptions. Record the affected rule, constraint, risk and follow-up. Escalate mandatory conflicts for explicit review before proceeding. A missing check remains a gap.
