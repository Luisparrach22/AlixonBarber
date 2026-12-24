import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { ERROR_STATUS } from './errors';

test('los códigos y estados coinciden con docs/05-backend.md §8', () => {
  const doc = readFileSync(new URL('../../../docs/05-backend.md', import.meta.url), 'utf8');
  const section = doc.slice(doc.indexOf('## 8. Errores de dominio'));
  const rows = [...section.matchAll(/^\| `([A-Z_]+)` \| (\d{3}) \|/gm)];
  const documented = Object.fromEntries(rows.map((row) => [row[1], Number(row[2])]));

  expect(rows).toHaveLength(19);
  expect(ERROR_STATUS).toEqual(documented);
});
