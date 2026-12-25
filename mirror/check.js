// Video check: reads a finished cut in the browser and asks Claude to proofread captions and look at frames.
// Lifted from the compiled backend page on 25 Dec 2026; its readable ancestor is the old hub page. It draws into a
// shadow root that panels.js gives it. The task id and the texts for Claude come from config.ts.
import { cfg, claudeText } from './config';

export function createCheckApp(e, t) {
    let n = null;
    let r = null;
    const i = {};
    const a = t => e.querySelector(t);
    const o = (e, t) => `<div class="head"><div><h1>${e}</h1>${t ? `<p>${t}</p>` : ''}</div></div>`;
    function s() {
        t.paint(Oe());
        ke();
    }
    const c = e => String(e ?? '').replace(/[&<>"']/g, e => ({ "&": '&amp;', "<": '&lt;', ">": '&gt;', '"': '&quot;', "'": '&#39;' })[e]);
    const l = e => JSON.parse(JSON.stringify(e));
    const u = e => {
        try {
            return new Date(e).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
        }
        catch {
            return '';
        }
    };
    const d = () => Math.random().toString(36).slice(2, 9);
    const f = { mac: '<rect x="3.5" y="4.5" width="17" height="11.5" rx="1.8"/><path d="M2 19.5h20"/>', grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>', kanban: '<rect x="3.5" y="4" width="4.6" height="12.5" rx="1.4"/><rect x="9.7" y="4" width="4.6" height="16" rx="1.4"/><rect x="15.9" y="4" width="4.6" height="8.5" rx="1.4"/>', layers: '<path d="M12 3.5 20.5 8 12 12.5 3.5 8z"/><path d="m3.5 12 8.5 4.5 8.5-4.5"/><path d="m3.5 16 8.5 4.5 8.5-4.5"/>', film: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.4"/><path d="M8 4.5v15M16 4.5v15M3.5 9.5H8M3.5 14.5H8M16 9.5h4.5M16 14.5h4.5"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', bell: '<path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5h-14z"/><path d="M10 20.5h4"/>', overview: '<rect x="3.5" y="3.5" width="7.5" height="9" rx="1.6"/><rect x="13" y="3.5" width="7.5" height="5" rx="1.6"/><rect x="13" y="10.5" width="7.5" height="10" rx="1.6"/><rect x="3.5" y="14.5" width="7.5" height="6" rx="1.6"/>', timeline: '<path d="M3.5 4v16"/><rect x="6.5" y="5" width="9" height="3.6" rx="1.3"/><rect x="9.5" y="10.2" width="10" height="3.6" rx="1.3"/><rect x="7.5" y="15.4" width="6" height="3.6" rx="1.3"/>', folder: '<path d="M3.5 7.2c0-1 .8-1.7 1.7-1.7h4.1l2 2.2h7.5c1 0 1.7.8 1.7 1.7v8.4c0 1-.8 1.7-1.7 1.7H5.2c-1 0-1.7-.8-1.7-1.7z"/>', script: '<path d="M14 3.5H7.2c-1 0-1.7.8-1.7 1.7v13.6c0 1 .8 1.7 1.7 1.7h9.6c1 0 1.7-.8 1.7-1.7V8z"/><path d="M14 3.5V8h4.5M9 12.5h6M9 16h4"/>', wand: '<path d="M5 19 15.5 8.5"/><path d="m13.5 6.5 4 4"/><path d="M18 3.5v3M16.5 5h3M7.5 4v2.5M6.25 5.25h2.5M19 15v2.5M17.75 16.25h2.5"/>', captions: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.4"/><path d="M7.5 14h4M13.5 14h3M7.5 10.5h2M11.5 10.5h5"/>', sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', box: '<path d="M3.5 7.5 12 3.5l8.5 4v9L12 20.5l-8.5-4z"/><path d="M3.5 7.5 12 11.5l8.5-4M12 11.5v9"/>', link: '<path d="M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1-1"/>', qc: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.4 2.3 4.6-5"/>', spark: '<path d="M12 3.5c.6 3.9 2.6 5.9 6.5 6.5-3.9.6-5.9 2.6-6.5 6.5-.6-3.9-2.6-5.9-6.5-6.5 3.9-.6 5.9-2.6 6.5-6.5z"/><path d="M18.5 16v4M16.5 18h4"/>', send: '<path d="M20.5 3.5 10 14"/><path d="M20.5 3.5 14 20.5l-4-6.5-6.5-4z"/>', plus: '<path d="M12 5v14M5 12h14"/>', arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>', copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6.2c0-1-.8-1.7-1.7-1.7H6.2c-1 0-1.7.8-1.7 1.7v7.6c0 1 .8 1.7 1.7 1.7h2.3"/>', expand: '<path d="M14 4.5h5.5V10M10 19.5H4.5V14M19.5 4.5l-6 6M4.5 19.5l6-6"/>', check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>', reset: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v4h4"/>', play: '<path d="M8 5.5v13l10-6.5z"/>' };
    const p = (e, t = 'ic') => `<svg class="${t}" viewBox="0 0 24 24" aria-hidden="true">${f[e] || ''}</svg>`;
    async function m(e, t) {
        try {
            await navigator.clipboard.writeText(e);
            if (t) {
                const e = t.textContent;
                t.textContent = 'Copied';
                setTimeout(() => t.textContent = e, 1400);
            }
            return true;
        }
        catch {
            return false;
        }
    }
    const h = e => {
        const t = String(e).trim().replace(',', '.').split(':').map(Number);
        return t.length === 3 ? t[0] * 3600 + t[1] * 60 + t[2] : t.length === 2 ? t[0] * 60 + t[1] : +t[0] || 0;
    };
    function g(e) {
        const t = [];
        String(e).replace(/\r/g, '').split(/\n\s*\n+/).forEach(e => {
            const n = e.match(/(\d+:\d+:\d+[,.]\d+)\s*-->\s*(\d+:\d+:\d+[,.]\d+)/);
            if (!n)
                return;
            const r = e.split(`
`);
            const i = r.findIndex(e => e.includes('-->'));
            const a = r.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').trim();
            if (a) {
                t.push({ start: h(n[1]), end: h(n[2]), text: a });
            }
        });
        return t;
    }
    function _(e) {
        const t = new DOMParser().parseFromString(e, 'application/xml');
        const n = t.documentElement;
        const r = +(n.getAttribute('ttp:frameRate') || n.getAttributeNS('http://www.w3.org/ns/ttml#parameter', 'frameRate') || 25) || 25;
        const i = e => {
            if (!e)
                return null;
            e = e.trim();
            if (/^[\d.]+s$/.test(e))
                return parseFloat(e);
            if (/^[\d.]+ms$/.test(e))
                return parseFloat(e) / 1e3;
            if (/^[\d.]+f$/.test(e))
                return parseFloat(e) / r;
            const t = e.split(':');
            return t.length === 4 ? t[0] * 3600 + t[1] * 60 + +t[2] + +t[3] / r : h(e);
        };
        return [...t.getElementsByTagName('p')].map(e => {
            const t = i(e.getAttribute('begin')) || 0;
            const n = i(e.getAttribute('end'));
            const r = i(e.getAttribute('dur'));
            return { start: t, end: n ?? t + (r || 1.2), text: e.textContent.replace(/\s+/g, ' ').trim() };
        }).filter(e => e.text);
    }
    const v = { rev: null, revCur: -1, vt: null, link: '', linkInfo: null, linkMsg: '', linkBusy: false, req: null, fromLink: '', tab: 'check', script: null, job: '', asp: '', url: '', name: '', file: null, caps: [], capName: '', running: false, steps: [], report: null, open: null, list: [], sub: null, by: '' };
    try {
        v.by = localStorage.getItem('arena.qc.by') || '';
    }
    catch { }
    const y = { lufs: -14, lufsTol: 1, peak: -1, cutsLo: 15, cutsHi: 36, longShot: 6, capChars: 28, capWords: 5, capMinDur: .35, capCps: 22 };
    const b = [['frameio', /(^|\.)f\.io$|(^|\.)frame\.io$/i, 'Frame.io', 'Claude opens the share in your Chrome and downloads the file (Download must be on in the share).'], ['gdrive', /(^|\.)drive\.google\.com$|(^|\.)docs\.google\.com$|(^|\.)drive\.usercontent\.google\.com$/i, 'Google Drive', 'Shared with “Anyone with the link” or with this account: Claude downloads it directly.'], ['dropbox', /(^|\.)dropbox\.com$|(^|\.)dropboxusercontent\.com$/i, 'Dropbox', 'Claude downloads the file from the shared link.'], ['box', /(^|\.)box\.com$/i, 'Box', 'Claude opens the shared link and downloads the file.'], ['onedrive', /(^|\.)1drv\.ms$|(^|\.)onedrive\.live\.com$|(^|\.)sharepoint\.com$/i, 'OneDrive', 'Claude opens the shared link and downloads the file.'], ['wetransfer', /(^|\.)we\.tl$|(^|\.)wetransfer\.com$/i, 'WeTransfer', 'Claude downloads it before the transfer expires.'], ['youtube', /(^|\.)youtube\.com$|(^|\.)youtu\.be$/i, 'YouTube', 'Claude pulls the upload (unlisted links work too).'], ['vimeo', /(^|\.)vimeo\.com$/i, 'Vimeo', 'Claude pulls the video from the link.'], ['instagram', /(^|\.)instagram\.com$/i, 'Instagram', 'Claude pulls the posted reel.'], ['tiktok', /(^|\.)tiktok\.com$/i, 'TikTok', 'Claude pulls the posted video.'], ['loom', /(^|\.)loom\.com$/i, 'Loom', 'Claude downloads the recording.']];
    function x(e) {
        let t;
        try {
            t = new URL(String(e || '').trim());
        }
        catch {
            return null;
        }
        if (!/^https?:$/.test(t.protocol) || !t.hostname.includes('.'))
            return null;
        const n = t.hostname.replace(/^www\./, '');
        const r = /\.(mp4|mov|m4v|webm)$/i.test(t.pathname);
        const i = b.find(e => e[1].test(n));
        if (!i)
            return r ? { kind: 'direct', label: 'Direct .mp4', how: 'A file link: opened right here when the server allows it, otherwise Claude downloads it.', url: t.href, direct: t.href } : { kind: 'other', label: t.hostname, how: 'Claude opens the page and finds the video on it.', url: t.href };
        const a = { kind: i[0], label: i[2], how: i[3], url: t.href };
        if (i[0] === 'gdrive') {
            if (/\/folders\//.test(t.pathname))
                return { ...a, folder: true, how: 'A Drive folder: Claude checks each video in it.' };
            const e = (t.pathname.match(/\/d\/([\w-]{10,})/) || [])[1] || t.searchParams.get('id') || '';
            if (e) {
                a.id = e;
                a.direct = `https://drive.usercontent.google.com/download?id=${e}&export=download&confirm=t`;
            }
        }
        if (i[0] === 'dropbox') {
            const e = new URL(t.href);
            e.searchParams.delete('dl');
            e.searchParams.set('raw', '1');
            a.direct = e.href;
        }
        return a;
    }
    const S = { server: 'Claude Code Remote', tool: 'fire_trigger', id: cfg.qcTrigger };
    async function C(e) {
        if (!S.id)
            return { ok: false };
        let t = null;
        try {
            t = await window.claude?.use?.('mcp');
        }
        catch { }
        if (!t)
            return { ok: false };
        try {
            await t.callTool(S.server, S.tool, { trigger_id: S.id, text: `Agentix_Arena: qc ${e}` }, { cache: false });
            return { ok: true };
        }
        catch {
            return { ok: false };
        }
    }
    const w = e => [`Agentix_Arena QC request ${e.id}`, `Link: ${e.link} (${e.linkLabel || e.linkKind || 'link'})`, `Aspect: ${e.aspect || '9:16'}${e.code ? ` · Edit: ${e.code}` : ''}${e.requestedBy ? ` · Checked by: ${e.requestedBy}` : ''}`, e.script ? `Script: saved with the request (${e.script.split(/\s+/).filter(Boolean).length} words)` : 'Script: none given, so compare the captions with the speech', `Download the video, run the full Arena QC (claude/UGENTIC-QC-checklist.md) and write the report to Agentix_Arena, collection "qc", document ${e.id} (status "done").`].join(`
`);
    const T = (e, t) => e.status === 'queued' ? '<span class="pill st-ready">Queued</span>' : e.status === 'working' ? '<span class="pill st-editing">Checking</span>' : e.status === 'blocked' ? '<span class="pill st-qc">Needs file</span>' : e.verdict === 'pass' ? '<span class="pill st-delivered">Pass</span>' : `<span class="pill st-qc">${t ? 'Fix' : 'Fix needed'}</span>`;
    const E = e => !!e && (e.status === 'queued' || e.status === 'working' || e.status === 'blocked');
    function D(e) {
        const t = { queued: ['Waiting for Claude. Copy the request into any Claude chat in this project to run it now.'], working: ['Claude is downloading the video and running the checks. The report replaces this card.'], blocked: [e.note || 'Claude couldn\'t get the video from this link.'] }[e.status] || [''];
        return `<section class="panel qcreq"><div class="row"><h2>${c(e.linkLabel || 'Link')} check</h2>${T(e)}<span class="note">${c(e.requestedBy || '')}${e.requestedBy ? ' · ' : ''}${u(e.createdAt)}${e.code ? ' · ' + c(e.code) : ''}</span></div>
   <p class="${e.status === 'blocked' ? 'qcnote' : 'note'}">${c(t[0])}</p>
   <div class="qclink-src"><span class="qsrc on">${c(e.linkLabel || 'Link')}</span><a href="${c(e.link)}" target="_blank" rel="noopener">${c(e.link)}</a></div>
   <div class="copybox">${c(w(e))}</div>
   <div class="row"><button class="btn hot" type="button" data-qcreqcopy="${c(e.id)}">${p('copy')}Copy request for Claude</button><a class="btn" href="${c(e.link)}" target="_blank" rel="noopener">${p('link')}Open link</a></div></section>`;
    }
    function O(e) {
        if (e) {
            if (v.url) {
                URL.revokeObjectURL(v.url);
            }
            v.file = e;
            v.name = e.name;
            v.url = URL.createObjectURL(e);
            v.report = null;
            v.steps = [];
            v.req = null;
            s();
        }
    }
    async function k(e) {
        try {
            const t = new AbortController;
            const n = setTimeout(() => t.abort(), 1e4);
            const r = await fetch(e.direct, { signal: t.signal, credentials: 'omit' });
            clearTimeout(n);
            if (!r.ok)
                return null;
            const i = (r.headers.get('content-type') || '').toLowerCase();
            if (!/video|octet-stream|mp4|quicktime/.test(i) || +(r.headers.get('content-length') || 0) > 7e8)
                return null;
            const a = await r.blob();
            if (a.size < 1e4)
                return null;
            let o = '';
            try {
                o = decodeURIComponent(new URL(r.url || e.direct).pathname.split('/').pop() || '');
            }
            catch { }
            if (!/\.(mp4|mov|m4v|webm)$/i.test(o)) {
                o = `${e.label} video.mp4`;
            }
            return new File([a], o, { type: a.type || 'video/mp4' });
        }
        catch {
            return null;
        }
    }
    async function A(e) {
        const t = String(e ?? (a('#qcLink')?.value || '')).trim();
        v.link = t;
        const n = x(t);
        if (!n) {
            v.linkInfo = null;
            v.linkMsg = t ? 'That isn\'t a web link. Paste the full https:// link.' : 'Paste a link first.';
            s();
        }
        else {
            v.linkInfo = n;
            v.linkBusy = true;
            v.linkMsg = n.direct ? 'Trying to open the video right here…' : '';
            s();
            if (n.direct && !n.folder) {
                const e = await k(n);
                if (e) {
                    v.linkBusy = false;
                    v.linkMsg = `Opened from ${n.label}. Press Run QC.`;
                    v.fromLink = n.url;
                    O(e);
                    return;
                }
            }
            v.linkBusy = false;
            await ee(n);
        }
    }
    async function ee(e) {
        const t = a('#qcJob')?.value || '';
        const r = (a('#qcBy')?.value || v.by || '').trim();
        if (r) {
            v.by = r;
            try {
                localStorage.setItem('arena.qc.by', r);
            }
            catch { }
        }
        const o = a('#qcAsp')?.value || '9:16';
        const c = { id: 'qc_link_' + Date.now().toString(36) + d(), jobId: t, code: (i[t] || {}).code || '', file: `${e.label} link`, by: 'Claude', requestedBy: r, source: 'claude', status: 'queued', verdict: 'queued', createdAt: new Date().toISOString(), link: e.url, linkKind: e.kind, linkLabel: e.label, aspect: o, script: (a('#qcScript')?.value || '').trim().slice(0, 8e3), wantStoryboard: L(), metrics: { aspect: o }, issues: [], thumbs: {}, changes: [] };
        if (v.url) {
            URL.revokeObjectURL(v.url);
            v.url = null;
            v.file = null;
            v.name = '';
        }
        v.report = null;
        v.steps = [];
        v.req = c;
        let u = false;
        if (n)
            try {
                await n.collection('qc').doc(c.id).set(l(c));
                u = true;
            }
            catch { }
        const f = await C(c.id);
        v.linkMsg = f.ok ? 'Sent to Claude. The report appears here and in Claude\'s log when it\'s done.' : u ? 'Saved to Claude\'s log. Copy the request into a Claude chat to run it now.' : 'This view can\'t save the request. Copy it into a Claude chat to run it.';
        s();
    }
    const j = e => {
        if (e == null || !isFinite(e))
            return '—';
        const t = Math.floor(e / 60);
        const n = e - t * 60;
        return `${t}:${n < 10 ? '0' : ''}${n.toFixed(1)}`;
    };
    function te() {
        if (!v.sub && n)
            try {
                v.sub = n.collection('qc').orderBy('createdAt', 'desc').limit(200).onSnapshot(t => {
                    v.list = t.docs.map(e => ({ ...e.data(), id: e.id }));
                    if (v.req) {
                        const e = v.list.find(e => e.id === v.req.id);
                        if (e && (e.status !== v.req.status || e.verdict !== v.req.verdict)) {
                            v.req = e;
                            if (!E(e)) {
                                v.tab = 'claude';
                                v.open = e;
                                v.req = null;
                                v.linkMsg = 'Claude\'s report is in.';
                            }
                            s();
                        }
                    }
                    {
                        const t = v.list.filter(e => true);
                        const n = e.querySelector('[data-qctab="history"] .cnt');
                        const r = e.querySelector('[data-qctab="claude"] .cnt');
                        if (n) {
                            n.textContent = t.filter(e => e.source !== 'claude').length;
                        }
                        if (r) {
                            r.textContent = t.filter(e => e.source === 'claude').length;
                        }
                        const i = v.open && v.list.find(e => e.id === v.open.id);
                        if (i && v.tab !== 'check') {
                            v.open = i;
                        }
                        if (!v.running && v.tab !== 'check') {
                            s();
                        }
                    }
                }, () => { });
            }
            catch { }
    }
    function ne(e) {
        const t = [];
        String(e).replace(/\r/g, '').split(/\n\s*\n+/).forEach(e => {
            const n = e.match(/((?:\d+:)?\d+:\d+[.,]\d+)\s*-->\s*((?:\d+:)?\d+:\d+[.,]\d+)/);
            if (!n)
                return;
            const r = e.split(`
`);
            const i = r.findIndex(e => e.includes('-->'));
            const a = r.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').trim();
            if (a) {
                t.push({ start: h(n[1]), end: h(n[2]), text: a });
            }
        });
        return t;
    }
    function re(e, t) {
        return /\.srt$/i.test(e) ? g(t) : /\.vtt$/i.test(e) ? ne(t) : /<tt[\s>]/.test(t) ? _(t) : /-->/.test(t) ? ne(t) : [];
    }
    const M = e => String(e || '').toLowerCase().replace(/[’']/g, '\'').replace(/[^\p{L}\p{N}'$%.-]+/gu, ' ').replace(/(\w)[.](?=\s|$)/g, '$1').split(/\s+/).filter(Boolean);
    function N(e, t) {
        const n = M(e);
        const r = [];
        t.forEach((e, t) => M(e.text).forEach(e => r.push({ w: e, ci: t })));
        if (!n.length || !r.length)
            return [];
        const i = n.length;
        const a = r.length;
        if (i * a > 4e6)
            return [];
        const o = Array.from({ length: i + 1 }, () => new Uint16Array(a + 1));
        for (let e = i - 1; e >= 0; e--)
            for (let t = a - 1; t >= 0; t--)
                o[e][t] = n[e] === r[t].w ? o[e + 1][t + 1] + 1 : Math.max(o[e + 1][t], o[e][t + 1]);
        const s = [];
        let c = 0;
        let l = 0;
        for (; c < i && l < a;)
            if (n[c] === r[l].w) {
                c++;
                l++;
            }
            else {
                if (o[c + 1][l] >= o[c][l + 1]) {
                    s.push({ type: 'missing', w: n[c], ci: r[Math.min(l, a - 1)].ci });
                    c++;
                }
                else {
                    s.push({ type: 'extra', w: r[l].w, ci: r[l].ci });
                    l++;
                }
            }
        for (; c < i;) {
            s.push({ type: 'missing', w: n[c], ci: r[a - 1].ci });
            c++;
        }
        for (; l < a;) {
            s.push({ type: 'extra', w: r[l].w, ci: r[l].ci });
            l++;
        }
        const u = new Map;
        s.forEach(e => {
            const t = e.ci;
            if (!u.has(t)) {
                u.set(t, { missing: [], extra: [] });
            }
            u.get(t)[e.type].push(e.w);
        });
        return [...u.entries()].map(([e, n]) => {
            const r = t[e];
            const i = n.missing.length && n.extra.length;
            return { t: r.start, kind: 'Wording', sev: 'fail', msg: i ? `Caption says “${n.extra.join(' ')}” where the script says “${n.missing.join(' ')}”.` : n.missing.length ? `Missing from the captions: “${n.missing.join(' ')}”.` : `Not in the script: “${n.extra.join(' ')}”.`, fix: `Caption ${e + 1} should read the script exactly.`, cap: r.text };
        });
    }
    function ie(e, t) {
        const n = [];
        e.forEach((t, r) => {
            const i = t.end - t.start;
            const a = t.text.length;
            const o = t.text.split(/\s+/).length;
            if (a > y.capChars) {
                n.push({ t: t.start, kind: 'Captions', sev: 'warn', msg: `${a} characters in one caption (“${t.text}”).`, fix: 'Keep each caption to 1–4 words, ≤ 24 characters (house).', cap: t.text });
            }
            else {
                if (o > y.capWords) {
                    n.push({ t: t.start, kind: 'Captions', sev: 'warn', msg: `${o} words in one caption.`, fix: 'House captions are 1–4 words.', cap: t.text });
                }
            }
            if (i < y.capMinDur) {
                n.push({ t: t.start, kind: 'Timing', sev: 'warn', msg: `Caption on screen for only ${i.toFixed(2)} s.`, fix: 'Hold each caption at least 0.35 s or merge it with the next.', cap: t.text });
            }
            else {
                if (a / i > y.capCps) {
                    n.push({ t: t.start, kind: 'Timing', sev: 'warn', msg: `Reads at ${(a / i).toFixed(0)} characters per second.`, fix: 'Split it or hold it longer.', cap: t.text });
                }
            }
            const s = e[r + 1];
            if (s && s.start < t.end - .02) {
                n.push({ t: s.start, kind: 'Timing', sev: 'warn', msg: `Captions ${r + 1} and ${r + 2} overlap by ${(t.end - s.start).toFixed(2)} s.`, fix: 'End one caption where the next begins.', cap: s.text });
            }
        });
        if (e.length && t && e[e.length - 1].end > t + .2) {
            n.push({ t, kind: 'Timing', sev: 'warn', msg: 'Captions run past the end of the video.', fix: 'Trim the last caption to the video length.' });
        }
        return n;
    }
    function P(e) {
        const t = e.sampleRate;
        const n = Math.min(2, e.numberOfChannels);
        const r = Math.round(t * .1);
        const i = Math.floor(e.length / r);
        const a = new Float64Array(i);
        let o = 0;
        let s = 0;
        let c = 0;
        const l = [1.53512485958697, -2.69169618940638, 1.19839281085285];
        const u = [-1.69065929318241, .73248077421585];
        const d = [1, -2, 1];
        const f = [-1.99004745483398, .99007225036621];
        for (let t = 0; t < n; t++) {
            const n = e.getChannelData(t);
            let p = 0;
            let m = 0;
            let h = 0;
            let g = 0;
            let _ = 0;
            let v = 0;
            let y = 0;
            let b = 0;
            for (let e = 0; e < i; e++) {
                let i = 0;
                const x = (e + 1) * r;
                for (let a = e * r; a < x; a++) {
                    const e = n[a];
                    const r = e < 0 ? -e : e;
                    if (r > o) {
                        o = r;
                        s = a;
                        c = t;
                    }
                    const x = l[0] * e + l[1] * p + l[2] * m - u[0] * h - u[1] * g;
                    m = p;
                    p = e;
                    g = h;
                    h = x;
                    const S = d[0] * x + d[1] * y + d[2] * b - f[0] * _ - f[1] * v;
                    b = y;
                    y = x;
                    v = _;
                    _ = S;
                    i += S * S;
                }
                a[e] += i;
            }
        }
        const p = [];
        for (let e = 0; e + 3 < i; e++) {
            const t = (a[e] + a[e + 1] + a[e + 2] + a[e + 3]) / (4 * r);
            p.push(t);
        }
        const m = e => -.691 + 10 * Math.log10(e || 1e-12);
        const h = p.filter(e => m(e) > -70);
        if (!h.length)
            return { lufs: -1 / 0, peak: 20 * Math.log10(o || 1e-9), lead: 0 };
        const g = m(h.reduce((e, t) => e + t, 0) / h.length) - 10;
        const _ = h.filter(e => m(e) > g);
        const v = m(_.reduce((e, t) => e + t, 0) / _.length);
        let y = o;
        const b = e.getChannelData(c);
        for (let e = Math.max(1, s - 64); e < Math.min(b.length - 2, s + 64); e++) {
            const t = b[e - 1];
            const n = b[e];
            const r = b[e + 1];
            const i = b[e + 2];
            for (let e of [.25, .5, .75]) {
                const a = .5 * (2 * n + (-t + r) * e + (2 * t - 5 * n + 4 * r - i) * e * e + (-t + 3 * n - 3 * r + i) * e * e * e);
                const o = Math.abs(a);
                if (o > y) {
                    y = o;
                }
            }
        }
        let x = 0;
        for (let e = 0; e < p.length; e++)
            if (m(p[e]) > -40) {
                x = e * .1;
                break;
            }
        return { lufs: v, peak: 20 * Math.log10(o || 1e-9), tp: 20 * Math.log10(y || 1e-9), lead: x };
    }
    async function F(e, t) {
        if (e.size > 7e8)
            return { skip: 'File over 700 MB: loudness skipped.' };
        const n = await e.arrayBuffer();
        const r = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        return r ? P(await new r(2, Math.max(48e3, Math.ceil((t || 1) * 48e3)), 48e3).decodeAudioData(n)) : { skip: 'This browser can\'t decode audio.' };
    }
    function I(e, t) {
        return new Promise(n => {
            let r = false;
            const i = () => {
                if (!r) {
                    r = true;
                    e.removeEventListener('seeked', i);
                    n();
                }
            };
            e.addEventListener('seeked', i);
            e.currentTime = t;
            setTimeout(i, 1500);
        });
    }
    async function ae(e, t, n, r, i) {
        const a = document.createElement('video');
        a.muted = true;
        a.playsInline = true;
        a.preload = 'auto';
        a.src = e;
        await new Promise(e => {
            a.onloadeddata = e;
            a.onerror = e;
            setTimeout(e, 8e3);
        });
        const o = Math.max(16, Math.round(36 * r / (n || 1)));
        const s = document.createElement('canvas');
        s.width = 36;
        s.height = o;
        const c = s.getContext('2d', { willReadFrequently: true });
        const l = Math.max(.2, t / 450);
        const u = [];
        for (let e = .05; e < t - .05; e += l)
            u.push(+e.toFixed(3));
        let d = null;
        const f = [];
        for (let e = 0; e < u.length; e++) {
            await I(a, u[e]);
            try {
                c.drawImage(a, 0, 0, 36, o);
            }
            catch { }
            const t = c.getImageData(0, 0, 36, o).data;
            const n = new Float32Array(36 * o);
            for (let e = 0; e < n.length; e++)
                n[e] = (.299 * t[e * 4] + .587 * t[e * 4 + 1] + .114 * t[e * 4 + 2]) / 255;
            let r = 0;
            if (d) {
                for (let e = 0; e < n.length; e++)
                    r += Math.abs(n[e] - d[e]);
                r /= n.length;
            }
            f.push(r);
            d = n;
            if (e % 10 == 0 && i) {
                i(e / u.length);
            }
        }
        const p = [];
        for (let e = 1; e < f.length - 1; e++) {
            const t = f.slice(Math.max(1, e - 6), e + 7).filter((e, t) => true).sort((e, t) => e - t);
            const n = t[Math.floor(t.length / 2)] || 0;
            if (f[e] > .075 && f[e] >= f[e - 1] && f[e] >= f[e + 1] && f[e] > 2.2 * n) {
                p.push(u[e]);
            }
        }
        return { v: a, cuts: p, step: l };
    }
    async function oe(e, t, n) {
        await I(e, t);
        const r = n;
        const i = Math.round(n * e.videoHeight / (e.videoWidth || 1));
        const a = document.createElement('canvas');
        a.width = r;
        a.height = i;
        a.getContext('2d').drawImage(e, 0, 0, r, i);
        return a;
    }
    const se = (e, t = .82) => new Promise(n => e.toBlob(e => n(e), 'image/jpeg', t));
    function ce(e, t) {
        const n = e.find(e => t >= e.start - .05 && t < e.end + .05);
        return n ? n.text : '';
    }
    function le(e, t) {
        return e.filter(e => e.end > t - 1.6 && e.start < t + 1.6).map(e => e.text).join(' ');
    }
    async function ue() {
        if (v.running || !v.file)
            return;
        v.running = true;
        const e = a('#qcAsp')?.value || '9:16';
        const t = (a('#qcScript')?.value || '').trim();
        const o = (a('#qcBy')?.value || '').trim();
        if (o) {
            v.by = o;
            try {
                localStorage.setItem('arena.qc.by', o);
            }
            catch { }
        }
        const c = v.steps = [['meta', 'Reading the file'], ['frames', 'Finding cuts and shot lengths'], ['audio', 'Measuring loudness and peak'], ['caps', 'Checking captions against the script'], ['text', 'Claude: spelling and grammar'], ['visual', 'Claude: on-screen text, face, safe zones, B-roll and timing'], ['save', 'Saving the report']].map(([e, t]) => ({ k: e, n: t, state: 'todo', note: '' }));
        const u = (e, t, n = '') => {
            const r = c.find(t => t.k === e);
            r.state = t;
            r.note = n;
            const i = a('#qcSteps');
            if (i) {
                i.innerHTML = de();
            }
        };
        s();
        const f = [];
        const p = {};
        let m = null;
        const h = {};
        try {
            u('meta', 'run');
            const o = document.createElement('video');
            o.preload = 'metadata';
            o.src = v.url;
            await new Promise(e => {
                o.onloadedmetadata = e;
                o.onerror = e;
                setTimeout(e, 8e3);
            });
            p.dur = o.duration || 0;
            p.w = o.videoWidth || 0;
            p.h = o.videoHeight || 0;
            const s = p.w && p.h ? p.w / p.h : 0;
            const c = { "9:16": 9 / 16, "4:5": .8, "1:1": 1, "16:9": 16 / 9 }[e] || 9 / 16;
            p.aspect = e;
            if (s && Math.abs(s - c) > .02) {
                f.push({ t: 0, kind: 'Format', sev: 'fail', msg: `Frame is ${p.w}×${p.h}; this edit is ${e}.`, fix: `Export at ${e === '16:9' ? '1920×1080' : e === '4:5' ? '1080×1350' : e === '1:1' ? '1080×1080' : '1080×1920'}.` });
            }
            else {
                if (Math.min(p.w, p.h) < 1080) {
                    f.push({ t: 0, kind: 'Format', sev: 'warn', msg: `Exported at ${p.w}×${p.h}.`, fix: 'Export at full 1080 width.' });
                }
            }
            u('meta', 'ok', `${j(p.dur)} · ${p.w}×${p.h}`);
            u('frames', 'run');
            m = await ae(v.url, p.dur, p.w, p.h, e => u('frames', 'run', Math.round(e * 100) + '%'));
            const g = m.cuts;
            p.cuts = g.length;
            p.cutsMin = p.dur ? +(g.length / (p.dur / 60)).toFixed(1) : 0;
            const _ = [0, ...g, p.dur];
            let b = 0;
            let x = 0;
            for (let e = 1; e < _.length; e++) {
                const t = _[e] - _[e - 1];
                if (t > b) {
                    b = t;
                    x = _[e - 1];
                }
            }
            p.longest = +b.toFixed(1);
            const S = e !== '16:9';
            if (S && p.dur > 12 && (p.cutsMin < y.cutsLo || p.cutsMin > y.cutsHi)) {
                f.push({ t: 0, kind: 'Pace', sev: 'warn', msg: `${p.cutsMin} cuts per minute.`, fix: 'House Shorts run 20–27 (posted median 25).' });
            }
            if (S && b > y.longShot) {
                f.push({ t: x, kind: 'Pace', sev: 'warn', msg: `One shot holds ${b.toFixed(1)} s.`, fix: 'Add a cut, a push-in or a B-roll beat inside it.', grab: x + b / 2 });
            }
            u('frames', 'ok', `${p.cuts} cuts · ${p.cutsMin}/min · longest ${p.longest} s`);
            u('audio', 'run');
            try {
                const e = await F(v.file, p.dur);
                if (e.skip) {
                    u('audio', 'skip', e.skip);
                }
                else {
                    p.lufs = +e.lufs.toFixed(1);
                    p.peak = +e.tp.toFixed(1);
                    p.lead = +e.lead.toFixed(1);
                    if (Math.abs(p.lufs - y.lufs) > y.lufsTol) {
                        f.push({ t: 0, kind: 'Loudness', sev: Math.abs(p.lufs - y.lufs) > 3 ? 'fail' : 'warn', msg: `Integrated loudness ${p.lufs} LUFS.`, fix: 'Master to −14 LUFS integrated.' });
                    }
                    if (p.peak > y.peak) {
                        f.push({ t: 0, kind: 'Loudness', sev: p.peak > 0 ? 'fail' : 'warn', msg: `Peak ${p.peak} dBTP (approx.).`, fix: 'Limit to −1 dBTP.' });
                    }
                    if (p.lead > .5) {
                        f.push({ t: 0, kind: 'Timing', sev: 'warn', msg: `${p.lead} s before any sound.`, fix: 'ANIK talks from 0.0 s; trim the head.' });
                    }
                    u('audio', 'ok', `${p.lufs} LUFS · peak ${p.peak} dBTP`);
                }
            }
            catch {
                u('audio', 'skip', 'Couldn\'t decode the audio in this browser.');
            }
            u('caps', 'run');
            const C = v.caps;
            p.caps = C.length;
            if (C.length) {
                const e = ie(C, p.dur);
                f.push(...e);
                let n = [];
                if (t) {
                    n = N(t, C);
                }
                f.push(...n);
                p.wording = n.length;
                u('caps', 'ok', `${C.length} captions · ${e.length} rule notes · ${t ? n.length + ' wording differences' : 'no script to compare'}`);
            }
            else
                u('caps', 'skip', 'No caption file. Add the .srt to check wording and timing.');
            const w = r ? await r.limits().catch(() => null) : null;
            if (r && C.length) {
                u('text', 'run');
                try {
                    const e = C.map((e, t) => `${t + 1} [${j(e.start)}] ${e.text}`).join(`
`);
                    const n = await r.json(claudeText('qcCaptions', { script: t ? claudeText('qcScript', { script: String(t.slice(0, 6e3)) }) : '', captions: String(e.slice(0, 9e3)) }), { modelTier: 'default' });
                    const i = (n && n.issues || []).filter(e => e && e.n);
                    i.forEach(e => {
                        const t = C[(+e.n || 1) - 1];
                        if (t) {
                            f.push({ t: t.start, kind: e.kind || 'Spelling', sev: 'fail', msg: `“${e.text || t.text}” in caption ${e.n}.`, fix: e.fix ? `Should read: “${e.fix}”.` : '', cap: t.text, by: 'claude' });
                        }
                    });
                    u('text', 'ok', i.length ? `${i.length} found` : 'No spelling or grammar issues');
                }
                catch (e) {
                    u('text', 'skip', e?.code === 'not_granted' ? 'Claude was declined for this page.' : 'Claude couldn\'t check just now.');
                }
            }
            else
                u('text', 'skip', r ? 'Needs a caption file.' : 'Claude isn\'t available in this view.');
            const T = Math.min(16, w?.images?.maxCount || 0);
            let E = [.15, ...m.cuts.map(e => e + .3)];
            if (E.length > (T || 10)) {
                const e = (T || 10) - 1;
                const t = [];
                for (let n = 0; n < e; n++)
                    t.push(E[1 + Math.floor(n * (E.length - 1) / e)]);
                E = [.15, ...t];
            }
            E = E.filter(e => e < p.dur - .05).slice(0, T || 10);
            const D = [];
            for (let e of E) {
                const t = await oe(m.v, e, T ? 540 : 120);
                D.push({ t: e, c: t });
                const n = document.createElement('canvas');
                n.width = 96;
                n.height = Math.round(96 * t.height / t.width);
                n.getContext('2d').drawImage(t, 0, 0, n.width, n.height);
                h[e.toFixed(2)] = n.toDataURL('image/jpeg', .55);
            }
            if (r && T) {
                u('visual', 'run');
                try {
                    const t = [];
                    for (let e of D)
                        t.push(await se(e.c));
                    const n = D.map((e, t) => `Frame ${t + 1} · ${j(e.t)} · caption file says: "${ce(C, e.t) || '(none)'}" · spoken around it: "${le(C, e.t).slice(0, 220) || '(no captions given)'}"`).join(`
`);
                    const i = await r.json(claudeText('qcFrames', { aspect: String(e), count: String(D.length), notes: String(n) }), { images: t, modelTier: 'default' });
                    const a = (i && i.issues || []).filter(e => e && e.frame && D[(+e.frame || 1) - 1]);
                    a.forEach(e => {
                        const t = D[(+e.frame || 1) - 1];
                        f.push({ t: t.t, kind: e.kind || 'Placement', sev: e.sev === 'warn' ? 'warn' : 'fail', msg: String(e.msg || ''), fix: String(e.fix || ''), frame: t.t.toFixed(2), by: 'claude' });
                    });
                    p.visualSummary = i && i.summary ? String(i.summary) : '';
                    u('visual', 'ok', a.length ? `${a.length} found in ${D.length} frames` : `${D.length} frames read, nothing to fix`);
                }
                catch (e) {
                    u('visual', 'skip', e?.code === 'not_granted' ? 'Claude was declined for this page.' : e?.code === 'images_unavailable' ? 'Images can\'t be sent from this view.' : 'Claude couldn\'t read the frames just now.');
                }
            }
            else
                u('visual', 'skip', r ? 'This view can\'t send frames to Claude.' : 'Claude isn\'t available in this view.');
            f.forEach(e => {
                if (!e.frame) {
                    const t = Object.keys(h).map(Number).filter(t => t <= e.t + .4).pop();
                    if (t != null) {
                        e.frame = t.toFixed(2);
                    }
                }
                e.status = 'open';
            });
            f.sort((e, t) => (e.sev === t.sev ? 0 : e.sev === 'fail' ? -1 : 1) || e.t - t.t);
            const O = { id: 'qc_' + Date.now().toString(36) + d(), jobId: a('#qcJob')?.value || '', code: (i[a('#qcJob')?.value] || {}).code || '', file: v.name, by: v.by || '', source: 'editor', createdAt: new Date().toISOString(), metrics: p, issues: f, thumbs: h, verdict: f.some(e => e.sev === 'fail') ? 'fix' : 'pass', changes: [], ...v.fromLink ? { link: v.fromLink, linkLabel: v.linkInfo && v.linkInfo.label || 'Link' } : {} };
            if (L() && m && m.v && p.dur)
                try {
                    u('save', 'run', 'Building the storyboard');
                    O.storyboard = await ge(m, p, C, f);
                    if (O.storyboard.total > O.storyboard.length) {
                        p.storyboardNote = `${O.storyboard.length} of ${O.storyboard.total} shots shown`;
                    }
                    O.storyboard = [...O.storyboard];
                }
                catch { }
            O.version = v.list.filter(e => e.jobId === O.jobId && O.jobId).length + 1;
            v.report = O;
            v.open = O;
            u('save', 'run');
            if (n)
                try {
                    await n.collection('qc').doc(O.id).set(l(O));
                    u('save', 'ok', 'Saved to QC history');
                }
                catch (e) {
                    u('save', 'skip', e?.code === 'invalid_argument' ? 'Too large to save; the report stays on this page.' : 'Couldn\'t save; the report stays on this page.');
                }
            else
                u('save', 'skip', 'Saving isn\'t available in this view.');
        }
        catch (e) {
            console.log('[QC]', e);
            const t = c.find(e => e.state === 'run');
            if (t) {
                t.state = 'skip';
                t.note = 'Stopped: ' + (e?.message || 'error');
            }
        }
        v.running = false;
        s();
    }
    function de() {
        return v.steps.map(e => `<li class="qcs-${e.state}"><span class="qcs-dot">${e.state === 'ok' ? p('check') : e.state === 'skip' ? '–' : e.state === 'run' ? '<i class="spin"></i>' : ''}</span><span>${c(e.n)}</span><span class="note">${c(e.note)}</span></li>`).join('');
    }
    const fe = { Wording: 'script', Spelling: 'script', Grammar: 'script', Name: 'script', "Text on face": 'x', "Safe zone": 'expand', "B-roll": 'film', Placement: 'layers', Timing: 'clock', Captions: 'captions', Loudness: 'sliders', Pace: 'timeline', Format: 'box' };
    function pe(e) {
        if (!e)
            return '';
        if (E(e))
            return D(e);
        const t = e.metrics || {};
        const n = e.issues.filter(e => e.sev === 'fail');
        const r = e.issues.filter(e => e.sev === 'warn');
        const i = e.issues.filter(e => e.status === 'open').length;
        const a = [['Length', j(t.dur), ''], ['Frame', t.w ? `${t.w}×${t.h}` : '—', ''], ['Loudness', t.lufs != null && isFinite(t.lufs) ? `${t.lufs} LUFS` : '—', t.lufs != null && Math.abs(t.lufs + 14) <= 1 ? 'ok' : t.lufs == null ? '' : 'bad'], ['Peak', t.peak == null ? '—' : `${t.peak} dBTP`, t.peak == null ? '' : t.peak <= -1 ? 'ok' : 'bad'], ['Cuts / min', t.cutsMin ?? '—', t.cutsMin != null && t.aspect !== '16:9' ? t.cutsMin >= y.cutsLo && t.cutsMin <= y.cutsHi ? 'ok' : 'bad' : ''], ['Longest shot', t.longest == null ? '—' : t.longest + ' s', t.longest != null && t.aspect !== '16:9' ? t.longest <= y.longShot ? 'ok' : 'bad' : ''], ['Captions', t.caps || 'none', ''], [t.wordingVs === 'speech' ? 'Wording vs speech' : 'Wording vs script', t.wording == null ? '—' : t.wording ? t.wording + ' differ' : 'exact', t.wording == null ? '' : t.wording ? 'bad' : 'ok']];
        return `<section class="panel qcrep"><div class="row"><h2>${c(e.file || 'Report')}</h2>${T(e)}<span class="note">${c(e.source === 'claude' ? 'Claude' : e.by || 'Editor')} · ${u(e.createdAt)}${e.code ? ' · ' + c(e.code) : ''}${e.version ? ' · v' + e.version : ''}</span><span class="spacer"></span><button class="btn small" type="button" id="qcCopy">${p('copy')}Copy for Slack</button></div>
   ${e.link ? `<div class="qclink-src"><span class="qsrc on">${c(e.linkLabel || 'Link')}</span><a href="${c(e.link)}" target="_blank" rel="noopener">${c(e.link)}</a>${e.resolved ? `<span class="note">· checked ${e.resolved.url ? `<a href="${c(e.resolved.url)}" target="_blank" rel="noopener">${c(e.resolved.label || 'the file')}</a>` : c(e.resolved.label || '')}</span>` : ''}</div>` : ''}${e.note ? `<p class="qcnote">${c(e.note)}</p>` : ''}
   <div class="qcmet">${a.map(([e, t, n]) => `<div class="qm ${n}"><span class="eyebrow">${e}</span><b>${c(String(t))}</b></div>`).join('')}</div>
   ${t.visualSummary ? `<p class="note">Claude: ${c(t.visualSummary)}</p>` : ''}
   ${_e(e)}
   <h3 class="qch">${n.length} to fix · ${r.length} to look at · ${i} open</h3>
   ${e.issues.length ? `<ol class="qclist">${e.issues.map((t, n) => `<li class="qi ${t.sev} ${t.status === 'open' ? '' : 'closed'}"><button type="button" class="qi-t" data-qcseek="${t.t}" aria-label="Go to ${j(t.t)}">${t.frame && e.thumbs?.[t.frame] ? `<img src="${e.thumbs[t.frame]}" alt="">` : ''}<span class="mono">${j(t.t)}</span></button>
     <div class="qi-b"><div class="qi-h"><span class="qtag">${p(fe[t.kind] || 'qc')}${c(t.kind)}</span>${t.by === 'claude' ? '<span class="note">found by Claude</span>' : ''}</div><p>${c(t.msg)}</p>${t.fix ? `<p class="note">${c(t.fix)}</p>` : ''}</div>
     <select class="inp qi-s" data-qcst="${n}" aria-label="Status">${[['open', 'Open'], ['fixed', 'Fixed'], ['ok', 'OK as is']].map(([e, n]) => `<option value="${e}" ${t.status === e ? 'selected' : ''}>${n}</option>`).join('')}</select></li>`).join('')}</ol>` : '<p class="muted">Nothing to fix. Every check passed.</p>'}
   ${(e.changes || []).length ? `<h3 class="qch">Changes made</h3><ul class="qcchg">${e.changes.map(e => `<li>${c(e)}</li>`).join('')}</ul>` : ''}</section>`;
    }
    const L = () => {
        if (v.sb != null)
            return !!v.sb;
        try {
            return localStorage.getItem('arena.qc.sb') !== '0';
        }
        catch {
            return true;
        }
    };
    const me = ['Format', 'Loudness'];
    function he(e, t) {
        if (Array.isArray(t.issues))
            return t.issues.map(t => e.issues[t]).filter(Boolean);
        const n = t.t + (t.dur || 0);
        return e.issues.filter(e => !(e.t === 0 && me.includes(e.kind)) && e.t >= t.t - .02 && e.t < n - .02);
    }
    async function ge(e, t, n, r) {
        const i = [0, ...e.cuts, t.dur];
        let a = [];
        for (let e = 0; e < i.length - 1; e++) {
            const t = i[e + 1] - i[e];
            if (t > .2) {
                a.push({ t: i[e], dur: t });
            }
        }
        const o = a.length;
        if (a.length > 36) {
            const e = new Set(a.filter(e => r.some(t => !(t.t === 0 && me.includes(t.kind)) && t.t >= e.t && t.t < e.t + e.dur)).slice(0, 36));
            const t = a.filter(t => !e.has(t));
            const n = Math.max(0, 36 - e.size);
            for (let r = 0; r < n; r++)
                e.add(t[Math.floor(r * t.length / n)]);
            a = a.filter(t => e.has(t));
        }
        const s = [0, ...e.cuts];
        const c = [];
        for (let r of a) {
            const i = Math.min(t.dur - .05, r.t + Math.min(.35, r.dur / 2));
            const a = await oe(e.v, i, 140);
            const o = n.filter(e => e.end > r.t + .02 && e.start < r.t + r.dur - .02).map(e => e.text).join(' ').replace(/\s+/g, ' ').trim();
            c.push({ n: s.findIndex(e => Math.abs(e - r.t) < .001) + 1 || c.length + 1, t: +r.t.toFixed(2), dur: +r.dur.toFixed(2), cap: o.slice(0, 90), thumb: a.toDataURL('image/jpeg', .5) });
        }
        c.total = o;
        return c;
    }
    function _e(e) {
        const t = Array.isArray(e.storyboard) ? e.storyboard.filter(e => e && isFinite(e.t)) : [];
        if (!t.length)
            return '';
        t.reduce((e, t) => e + (+t.dur || 0), 0);
        const n = t => {
            const n = he(e, t).filter(e => e.status === 'open');
            return n.some(e => e.sev === 'fail') ? 'fail' : n.length ? 'warn' : '';
        };
        const r = e.metrics || {};
        return `<div class="qcsb" style="${r.w && r.h ? `--ar:${r.w}/${r.h}` : ''}"><div class="row"><h3 class="qch" style="margin:0">Storyboard · ${t.length} shot${t.length === 1 ? '' : 's'}</h3><span class="note">${c((e.metrics || {}).storyboardNote || 'Tap a shot to jump to it')}</span><span class="spacer"></span><span class="qcsb-leg"><i class="fail"></i>to fix<i class="warn"></i>to look at</span></div>
    <div class="qcsb-bar" aria-hidden="true">${t.map(e => `<i class="${n(e)}" style="flex:${Math.max(.2, +e.dur || .2)} 1 0" title="Shot ${e.n} · ${j(e.t)} · ${(+e.dur || 0).toFixed(1)} s"></i>`).join('')}</div>
    <div class="qcsb-grid">${t.map(t => {
            const r = he(e, t).filter(e => e.status === 'open');
            const i = r.filter(e => e.sev === 'fail').length;
            const a = r.length - i;
            return `<button type="button" class="qcsb-c ${n(t)}" data-qcseek="${t.t}" title="${c(r.map(e => e.kind + ': ' + e.msg).join(' · ') || 'No issues in this shot')}"><span class="qcsb-im">${t.thumb ? `<img src="${t.thumb}" alt="" loading="lazy">` : ''}${i ? `<b class="fail">${i}</b>` : ''}${a ? `<b class="warn">${a}</b>` : ''}${t.kind ? `<em>${c(t.kind)}</em>` : ''}</span><span class="qcsb-m mono">${String(t.n).padStart(2, '0')} · ${Math.floor(t.t / 60)}:${String(Math.floor(t.t % 60)).padStart(2, '0')} · ${(+t.dur || 0).toFixed(1)}s</span><span class="qcsb-t">${c(t.cap || '')}</span></button>`;
        }).join('')}</div></div>`;
    }
    function ve(e) {
        const t = e.metrics || {};
        return (e.link ? `Source: ${e.link}\n` : '') + `QC · ${e.code ? e.code + ' · ' : ''}${e.file} · ${e.verdict === 'pass' ? 'PASS' : 'FIX NEEDED'}\n${j(t.dur)} · ${t.w}×${t.h} · ${t.lufs ?? '—'} LUFS · peak ${t.peak ?? '—'} dBTP · ${t.cutsMin ?? '—'} cuts/min\n` + e.issues.filter(e => e.status === 'open').map(e => `• ${j(e.t)} ${e.kind}: ${e.msg}${e.fix ? ' → ' + e.fix : ''}`).join(`
`);
    }
    function ye(e) {
        const t = (e && e.issues || []).length;
        return v.revCur >= 0 && v.revCur < t ? `Issue ${v.revCur + 1} of ${t} · ${j(e.issues[v.revCur].t)}` : t ? `${t} issues · click one to jump to it` : 'No issues';
    }
    function be(e) {
        const t = v.rev && v.rev.id === e.id && v.rev.url;
        const n = e.aspect || e.metrics && e.metrics.aspect || '9:16';
        const r = (e.issues || []).length;
        return `<div class="qcrev ${n === '16:9' ? 'wide' : ''}" id="qcRev"><section class="panel qcrev-play">${t ? `<video id="qcVideo" src="${v.rev.url}" controls playsinline preload="metadata"></video>
    <div class="row qcrev-nav"><button class="btn small prev" type="button" data-qcstep="-1" ${r ? '' : 'disabled'}>${p('arrow')}Previous</button><span class="mono note" id="qcRevPos">${c(ye(e))}</span><button class="btn small" type="button" data-qcstep="1" ${r ? '' : 'disabled'}>Next${p('arrow')}</button></div>
    <div class="row"><span class="note qcrev-file">${p('film')}${c(v.rev.name)}</span><span class="spacer"></span><label class="btn small" for="qcRevPick">Change video</label></div>` : `<div class="qcph qcrev-drop" id="qcRevDrop"><span class="eico">${p('play')}</span><strong>Load the video to review</strong><span class="note">Drop the file here or choose it. It stays on this computer. Then click any issue, or use Previous / Next, to jump to it.</span><label class="btn hot" for="qcRevPick">${p('film')}Choose video</label>${e.link ? `<a class="btn small" href="${c(e.link)}" target="_blank" rel="noopener">${p('link')}Open the ${c(e.linkLabel || 'source')} link</a>` : ''}</div>`}
   <input type="file" id="qcRevPick" accept="video/*,.mp4,.mov,.m4v,.webm" hidden></section><div class="qcrev-rep">${pe(e)}</div></div>`;
    }
    function xe() {
        const e = a('#qcRoot');
        return e ? [...e.querySelectorAll('.qclist .qi')] : [];
    }
    function Se() {
        xe().forEach((e, t) => e.classList.toggle('qi-cur', t === v.revCur));
        const e = a('#qcRevPos');
        if (e && v.open) {
            e.textContent = ye(v.open);
        }
    }
    function Ce(e, t) {
        const n = v.open;
        if (!n || !n.issues || !n.issues.length)
            return;
        v.revCur = e;
        Se();
        const r = a('#qcVideo');
        if (r)
            try {
                r.currentTime = +n.issues[e].t || 0;
            }
            catch { }
        if (t) {
            const t = xe()[e];
            if (t) {
                t.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
        }
    }
    function we(e) {
        const t = v.open;
        if (!t || !t.issues || !t.issues.length)
            return;
        const n = t.issues.length;
        Ce(v.revCur < 0 ? e > 0 ? 0 : n - 1 : (v.revCur + e + n) % n, true);
    }
    function Te() {
        requestAnimationFrame(() => {
            const e = a('#qcRev');
            if (e) {
                e.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });
    }
    function Ee(e) {
        const t = v.open;
        if (e && t && (/^video\//.test(e.type) || /\.(mp4|mov|m4v|webm)$/i.test(e.name))) {
            if (v.rev && v.rev.url) {
                URL.revokeObjectURL(v.rev.url);
            }
            v.rev = { id: t.id, url: URL.createObjectURL(e), name: e.name };
            v.vt = null;
            s();
            Te();
            if (v.revCur >= 0) {
                setTimeout(() => Ce(v.revCur, false), 300);
            }
        }
    }
    function De() {
        const e = a('#qcRevPick');
        if (e) {
            e.onchange = () => Ee(e.files[0]);
        }
        const t = a('#qcRevDrop');
        if (t) {
            t.addEventListener('dragover', e => {
                e.preventDefault();
                t.classList.add('over');
            });
            t.addEventListener('dragleave', () => t.classList.remove('over'));
            t.addEventListener('drop', e => {
                e.preventDefault();
                t.classList.remove('over');
                const n = [...e.dataTransfer?.files || []].find(e => /^video\//.test(e.type) || /\.(mp4|mov|m4v|webm)$/i.test(e.name));
                if (n) {
                    Ee(n);
                }
            });
        }
        const n = a('#qcVideo');
        if (n) {
            const e = n.getAttribute('src');
            const t = v.vt;
            if (t && t.src === e && t.t > 0) {
                n.addEventListener('loadedmetadata', () => {
                    try {
                        n.currentTime = t.t;
                    }
                    catch { }
                    if (t.p) {
                        n.play().catch(() => { });
                    }
                }, { once: true });
            }
            const r = () => {
                v.vt = { src: e, t: n.currentTime, p: !n.paused };
            };
            n.addEventListener('timeupdate', r);
            n.addEventListener('pause', r);
            n.addEventListener('play', r);
            n.addEventListener('seeked', r);
        }
        if (v.revCur >= 0) {
            Se();
        }
    }
    function Oe() {
        te();
        const e = v.list.filter(e => true);
        const t = e.filter(e => e.source !== 'claude');
        const n = e.filter(e => e.source === 'claude');
        const a = `<div class="toolbar"><div class="seg" role="group" aria-label="QC"><button type="button" data-qctab="check" aria-pressed="${v.tab === 'check'}">${p('qc')}Check a video</button><button type="button" data-qctab="history" aria-pressed="${v.tab === 'history'}">${p('clock')}History<span class="cnt">${t.length}</span></button><button type="button" data-qctab="claude" aria-pressed="${v.tab === 'claude'}">${p('spark')}Claude's log<span class="cnt">${n.length}</span></button></div></div>`;
        let s = '';
        if (v.tab === 'check') {
            const e = v.script == null ? '' : v.script;
            const t = v.asp || '9:16';
            s = `<div class="qcgrid"><section class="panel"><h2>The cut</h2>
      <div class="drop qcdrop" id="qcDrop"><label class="btn hot" for="qcPick">${p('film')}Choose video</label><input type="file" id="qcPick" accept="video/*,.mp4,.mov" hidden><div><strong>${v.name ? c(v.name) : 'Drop the edited video'}</strong><p class="note">Stays on this computer. Only the frames Claude reads are sent to Claude.</p></div></div>
      <div class="qclink"><label class="lab" for="qcLink">Or paste a link</label>
       <div class="qclink-row"><input class="inp" id="qcLink" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="Frame.io, Google Drive, Dropbox, Box, OneDrive, WeTransfer, YouTube or a .mp4 link" value="${c(v.link)}"><button class="btn" type="button" id="qcLinkGo" ${v.linkBusy ? 'disabled' : ''}>${p('link')}${v.linkBusy ? 'Opening…' : 'Check link'}</button></div>
       <div class="qcsrcs" aria-hidden="true">${['Frame.io', 'Google Drive', 'Dropbox', 'Box', 'OneDrive', 'WeTransfer', 'YouTube', 'Vimeo', 'Direct .mp4'].map(e => `<span class="qsrc ${v.linkInfo && v.linkInfo.label === e ? 'on' : ''}">${e}</span>`).join('')}</div>
       ${v.linkInfo ? `<p class="note"><b>${c(v.linkInfo.label)}</b> · ${c(v.linkInfo.how)}</p>` : ''}${v.linkMsg ? `<p class="note" role="status">${c(v.linkMsg)}</p>` : ''}</div>
      <div class="field"><label for="qcCapPick">Captions file (.srt, .vtt or .xml) <span class="note">${v.capName ? c(v.capName) + ' · ' + v.caps.length + ' captions' : 'optional, needed for wording and spelling'}</span></label><input class="inp" type="file" id="qcCapPick" accept=".srt,.vtt,.xml,.ttml"></div>
      <div class="field"><label for="qcScript">Script <span class="note">paste it to check the exact wording</span></label><textarea class="inp" id="qcScript" rows="4" placeholder="Paste the final script">${c(e)}</textarea></div>
      <div class="grid2">${`<div class="field"><label for="qcJob">Edit (optional)</label><select class="inp" id="qcJob"><option value="">Any video</option>${Object.values(i).map(e => `<option value="${e.id}" ${v.job === e.id ? 'selected' : ''}>${c(e.code)} · ${c(e.title || '')}</option>`).join('')}</select></div>`}
       <div class="field"><label for="qcAsp">Aspect</label><select class="inp" id="qcAsp">${['9:16', '4:5', '1:1', '16:9'].map(e => `<option ${t === e ? 'selected' : ''}>${e}</option>`).join('')}</select></div>
       <div class="field"><label for="qcBy">Checked by</label><input class="inp" id="qcBy" value="${c(v.by)}" placeholder="Your name"></div></div>
      <label class="toggle small" title="One still per shot, with its words and any issue marked on it"><input type="checkbox" id="qcSB" ${L() ? 'checked' : ''}> Storyboard <span class="note">one still per shot, issues marked on the shot</span></label>
      <div class="row"><button class="btn hot" type="button" id="qcRun" ${v.file && !v.running ? '' : 'disabled'}>${p('qc')}${v.running ? 'Checking…' : 'Run QC'}</button><span class="note">${r ? 'Claude asks your permission the first time.' : 'Claude checks aren\'t available in this view; the local checks still run.'}</span></div>
      ${v.steps.length ? `<ol class="qcsteps" id="qcSteps">${de()}</ol>` : ''}</section>
     ${!v.url && v.req ? D(v.list.find(e => e.id === v.req.id) || v.req) : `<section class="panel qcplay">${v.url ? `<video id="qcVideo" src="${v.url}" controls playsinline preload="metadata"></video>` : `<div class="qcph"><span class="eico">${p('film')}</span><span class="note">The video plays here; click any issue to jump to it. A pasted link is checked by Claude and its report shows up here.</span></div>`}</section>`}</div>
     ${v.report ? pe(v.report) : '<section class="panel"><h2>What\'s checked</h2><ul class="qcwhat"><li><b>Spelling and grammar</b> in every caption, by Claude</li><li><b>Exact wording</b>: captions against the script, word by word</li><li><b>On-screen text</b>, titles and captions in the frames, by Claude</li><li><b>Text over the face</b> and platform safe zones</li><li><b>B-roll</b> that doesn\'t match the line, or looks AI-broken</li><li><b>Animation timing and placement</b>: captions jumping, overlaps, blank or mid-transition frames</li><li><b>Pace</b>: cuts per minute and any shot held too long</li><li><b>Loudness</b>: −14 LUFS and −1 dBTP, and dead air at the start</li><li><b>Links</b>: Frame.io, Google Drive, Dropbox, Box, OneDrive, WeTransfer, YouTube or a direct video link. Claude fetches the file and runs the same check</li></ul></section>'}`;
        }
        else {
            const e = v.tab === 'claude' ? n : t;
            const r = v.open && e.find(e => e.id === v.open.id) ? v.open : null;
            s = `${v.tab === 'claude' ? '<section class="panel"><h2>Claude\'s own QC</h2><p class="note">Claude runs this same check on every render before it hands anything over, then logs what it found (its flaws) and what it changed, with the re-check result. Use it to see the recurring mistakes. Links you send from the first tab land here too: queued, checking, then the full report.</p></section>' : ''}
     ${e.length ? `<div class="tablewrap"><table class="qchist"><thead><tr><th>When</th><th>Edit</th><th>File</th><th>By</th><th>Result</th><th>Open</th><th></th></tr></thead><tbody>${e.map(e => `<tr class="${r && r.id === e.id ? 'on' : ''}"><td class="num">${u(e.createdAt)}</td><td>${c(e.code || '—')}</td><td style="word-break:break-all">${c(e.file || '')}</td><td>${c(e.source === 'claude' ? 'Claude' : e.by || 'Editor')}</td><td>${T(e, true)}</td><td class="num">${(e.issues || []).filter(e => e.status === 'open').length}</td><td><button class="btn small" type="button" data-qcopen="${e.id}">View</button></td></tr>`).join('')}</tbody></table></div>` : `<div class="empty"><h2>${v.tab === 'claude' ? 'No Claude runs logged yet' : 'No checks yet'}</h2><p class="muted">${v.tab === 'claude' ? 'Each render Claude delivers adds a row here.' : 'Run a check from the first tab; every report is kept here.'}</p></div>`}
     ${r ? be(r) : ''}`;
        }
        return `<div id="qcRoot">${o('QC check', 'Upload an edited video or paste a Frame.io / Google Drive link to check spelling, grammar and wording, B-roll and animation timing and placement, pace and loudness.')}${a}${s}</div>`;
    }
    function ke() {
        const e = a('#qcRoot');
        if (!e)
            return;
        e.querySelectorAll('[data-qctab]').forEach(e => e.onclick = () => {
            v.tab = e.dataset.qctab;
            s();
        });
        const t = a('#qcPick');
        const r = a('#qcDrop');
        const o = e => {
            if (e) {
                v.fromLink = '';
                v.linkInfo = null;
                v.linkMsg = '';
                O(e);
            }
        };
        if (t) {
            t.onchange = () => o(t.files[0]);
            r.addEventListener('dragover', e => {
                e.preventDefault();
                r.classList.add('over');
            });
            r.addEventListener('dragleave', () => r.classList.remove('over'));
            r.addEventListener('drop', e => {
                e.preventDefault();
                r.classList.remove('over');
                const t = [...e.dataTransfer?.files || []];
                if (!t.length) {
                    const t = (e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain') || '').split(/\s+/)[0];
                    if (/^https?:\/\//i.test(t)) {
                        A(t);
                        return;
                    }
                }
                const n = t.find(e => /^video\//.test(e.type) || /\.(mp4|mov|m4v)$/i.test(e.name));
                const i = t.find(e => /\.(srt|vtt|xml|ttml)$/i.test(e.name));
                if (i) {
                    i.text().then(e => {
                        v.caps = re(i.name, e);
                        v.capName = i.name;
                        if (!n) {
                            s();
                        }
                    });
                }
                if (n) {
                    o(n);
                }
            });
        }
        const c = a('#qcCapPick');
        if (c) {
            c.onchange = async () => {
                const e = c.files[0];
                if (e) {
                    v.caps = re(e.name, await e.text());
                    v.capName = e.name;
                    s();
                }
            };
        }
        const u = a('#qcRun');
        if (u) {
            u.onclick = () => ue();
        }
        const d = a('#qcLinkGo');
        const f = a('#qcLink');
        if (d) {
            d.onclick = () => A();
        }
        if (f) {
            f.addEventListener('keydown', e => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    A();
                }
            });
            f.addEventListener('input', () => {
                v.link = f.value;
            });
        }
        const p = a('#qcScript');
        if (p) {
            p.addEventListener('input', () => {
                v.script = p.value;
            });
        }
        const h = a('#qcJob');
        if (h) {
            h.addEventListener('change', () => {
                v.job = h.value;
                const e = i[h.value];
                if (e && v.script == null) {
                    v.script = e.script.text || '';
                    s();
                }
            });
        }
        const g = a('#qcAsp');
        if (g) {
            g.addEventListener('change', () => {
                v.asp = g.value;
            });
        }
        const _ = a('#qcSB');
        if (_) {
            _.addEventListener('change', () => {
                try {
                    localStorage.setItem('arena.qc.sb', _.checked ? '1' : '0');
                }
                catch { }
                v.sb = _.checked;
            });
        }
        e.addEventListener('click', e => {
            const t = e.target.closest('[data-qcseek]');
            if (t) {
                const e = a('#qcVideo');
                const n = t.closest('.qi');
                if (n && a('#qcRev')) {
                    v.revCur = xe().indexOf(n);
                    Se();
                }
                if (e) {
                    e.currentTime = +t.dataset.qcseek;
                    e.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                }
                else {
                    const e = a('#qcRevDrop');
                    if (e) {
                        e.classList.remove('pulse');
                        e.offsetWidth;
                        e.classList.add('pulse');
                        e.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                    }
                }
            }
            const n = e.target.closest('[data-qcstep]');
            if (n) {
                we(+n.dataset.qcstep);
            }
            const r = e.target.closest('[data-qcopen]');
            if (r) {
                v.open = v.list.find(e => e.id === r.dataset.qcopen) || null;
                v.revCur = -1;
                s();
                Te();
            }
            const i = e.target.closest('[data-qcreqcopy]');
            if (i) {
                const e = i.dataset.qcreqcopy;
                const t = v.list.find(t => t.id === e) || (v.req && v.req.id === e ? v.req : null);
                if (t) {
                    m(w(t), i);
                }
            }
            if (e.target.closest('#qcCopy')) {
                const t = v.tab === 'check' ? v.report : v.open;
                if (t) {
                    m(ve(t), e.target.closest('#qcCopy'));
                }
            }
        });
        e.querySelectorAll('[data-qcst]').forEach(e => e.addEventListener('change', async () => {
            const t = v.tab === 'check' ? v.report : v.open;
            if (t) {
                t.issues[+e.dataset.qcst].status = e.value;
                t.verdict = t.issues.some(e => e.sev === 'fail' && e.status === 'open') ? 'fix' : 'pass';
                if (n)
                    try {
                        await n.collection('qc').doc(t.id).update({ issues: l(t.issues), verdict: t.verdict });
                    }
                    catch { }
                s();
            }
        }));
        De();
    }
    function Ae(e) {
        return Array.isArray(e) ? e.filter(Boolean).map(String) : e ? [String(e)] : [];
    }
    function je(e) {
        if (e.brief)
            return String(e.brief);
        const t = e.look || {};
        return `Start a new edit from locked template ${e.id} (${e.name || e.title || e.code}).\nMatch it exactly unless I say otherwise: ${t.summary || ''}\nFonts: ${Ae(t.fonts).join(', ')} · Palette: ${Ae(t.palette).join(' ')} · Captions: ${t.captions || ''}\nLayouts: ${t.layouts || ''} · Motion: ${t.motion || ''} · Audio: ${t.audio || ''}\nAvoid: ${Ae(e.avoid).join('; ')}\nReference final: ${(e.files || {}).final || ''}\nFull notes: ${e.doc || 'Agentix_Arena → Library → Locked templates'}`;
    }
    return { render: s, set(e) {
            if ('db' in e) {
                n = e.db;
            }
            if ('sample' in e) {
                r = e.sample;
            }
            if ('jobs' in e) {
                for (let e in i)
                    delete i[e];
                Object.assign(i, e.jobs);
            }
        }, tplBrief: je, busy: () => v.running, openReport(e) {
            const t = v.list.find(t => t.id === e);
            if (t) {
                v.tab = 'claude';
                v.open = t;
                s();
            }
        } };
}
