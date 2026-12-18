import { ar } from '../ar';
import { en } from '../en';

type Tree = { [k: string]: Tree | string | ((...a: never[]) => string) | string[] };

/** flattened key -> kind ("string" | "fn:<arity>" | "array:<length>") */
function shape(node: Tree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(node)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out[key] = 'string';
    else if (typeof v === 'function') out[key] = `fn:${v.length}`;
    else if (Array.isArray(v)) out[key] = `array:${v.length}`;
    else Object.assign(out, shape(v, key));
  }
  return out;
}

describe('i18n dictionaries', () => {
  const e = shape(en as unknown as Tree);
  const a = shape(ar as unknown as Tree);

  it('en and ar have exactly the same keys', () => {
    expect(Object.keys(a).sort()).toEqual(Object.keys(e).sort());
  });

  it('every key has the same kind (string / function arity / list length)', () => {
    expect(a).toEqual(e);
  });

  it('no empty strings, and Arabic is actually translated', () => {
    const empties: string[] = [];
    const untranslated: string[] = [];
    const walk = (x: Tree, y: Tree, p: string) => {
      for (const [k, v] of Object.entries(x)) {
        const key = p ? `${p}.${k}` : k;
        const w = y[k];
        if (typeof v === 'string' && typeof w === 'string') {
          if (!v.trim() || !w.trim()) empties.push(key);
          if (v === w && /[A-Za-z]{4,}/.test(v) && !['common.langName', 'common.otherLangName'].includes(key)) untranslated.push(key);
        } else if (v && typeof v === 'object' && !Array.isArray(v) && w && typeof w === 'object') walk(v as Tree, w as Tree, key);
      }
    };
    walk(en as unknown as Tree, ar as unknown as Tree, '');
    expect(empties).toEqual([]);
    expect(untranslated).toEqual([]);
  });

  it('parameterised strings render with Latin digits in both languages', () => {
    expect(en.rooms.heroTitle(4, 10)).toMatch(/4/);
    expect(ar.rooms.heroTitle(4, 10)).toMatch(/4.*10/);
    expect(ar.rooms.floor(2)).toMatch(/2/);
  });
});
