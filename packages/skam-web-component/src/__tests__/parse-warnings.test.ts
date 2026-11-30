import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SkamRendererElement } from '../skam-renderer.js';

if (!customElements.get('skam-renderer')) {
  customElements.define('skam-renderer', SkamRendererElement);
}

const wrap = (inner: string) =>
  `<skam:doc xmlns:skam="urn:skam:1"><skam:body><skam:block>${inner}</skam:block></skam:body></skam:doc>`;

function mount(xml: string) {
  const el = document.createElement('skam-renderer') as SkamRendererElement;
  const renders: CustomEvent[] = [];
  const errors: CustomEvent[] = [];
  el.addEventListener('skam-render', (e) => renders.push(e as CustomEvent));
  el.addEventListener('skam-error', (e) => errors.push(e as CustomEvent));
  el.textContent = xml;
  document.body.append(el);
  return { el, renders, errors };
}

let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  warnSpy.mockRestore();
  document.body.replaceChildren();
});

describe('parse warnings', () => {
  it('calls console.warn once with the prefix, the count, the code and the position', async () => {
    const { el, renders } = mount(wrap('<skam:span type="futuretype">學而</skam:span>時'));
    await vi.waitFor(() => expect(renders).toHaveLength(1));
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]).toHaveLength(1);
    const message = warnSpy.mock.calls[0]![0] as string;
    expect(message.startsWith('skam-renderer:')).toBe(true);
    expect(message).toContain('UNKNOWN_SPAN_TYPE');
    expect(message).toContain('"futuretype"');
    expect(message).toMatch(/\d+:\d+/);
    expect(el.shadowRoot!.getElementById('content')!.textContent).toContain('學');
  });

  it('lists the first 20 warnings and reports the remaining count', async () => {
    const spans = Array.from({ length: 25 }, () => '<skam:span type="futuretype">學</skam:span>');
    const { renders } = mount(wrap(spans.join('')));
    await vi.waitFor(() => expect(renders).toHaveLength(1));
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const message = warnSpy.mock.calls[0]![0] as string;
    expect(message).toContain('25');
    expect(message.match(/UNKNOWN_SPAN_TYPE/g)).toHaveLength(20);
    expect(message).toContain('5 more');
  });

  it('does not call console.warn without warnings', async () => {
    const { renders } = mount(wrap('<skam:span type="emphasis">學</skam:span>'));
    await vi.waitFor(() => expect(renders).toHaveLength(1));
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('does not call console.warn when parse throws', async () => {
    const { errors } = mount(
      '<skam:doc xmlns:skam="urn:skam:1"><skam:body><skam:block><skam:span type="futuretype">學</skam:span>'
    );
    await vi.waitFor(() => expect(errors).toHaveLength(1));
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
