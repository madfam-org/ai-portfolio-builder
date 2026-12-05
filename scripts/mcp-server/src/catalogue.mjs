// SPDX-License-Identifier: AGPL-3.0-only
//
// MADFAM CV's product template catalogue, projected to counts and ids per document kind.
//
// The source of truth is TEMPLATE_REGISTRY in apps/web/src/lib/templates.ts. No public endpoint lists it, so the
// projection is checked in next to this file (catalogue.json) and catalogue.test.mjs fails when it drifts from the
// registry. The ids are the API's documented template allowlist (docs/PRODUCT.md, «Templates»); labels and
// descriptions are deliberately left out. This module reads one fixed file, makes no network request and reads no
// person's data.

import { readFileSync } from 'node:fs';

import { z } from 'zod';

export const TOOL_NAME = 'get_template_catalogue';
export const CATALOGUE_FILE =new URL('./catalogue.json', import.meta.url);
export const KINDS = ['cv', 'portfolio', 'presentation', 'cover_letter'];
const MAX_TEMPLATES_PER_KIND = 16;

const templateId = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/);

export const catalogueInput = z.strictObject({});
export const catalogueOutput = z.strictObject({
  total_templates: z.number().int().min(1).max(KINDS.length * MAX_TEMPLATES_PER_KIND),
  kinds: z
    .array(
      z.strictObject({
        kind: z.enum(KINDS),
        templates: z.number().int().min(1).max(MAX_TEMPLATES_PER_KIND),
        template_ids: z.array(templateId).min(1).max(MAX_TEMPLATES_PER_KIND),
      }),
    )
    .length(KINDS.length),
});

/** Validates a projection and its internal consistency; throws on anything unexpected. */
export function validateCatalogue(document) {
  const parsed = catalogueOutput.safeParse(document);
  if (!parsed.success) throw new Error('The template catalogue has an unexpected shape.');
  const catalogue = parsed.data;
  const kinds = catalogue.kinds.map(({ kind }) => kind);
  const sum = catalogue.kinds.reduce((n, { templates }) => n + templates, 0);
  if (
    kinds.join() !== KINDS.join() ||
    catalogue.total_templates !== sum ||
    catalogue.kinds.some(
      ({ templates, template_ids: ids }) => ids.length !== templates || new Set(ids).size !== ids.length,
    )
  ) {
    throw new Error('The template catalogue is inconsistent.');
  }
  return catalogue;
}

/** The checked-in projection, read from its fixed path and validated on every call (a few hundred bytes). */
export function readTemplateCatalogue() {
  let document;
  try {
    document = JSON.parse(readFileSync(CATALOGUE_FILE, 'utf8'));
  } catch {
    throw new Error('The template catalogue could not be read.');
  }
  return validateCatalogue(document);
}
