# MADFAM CV template catalogue MCP

The local stdio server exposes one tool, `get_template_catalogue`. It takes no
arguments and returns how many document templates the product offers per kind
(`cv`, `portfolio`, `presentation`, `cover_letter`), with each kind's template
ids and the total. The ids are the API's template allowlist, documented in
[`docs/PRODUCT.md`](../../docs/PRODUCT.md) «Templates».

It reads nothing about any person: no profile, job, document or published
page, and no request to any MADFAM host. The answer comes from
`src/catalogue.json`, a projection of `TEMPLATE_REGISTRY` in
[`apps/web/src/lib/templates.ts`](../../apps/web/src/lib/templates.ts) checked
in next to the server. `catalogue.test.mjs` fails when the two drift apart; a
pull request that adds a template updates the JSON in the same change. Labels,
descriptions and ATS notes stay out of the projection.

```sh
cd scripts/mcp-server
pnpm install --ignore-workspace --frozen-lockfile --ignore-scripts
pnpm test
pnpm start
```

Use Node 22.18 or later (the repository's `.nvmrc`); the drift test loads the
TypeScript registry through Node's type stripping. Configure your MCP client to
run `node /path/to/ai-portfolio-builder/scripts/mcp-server/src/cli.mjs`, or
`pnpm start` in this directory. The CI job `mcp` runs the tests on every pull
request.

Licensed under [AGPL-3.0-only](../../LICENSE).
