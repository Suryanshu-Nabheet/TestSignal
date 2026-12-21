import { XMLParser, XMLValidator } from 'fast-xml-parser';

export type Outcome = 'passed' | 'failed' | 'error' | 'skipped';
export interface TestCase { name: string; classname: string; outcome: Outcome; duration: number; message: string | null }
export interface ParsedReport { cases: TestCase[]; totals: { tests: number; passed: number; failed: number; errors: number; skipped: number; duration: number } }
const MAX_XML_BYTES = 2 * 1024 * 1024;
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' ? v as Record<string, unknown> : {};
const list = (v: unknown): unknown[] => v === undefined ? [] : Array.isArray(v) ? v : [v];
const str = (v: unknown): string => typeof v === 'string' || typeof v === 'number' ? String(v) : '';

export function parseJUnit(xml: string): ParsedReport {
  if (Buffer.byteLength(xml, 'utf8') > MAX_XML_BYTES) throw new Error('JUnit report exceeds the 2 MiB limit');
  if (/<!\s*(DOCTYPE|ENTITY)/i.test(xml)) throw new Error('DOCTYPE and entity declarations are not allowed');
  const valid = XMLValidator.validate(xml);
  if (valid !== true) throw new Error('Malformed JUnit XML');
  const parsed = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', processEntities: false, trimValues: true, removeNSPrefix: true }).parse(xml);
  const root = obj(parsed);
  const cases: TestCase[] = [];
  const suites: unknown[] = [];
  const collectSuites = (value: unknown): void => { for (const entry of list(value)) { const suite = obj(entry); suites.push(entry); collectSuites(suite.testsuite); } };
  collectSuites(root.testsuites);
  if (root.testsuite) collectSuites(root.testsuite);
  if (!suites.length) throw new Error('No testsuite found in JUnit report');
  for (const raw of suites) {
    const suite = obj(raw);
    for (const item of list(suite.testcase)) {
      const test = obj(item);
      const failure = list(test.failure)[0] ?? list(test.error)[0];
      const hasFailure = test.failure !== undefined, hasError = test.error !== undefined;
      const outcome: Outcome = test.skipped !== undefined ? 'skipped' : hasError ? 'error' : hasFailure ? 'failed' : 'passed';
      const detail = obj(failure);
      const sec = Number(test['@_time'] ?? 0);
      cases.push({ name: str(test['@_name']) || 'unnamed test', classname: str(test['@_classname']) || str(suite['@_name']) || 'unknown', outcome, duration: Number.isFinite(sec) && sec >= 0 ? sec * 1000 : 0, message: failure === undefined ? null : str(detail['@_message'] ?? detail['#text'] ?? detail) || 'Test failed' });
    }
  }
  const totals = { tests: cases.length, passed: 0, failed: 0, errors: 0, skipped: 0, duration: 0 };
  for (const c of cases) { totals[c.outcome === 'error' ? 'errors' : c.outcome]++; totals.duration += c.duration; }
  return { cases, totals };
}
