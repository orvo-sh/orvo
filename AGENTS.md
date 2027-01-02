# AGENTS

Read this before changing Orvo. Read the relevant guide before editing, not just before opening the PR.

| If you're changing…                                      | Read                                           |
| -------------------------------------------------------- | ---------------------------------------------- |
| App, service, Go, or tooling code                        | [Code conventions](docs/CODE.md)               |
| UI, interaction, copy, charts, marketing, or screenshots | [Design](docs/DESIGN.md)                       |
| Blog covers or crayon artwork                            | [Illustrations](tools/illustrations/AGENTS.md) |
| CI, deploys, migrations, or production operations        | [Infrastructure](docs/INFRA.md)                |
| Product behavior or tests                                | [Testing](docs/TESTING.md)                     |

- Start with the closest existing Orvo pattern. Reuse it unless you can name what does not fit. Don't redesign nearby screens or add abstractions unrelated to the task.
- Keep authorization and business rules on the server. Don't log secrets, raw telemetry, prompts, or user content.
- Prove changed behavior at its real entry point or at the narrowest reliable boundary. Don't add tests that only restate the implementation, and don't wave away a flaky release gate.
- Keep docs and code in sync. Follow the [README](README.md) for setup and [CONTRIBUTING.md](CONTRIBUTING.md) for contributing.
