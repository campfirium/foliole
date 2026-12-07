# Contributing to Foliole

Thanks for helping make Foliole better.

## How to Help

- Report bugs with the GitHub bug report template.
- Share feature ideas in GitHub Discussions so people can compare workflows and upvote.
- Ask setup and usage questions in the Q&A discussion category.

## External Pull Requests Policy

Foliole does **not** accept external pull requests (including code, documentation, assets, and translations).

Foliole is dual-licensed by Campfirium Ltd.: the public source code and GitHub Releases are licensed under `AGPL-3.0-only` ([`LICENSE`](LICENSE)), while official app store distributions are separately licensed under store-compatible terms ([`STORE-LICENSE.md`](STORE-LICENSE.md)). Keeping all repository content authored exclusively by Campfirium Ltd. keeps copyright ownership unambiguous without requiring contributors to sign a Contributor License Agreement (CLA).

You are welcome to fork the repository and build or distribute modified versions under the terms of `AGPL-3.0-only`, subject to the trademark restrictions noted in [`STORE-LICENSE.md`](STORE-LICENSE.md).

## Building and Verifying Locally

Install dependencies:

```bash
npm ci
```

See [`docs/BUILDING.md`](docs/BUILDING.md) for platform build instructions. Use the focused validation commands documented in `AGENTS.md` when testing local changes. For maintainer feature visibility and release-candidate preview checks, see [`docs/maintainers/feature-previews.md`](docs/maintainers/feature-previews.md).

## Security

Do not open public issues for suspected vulnerabilities. Please follow [`SECURITY.md`](SECURITY.md).
