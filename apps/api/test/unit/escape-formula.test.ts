import { expect, test } from 'vitest';
import { escapeFormula } from '../../src/infra/excel/appointments-workbook';

test('se escapa el texto que Excel tomaría por una fórmula', () => {
  for (const text of ['=1+1', '+57', '-1', '@SUM(A1)', '\tx', '\rx']) {
    expect(escapeFormula(text)).toBe(`'${text}`);
  }
  expect(escapeFormula('Ana = Luz')).toBe('Ana = Luz');
  expect(escapeFormula('')).toBe('');
});
