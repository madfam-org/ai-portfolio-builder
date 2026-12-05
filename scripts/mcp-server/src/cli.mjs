#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { TOOL_NAME, catalogueInput, catalogueOutput, readTemplateCatalogue } from './catalogue.mjs';

const server = new McpServer({ name: 'MADFAM CV template catalogue', version: '0.1.0' });

server.registerTool(
  TOOL_NAME,
  {
    description:
      'Read how many document templates MADFAM CV offers per kind (CV, portfolio, presentation, cover letter) and their ids. Product catalogue only: no person, profile or published page is read.',
    inputSchema: catalogueInput,
    outputSchema: catalogueOutput,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  async () => {
    const catalogue = readTemplateCatalogue();
    return { content: [{ type: 'text', text: JSON.stringify(catalogue) }], structuredContent: catalogue };
  },
);

await server.connect(new StdioServerTransport());
