// Brand spelling fixes for auto captions: ANIK, UGENTIC, CloneIQ, Clone.Studio …
// Same rules as Arena Hub's Text tab (agentix-arena-hub panel/lib/captions.js, DEFAULT_FIXES): keep the two lists in step.
// One rule per line: "wrong, other wrong => Right". Matching is whole words, any case; a phrase spoken as several
// words ("clone iq") becomes one caption word ("CloneIQ") spanning their time.
import type { Word } from './style';

export const BRAND_FIXES = [
  'anik, aneek, anick, aniq, a nick => ANIK',
  'singhal, singal, sing al => Singal',
  'ugentic, u gentic, eugentic, urgentic, agentic ai => UGENTIC',
  'clone iq, clone i q, clone i.q. => CloneIQ',
  'clone studio, clone dot studio => Clone.Studio',
  'heygen, hey gen, hey jen => HeyGen',
  'chat gpt, chatgbt => ChatGPT',
].join('\n');

interface Rule { from: string[][]; to: string }

export function parseFixes(src: string): Rule[] {
  return String(src || '').split('\n').map((l) => {
    const m = l.split('=>'); if (m.length !== 2) return null;
    const to = m[1].trim(); if (!to) return null;
    const from = m[0].split(',').map((x) => x.trim().toLowerCase().split(/\s+/).filter(Boolean)).filter((x) => x.length);
    return from.length ? { from, to } : null;
  }).filter((r): r is Rule => !!r)
    // longest phrases first, so "clone i q" wins over a shorter rule starting the same way
    .map((r) => ({ ...r, from: r.from.sort((a, b) => b.length - a.length) }));
}

const core = (w: string) => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.]+$/gu, '').replace(/\.$/, '');
const tail = (w: string) => (/[^\p{L}\p{N}]+$/u.exec(w.trim()) ?? [''])[0];

export function fixWords(words: Word[], src = BRAND_FIXES): { words: Word[]; hits: number } {
  const rules = parseFixes(src), out: Word[] = [];
  let hits = 0;
  for (let i = 0; i < words.length;) {
    let done = false;
    for (const r of rules) {
      for (const ph of r.from) {
        if (i + ph.length > words.length) continue;
        let ok = true;
        for (let k = 0; k < ph.length && ok; k++) ok = core(words[i + k].w) === ph[k].replace(/\.$/, '');
        if (!ok) continue;
        const last = words[i + ph.length - 1], t = ph[ph.length - 1].endsWith('.') ? tail(last.w).replace(/^\./, '') : tail(last.w);   // "i.q." keeps its own dot
        if (r.to === words[i].w.trim() && ph.length === 1) break;   // already right
        out.push({ ...words[i], w: r.to + t, e: last.e });
        i += ph.length; hits++; done = true; break;
      }
      if (done) break;
    }
    if (!done) { out.push(words[i]); i++; }
  }
  return { words: out, hits };
}
