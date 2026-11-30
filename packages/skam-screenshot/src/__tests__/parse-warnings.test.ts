import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readInputDocument } from '../read-input.js';

const wrap = (inner: string) =>
  `<skam:doc xmlns:skam="urn:skam:1"><skam:body><skam:block>${inner}</skam:block></skam:body></skam:doc>`;

let dir: string;
let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'skam-screenshot-'));
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(async () => {
  warnSpy.mockRestore();
  await rm(dir, { recursive: true, force: true });
});

async function writeInput(name: string, content: string): Promise<string> {
  const path = join(dir, name);
  await writeFile(path, content, 'utf-8');
  return path;
}

describe('readInputDocument', () => {
  it('calls console.warn once with the prefix, the code and the position, and keeps the text', async () => {
    const path = await writeInput('a.xml', wrap('<skam:span type="futuretype">學而</skam:span>時'));
    const doc = await readInputDocument(path);
    expect(doc.tokens.map((t) => t.text).join('')).toBe('學而時');
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]).toHaveLength(1);
    const message = warnSpy.mock.calls[0]![0] as string;
    expect(message.startsWith('skam-screenshot:')).toBe(true);
    expect(message).toContain('UNKNOWN_SPAN_TYPE');
    expect(message).toMatch(/\d+:\d+/);
  });

  it('lists the first 20 warnings and reports the remaining count', async () => {
    const spans = Array.from({ length: 25 }, () => '<skam:span type="futuretype">學</skam:span>');
    await readInputDocument(await writeInput('b.xml', wrap(spans.join(''))));
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const message = warnSpy.mock.calls[0]![0] as string;
    expect(message).toContain('25');
    expect(message.match(/UNKNOWN_SPAN_TYPE/g)).toHaveLength(20);
    expect(message).toContain('5 more');
  });

  it('does not call console.warn without warnings', async () => {
    await readInputDocument(await writeInput('c.xml', wrap('學')));
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('does not call console.warn when parse throws', async () => {
    const path = await writeInput(
      'd.xml',
      '<skam:doc xmlns:skam="urn:skam:1"><skam:body><skam:block><skam:future/>'
    );
    await expect(readInputDocument(path)).rejects.toThrow();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('rejects an unsupported extension with the same message', async () => {
    const path = await writeInput('e.txt', 'x');
    await expect(readInputDocument(path)).rejects.toThrow(
      'Unsupported file extension: .txt. Expected .xml or .json'
    );
  });

  it('rejects a json file that is not a SKAMDocument', async () => {
    const path = await writeInput('f.json', '{"a":1}');
    await expect(readInputDocument(path)).rejects.toThrow(
      `File is not a valid SKAMDocument: ${path}`
    );
  });
});
