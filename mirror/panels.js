// The backend tabs beside the mirror: Templates in, Video check, Claude edit, Updates and Go live.
// Lifted from the compiled backend page on 25 Dec 2026. Private values (task ids, texts for Claude, the page's history)
// come from config.ts and are not in this repository.
import { VERSION, WHATS_NEW } from '../src/lib/version';
import { readPlan } from '../src/lib/director';
import siteStyles from '../public/looks/classic/old-styles.json';
import checkCss from './check.css?inline';
import { cfg, claudeText } from './config';
import { readDeploys, statusOf } from './status';
import { goLiveMessage, releaseView, stoppedIds, underWay } from './release';
import { addNote, approvedNotes, followUp, markReleased, openMakeChanges, reopenNote, sendToClaude, setBackendTab, setStatus, setStopped, unapprovedCount, watchNotes, watchRequests } from './notes.js';
import { createCheckApp } from './check.js';

const SITE_STYLES = siteStyles;
const PAGE_UPDATES = cfg.updates;
const CHECK_CSS = checkCss;
const TABS = [['mirror', 'Mirror'], ['templates', 'Templates in'], ['check', 'Video check'], ['edit', 'Claude edit'], ['updates', 'Updates']];
const LIVE_URL = 'https://agentix-arena-lite.vercel.app';
const VERCEL_QUERY = cfg.vercel && { ...cfg.vercel, target: 'production', limit: 5 };
const TRACKER_URL = cfg.trackerUrl;
const TRACKER_MOVED_AT = '2026-12-24T00:00:00Z';
const EDIT_TRIGGER = cfg.editTrigger;
const dom = (e, t = {}, ...n) => {
    const r = Object.assign(document.createElement(e), t);
    r.append(...n.filter(e => !!e));
    return r;
};
const btn = (e, t, n = '') => dom('button', { type: 'button', onclick: t, className: n }, e);
const dateLabel = e => {
    const t = new Date(e ?? '');
    return isNaN(+t) ? '' : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};
const asList = e => Array.isArray(e) ? e.filter(Boolean).map(String) : e ? [String(e)] : [];
const clock = e => `${Math.floor(e / 60)}:${(e % 60).toFixed(1).padStart(4, '0')}`;
const errorCode = e => e?.code ?? '';
const field = (e, t, n = '') => {
    t.id ||= 'bk-' + e.toLowerCase().replace(/[^a-z]+/g, '-');
    return dom('div', { className: 'f' }, dom('label', { htmlFor: t.id }, e), n && dom('small', {}, n), t);
};
async function copyText(e, t) {
    try {
        await navigator.clipboard.writeText(e);
        t('Copied.');
    }
    catch {
        t('This browser blocked the copy.');
    }
}
let db = null;
let claudeApi = null;
let mcp = null;
let downloads = null;
let tabId = 'mirror';
let backEl;
let tabsEl;
let dbTemplates = [];
let jobs = {};
let strayCards = 0;
let changes = [];
let releases = [];
let events = []; // what really happened to change requests, newest first: written by the page (asks) and by the task (results)
let templatesLoaded = false;
let deploys = null; // the site's production releases as Vercel reports them, newest first; null until asked
let mirrorInfo = { version: VERSION, commit: '', live: false, builtAt: '' };
let goLiveTab;
const built = new Map;
const refreshers = new Map;
const onSite = new Set(SITE_STYLES.map(e => e.id));
function lockedTemplates() {
    const e = new Set;
    const t = window.LOCKED ?? [];
    return [...dbTemplates, ...t].filter(t => t?.id && !e.has(t.id) && !!e.add(t.id)).filter(e => e.status !== 'retired' && e.status !== 'draft').sort((e, t) => String(t.approvedAt ?? '').localeCompare(String(e.approvedAt ?? '')));
}
function templatesPanel() {
    let e = '';
    let t = false;
    const n = dom('p', { className: 'm' });
    n.setAttribute('role', 'status');
    const r = dom('div', { className: 'tp-grid' });
    const i = dom('p', { className: 'lead' });
    const fileOnly = dom('p', { className: 'm' });
    const a = dom('input', { type: 'search', placeholder: 'Name, code or series', oninput: () => {
            e = a.value.trim().toLowerCase();
            c();
        } });
    a.setAttribute('aria-label', 'Search locked templates');
    const o = btn('Not on the site yet', () => {
        t = !t;
        o.setAttribute('aria-pressed', String(t));
        c();
    }, 'chip');
    o.setAttribute('aria-pressed', 'false');
    const s = e => {
        const t = e.look ?? {};
        const r = e.name || e.title || e.code || e.id;
        const i = onSite.has(e.id);
        const a = dom('img', { src: `prev/${e.id}.jpg`, alt: `Preview of ${r}`, loading: 'lazy' });
        const o = dom('button', { type: 'button', className: 'still', onclick: () => {
                const t = dom('video', { src: `prev/${e.id}.mp4`, controls: true, autoplay: true, loop: true, muted: true, playsInline: true });
                t.onerror = () => {
                    t.replaceWith(o);
                    n.textContent = `${r} has no preview video saved here.`;
                };
                o.replaceWith(t);
            } }, a, dom('span', {}, 'Play'));
        o.setAttribute('aria-label', `Play the preview of ${r}`);
        a.onerror = () => {
            o.disabled = true;
            o.classList.add('none');
            o.replaceChildren('No preview saved');
        };
        const s = dom('details', {}, dom('summary', {}, 'Rules and look'));
        s.addEventListener('toggle', () => {
            if (!s.open || s.childElementCount > 1)
                return;
            const n = (e, t) => asList(t).length ? dom('p', {}, dom('b', {}, e + ' '), asList(t).join(', ')) : null;
            const r = (e, t) => asList(t).length ? dom('div', {}, dom('b', {}, e), dom('ul', {}, ...asList(t).map(e => dom('li', {}, e.replace(/^Keep:\s*/, ''))))) : null;
            const i = asList(t.palette).filter(e => /^#[0-9a-f]{3,8}$/i.test(e)).map(e => {
                const t = dom('i', { title: e });
                t.style.background = e;
                return t;
            });
            s.append(dom('div', { className: 'tp-more' }, dom('p', {}, String(t.summary ?? '')), i.length ? dom('p', { className: 'sw' }, ...i) : null, n('Fonts', t.fonts), n('Captions', t.captions), n('Layouts', t.layouts), n('Motion', t.motion), n('Audio', t.audio), n('Use it for', e.reuse), r('Keep', e.rules), r('Avoid', e.avoid), n('Final file', e.files?.final)));
        });
        return dom('article', { className: 'tp' }, o, dom('h3', {}, r), dom('p', { className: 'meta' }, [e.code, e.series ?? e.client, e.aspect, dateLabel(e.approvedAt)].filter(Boolean).join(' · ')), dom('p', { className: i ? 'on' : 'off' }, i ? 'On the site' : 'Not on the site yet'), s, dom('div', { className: 'b' }, btn('Copy start brief', () => {
            copyText(getCheckApp().tplBrief(e), e => {
                n.textContent = e;
            });
        }), !i && btn('Add to the site', () => {
            addNote({ id: 'tpl' + e.id.replace(/\W/g, ''), kind: 'Template', name: r, where: 'Templates in', text: `Add locked template ${e.id} to the site's Library, Classic, Full edits.` });
            openMakeChanges();
        })));
    };
    const c = () => {
        const n = lockedTemplates();
        const a = n.filter(e => !onSite.has(e.id));
        i.textContent = `${n.length} approved edits. ${a.length ? `${a.length} are not on the site yet.` : 'All of them are on the site.'}`;
        // templates belong in the database; a line that is only in the page file came from an old lock command
        const onlyInFile = templatesLoaded ? (window.LOCKED ?? []).filter(e => e?.id && !dbTemplates.some(t => t.id === e.id)).map(e => e.id) : [];
        fileOnly.textContent = onlyInFile.length ? `${onlyInFile.length} ${onlyInFile.length === 1 ? 'template is' : 'templates are'} only in the page file, not in the database: ${onlyInFile.join(', ')}. Ask Claude to copy ${onlyInFile.length === 1 ? 'it' : 'them'} over.` : '';
        const o = (t ? a : n).filter(t => !e || [t.id, t.code, t.name, t.title, t.series, t.client].join(' ').toLowerCase().includes(e));
        r.replaceChildren(...o.map(s));
        if (!o.length) {
            r.append(dom('p', {}, 'No template matches that.'));
        }
    };
    refreshers.set('templates', c);
    c();
    return dom('div', { className: 'bk' }, dom('header', {}, dom('h1', {}, 'Templates in'), i, fileOnly), dom('div', { className: 'bar' }, a, o), n, r);
}
let checkApp = null;
let checkHost = null;
function getCheckApp() {
    if (checkApp)
        return checkApp;
    checkHost = dom('div', { className: 'chk' });
    const e = checkHost.attachShadow({ mode: 'open' });
    const t = dom('div', { className: 'old' });
    t.dataset.theme = 'dark';
    e.append(dom('style', {}, CHECK_CSS + ' :host{display:block} .old{height:auto;min-height:100%;padding:28px 32px 64px;background:transparent;--display:Manrope,sans-serif;--body:Manrope,system-ui,sans-serif;--mono:"JetBrains Mono",ui-monospace,monospace}@media(max-width:700px){.old{padding:20px 16px 48px}}'), t);
    checkApp = createCheckApp(e, { paint: e => {
            t.innerHTML = `<div id="view">${e}</div>`;
        } });
    checkApp.set({ db: db, sample: claudeApi, jobs: jobs });
    return checkApp;
}
function checkPanel() {
    const e = getCheckApp();
    e.render();
    refreshers.set('check', () => {
        e.set({ db: db, sample: claudeApi, jobs: jobs });
        if (!e.busy()) {
            e.render();
        }
    });
    return checkHost;
}
function readScript(e) {
    let t;
    try {
        t = JSON.parse(e);
    }
    catch {
        throw Error('That is not a script file. On the site: Editor, Claude, Save script.');
    }
    const n = (Array.isArray(t?.words) ? t.words : []).map(e => Array.isArray(e) ? { s: +e[0], e: +e[1], w: String(e[2]) } : { s: +e.s, e: +e.e, w: String(e.w) }).filter(e => e.w && Number.isFinite(e.s) && Number.isFinite(e.e));
    if (!n.length)
        throw Error('That file has no timed words. On the site: Editor, Claude, Save script.');
    return { name: String(t.name ?? 'Video'), seconds: +t.seconds || n[n.length - 1].e, words: n };
}
const PLAN_SCHEMA = cfg.prompts.planSchema;
function planPrompt(e, t, n) {
    const r = t?.look ?? {};
    return claudeText('plan', { schema: String(PLAN_SCHEMA), match: t ? claudeText('planMatch', { name: String(t.name ?? t.id), summary: String(String(r.summary ?? '')), layouts: String(String(r.layouts ?? '')), motion: String(String(r.motion ?? '')), keep: String(asList(t.rules).join('; ')), avoid: String(asList(t.avoid).join('; ')) }) : '', extra: n ? claudeText('planExtra', { extra: String(n) }) : '', name: String(e.name), seconds: String(e.seconds), words: String(e.words.map(e => `${e.s.toFixed(2)} ${e.w}`).join(`
`)) });
}
function cleanPlan(e, t) {
    const n = JSON.parse(typeof e == 'string' ? e.replace(/^[^{]*|[^}]*$/g, '') : JSON.stringify(e ?? {}));
    if (!Array.isArray(n.scenes) || !n.scenes.length)
        throw Error('Claude sent no scenes.');
    n.name = t.name;
    n.end = t.seconds;
    n.look = 'pack';
    n.scenes = n.scenes.filter(e => e && ['face', 'page'].includes(e.on) && +e.start < t.seconds && (e.on === 'face' || e.graphic)).sort((e, t) => e.start - t.start).filter((e, t, n) => !t || e.start > n[t - 1].start + .2);
    if (!n.scenes.length)
        throw Error('Claude sent no scenes that fit this video.');
    n.scenes[0].start = 0;
    for (let e of n.scenes)
        e.look = 'pack';
    n.scenes.forEach((e, t) => {
        const r = n.scenes[t + 1]?.start ?? n.end;
        delete e.picture;
        delete e.desk;
        delete e.clip;
        delete e.phone;
        const i = t => {
            if (Array.isArray(t))
                return t.forEach(i);
            if (t && typeof t == 'object')
                for (let [n, a] of Object.entries(t))
                    if (['at', 'to', 'mark', 'strike', 'send', 'tap'].includes(n)) {
                        if (typeof a == 'number' && Number.isFinite(a)) {
                            t[n] = Math.min(r, Math.max(e.start, a));
                        }
                        else {
                            delete t[n];
                        }
                    }
                    else {
                        i(a);
                    }
        };
        i(e);
    });
    n.sounds = (n.sounds ?? []).filter(e => ['whoosh', 'click', 'capture', 'pop'].includes(e?.fx) && e.at >= 0 && e.at <= n.end).map(({ at: e, fx: t, vol: n }) => ({ at: e, fx: t, ...typeof n == 'number' && { vol: n } }));
    n.quiet = (n.quiet ?? []).filter(e => e?.at >= 0 && e.to > e.at);
    return { ...readPlan(JSON.stringify(n)), look: 'pack' };
}
const sceneLabel = e => {
    const t = e.graphic;
    if (e.on === 'face')
        return e.title ? `Speaker, title "${e.title.lines.map(e => e.text).join(' ')}"` : 'Speaker';
    const n = t?.head || t?.text || t?.label || t?.type?.text || t?.url?.text || asList((t?.items ?? t?.words ?? [t?.a, t?.b]).map(e => e?.text)).join(', ');
    return `${{ search: 'Search box', site: 'Website', count: 'Number', tiles: 'Tiles', hub: 'Hub', steps: 'Steps', checks: 'Checklist', flow: 'Flow', versus: 'Versus', trend: 'Trend', many: 'Many', mock: 'App window', text: 'Big words', idea: 'Icon' }[t?.kind] ?? 'Graphic'}: ${n}`;
};
const templateSelect = (e, t) => {
    const n = dom('select', { id: e });
    const r = () => {
        const e = n.value;
        n.replaceChildren(dom('option', { value: '' }, t), ...lockedTemplates().map(e => dom('option', { value: e.id }, `${e.code ?? e.id}: ${e.name ?? e.title ?? ''}`)));
        n.value = e;
    };
    r();
    return [n, r];
};
function newJob(e, t) {
    const n = e.code.replace(/[^A-Za-z0-9]/g, '').slice(0, 40);
    const r = !/^https?:/i.test(e.source);
    return { id: n, code: e.code, title: e.title, series: '', status: 'editing', createdAt: t, updatedAt: t, folder: { name: '', macBase: '~/Documents/Video Edits/', macPath: r ? e.source : '', pkgName: n, dirs: {}, files: [], scannedAt: null, frames: null }, script: { text: e.script, roles: [], lock: true, ctaKeyword: '', hookKey: '', steps: [], corrections: [] }, style: { id: '', notes: '' }, captions: { preset: '', over: {} }, details: { aspect: e.aspect, platforms: ['Instagram'], length: 'As the script', delivery: 'Final first', look: e.t ? `Template · ${e.t.name ?? e.t.id}` : '', notes: [e.t ? checkApp?.tplBrief(e.t) ?? '' : '', e.notes].filter(Boolean).join(`

`) }, template: e.t ? { id: e.t.id, key: e.t.id, name: e.t.name ?? e.t.title ?? e.t.id, src: 'locked', at: t } : undefined, assets: {}, links: r ? [] : [{ url: e.source, label: 'Raw footage' }], qc: { versions: [], custom: [] }, assist: {}, effects: [], run: { status: 'queued', requestedAt: t, source: e.source, from: 'planner' } };
}
function editPanel() {
    let e = null;
    let t = null;
    let n = null;
    const r = dom('p', { className: 'm' });
    const i = dom('p', { className: 'm' });
    const a = dom('div', { className: 'plan' });
    for (let e of [r, i])
        e.setAttribute('role', 'status');
    const o = t => {
        try {
            e = readScript(t);
            r.textContent = `${e.name}: ${e.words.length} words, ${clock(e.seconds)}.`;
        }
        catch (t) {
            e = null;
            r.textContent = t.message;
        }
        p.disabled = !e;
    };
    const s = dom('input', { type: 'file', accept: '.json,application/json', onchange: () => {
            s.files?.[0]?.text().then(o);
        } });
    const c = dom('textarea', { rows: 3, placeholder: 'Or paste what is inside the file', oninput: () => {
            if (c.value.trim()) {
                o(c.value);
            }
        } });
    c.setAttribute('aria-label', 'Script file text');
    const [l, u] = templateSelect('bk-plan-template', 'No template, just the script');
    const d = dom('textarea', { rows: 2, placeholder: 'For example: more graphics in the middle, no title on the hook' });
    const f = () => {
        if (!t) {
            a.replaceChildren();
            return;
        }
        const e = JSON.stringify(t, null, 1);
        const n = `${(t.name || 'video').replace(/[^\w-]+/g, '_')}_plan.json`;
        a.replaceChildren(dom('h3', {}, `${t.scenes.length} scenes, ready for the site`), dom('ol', {}, ...t.scenes.map(e => dom('li', {}, dom('span', { className: 't' }, clock(e.start)), sceneLabel(e)))), dom('div', { className: 'b' }, downloads && btn('Save plan file', () => {
            downloads.save({ filename: n, data: new Blob([e], { type: 'application/json' }) }).then(() => {
                i.textContent = `Saved ${n}. On the site: open the video, Editor, Claude, Load plan.`;
            }, e => {
                i.textContent = errorCode(e) === 'declined' ? 'Not saved.' : 'The file could not be saved. Use Copy plan.';
            });
        }, 'go'), btn('Copy plan', () => {
            copyText(e, e => {
                i.textContent = e;
            });
        })));
    };
    const p = btn('Write the plan', () => {
        (async () => {
            if (!e)
                return;
            if (!claudeApi) {
                i.textContent = 'Claude is not available in this view. Open the page on claude.ai, signed in.';
                return;
            }
            const r = e;
            p.disabled = true;
            m.hidden = false;
            n = new AbortController;
            t = null;
            f();
            i.textContent = 'Claude is writing the plan. This can take a minute or two.';
            try {
                // inside the try: without the page's instructions for Claude this throws, and the message below says so
                const a = planPrompt(r, lockedTemplates().find(e => e.id === l.value), d.value.trim());
                const e = { modelTier: 'complex', signal: n.signal, cache: false };
                let o = await claudeApi.json(a, e);
                try {
                    t = cleanPlan(o, r);
                }
                catch (n) {
                    i.textContent = 'Fixing a mistake in the plan.';
                    o = await claudeApi.json(claudeText('planRetry', { prompt: String(a), error: String(n.message) }), e);
                    t = cleanPlan(o, r);
                }
                i.textContent = 'Read the scenes, then save the file.';
                f();
            }
            catch (e) {
                i.textContent = n?.signal.aborted ? 'Stopped.' : errorCode(e) === 'not_granted' ? 'Allow this page to ask Claude, then press again.' : errorCode(e) === 'rate_limited' ? 'Claude is busy or your limit is reached. Try again later.' : `No plan yet: ${e.message || 'Claude did not answer'}`;
            }
            finally {
                p.disabled = !e;
                m.hidden = true;
            }
        })();
    }, 'go');
    p.disabled = true;
    const m = btn('Stop', () => n?.abort());
    m.hidden = true;
    const h = dom('section', {}, dom('h2', {}, 'Plan an edit for the site'), dom('p', { className: 'lead' }, 'On the site, open a video, then Editor, Claude, Save script. Bring that file here. Claude writes the scenes, and Load plan on the site puts them in.'), field('Script file', s), c, r, field('Match a locked template', l), field('Anything else', d), dom('div', { className: 'b' }, p, m), i, a);
    const g = e => dom('input', { type: 'text', placeholder: e });
    const _ = g('AI692');
    const v = g('What the video is called');
    const y = g('/Users/… or https://…');
    const b = dom('textarea', { rows: 4 });
    const x = dom('textarea', { rows: 3, placeholder: 'Edit type, reference link, music, must-keep words' });
    const [S, C] = templateSelect('bk-edit-template', 'No template');
    const w = dom('select', {}, ...['9:16', '4:5', '1:1', '16:9'].map(e => dom('option', {}, e)));
    const T = dom('p', { className: 'm' });
    const E = dom('div', { className: 'jobs' });
    T.setAttribute('role', 'status');
    const D = () => ({ code: _.value.trim(), title: v.value.trim(), aspect: w.value, source: y.value.trim(), notes: x.value.trim(), script: b.value.trim(), t: lockedTemplates().find(e => e.id === S.value) });
    const O = e => e.code.replace(/[^A-Za-z0-9]/g, '') ? e.title ? e.source ? null : [y, 'Say where the raw footage is.'] : [v, 'Add the title first.'] : [_, 'Add the video code first.'];
    const k = e => `Agentix_Arena: edit ${e}\nThe Tracker moved: keep the "track" card on ${TRACKER_URL}, not on the Arena page.`;
    const A = e => {
        const t = new Date().toISOString();
        const n = newJob(e, t);
        const r = jobs[n.id];
        return r ? { ...r, ...n, createdAt: r.createdAt ?? t, details: { ...r.details, ...n.details }, script: { ...r.script, ...e.script && { text: e.script } }, qc: r.qc ?? n.qc, review: r.review, assets: r.assets ?? {} } : n;
    };
    const ee = btn('Start the edit', () => {
        (async () => {
            const e = D();
            const t = O(e);
            if (t) {
                T.textContent = t[1];
                t[0].focus();
                return;
            }
            if (!db) {
                T.textContent = 'This view cannot save. Use Copy for Claude.';
                return;
            }
            ee.disabled = true;
            T.textContent = 'Saving the job…';
            const n = JSON.parse(JSON.stringify(A(e)));
            try {
                await db.doc('jobs/' + n.id).set(n);
            }
            catch {
                T.textContent = 'The job was not saved, so nothing started. Use Copy for Claude.';
                ee.disabled = false;
                return;
            }
            try {
                if (!mcp || !EDIT_TRIGGER)
                    throw Error('off');
                await mcp.callTool('Claude Code Remote', 'fire_trigger', { trigger_id: EDIT_TRIGGER, text: k(n.id) }, { cache: false });
                T.textContent = `Started ${n.code}. Its status shows below, and Claude asks you when it needs a choice.`;
            }
            catch {
                T.textContent = `${n.code} is saved, but Claude was not started. Press Copy for Claude and paste it in a new chat.`;
            }
            ee.disabled = false;
        })();
    }, 'go');
    const j = btn('Copy for Claude', () => {
        const e = D();
        const t = O(e);
        if (t) {
            T.textContent = t[1];
            t[0].focus();
        }
        else {
            copyText([`${k(e.code.replace(/[^A-Za-z0-9]/g, '').slice(0, 40))}`, `${e.code}, ${e.title}, ${e.aspect}`, `Raw footage: ${e.source}`, e.t ? getCheckApp().tplBrief(e.t) : '', e.script && `Script:\n${e.script}`, e.notes && `Notes: ${e.notes}`].filter(Boolean).join(`
`), e => {
                T.textContent = e;
            });
        }
    });
    const te = dom('section', {}, dom('h2', {}, 'Start a full edit'), dom('p', { className: 'lead' }, 'Claude makes the edit with your editing skills. Your Mac has to be on, and the footage has to be on it or behind the link.'), dom('div', { className: 'two' }, field('Code', _), field('Shape', w)), field('Title', v), field('Raw footage', y, 'Folder or file on the Mac, or a link'), field('Match a locked template ', S), field('Script', b, 'Leave empty to use what is said in the footage'), field('Notes', x), dom('div', { className: 'b' }, ee, j), T, E);
    const ne = () => {
        u();
        C();
        f();
        const e = Object.values(jobs).sort((e, t) => String(t.updatedAt ?? '').localeCompare(String(e.updatedAt ?? '')));
        E.replaceChildren(...e.length ? [dom('h3', {}, 'Edits'), ...e.slice(0, 12).map(e => dom('p', {}, dom('b', {}, e.code), ` ${e.title} `, dom('span', { className: 'meta' }, [e.run?.status ?? e.status, dateLabel(e.updatedAt)].filter(Boolean).join(' · '))))] : []);
    };
    refreshers.set('edit', ne);
    ne();
    return dom('div', { className: 'bk split' }, dom('h1', { className: 'sr' }, 'Claude edit'), h, te);
}
const dateTimeLabel = e => {
    const t = new Date(e ?? '');
    return isNaN(+t) ? '' : t.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
};
const releaseUnderWay = () => underWay(releases);
// a release's steps with their proof: only what really happened has a tick
const stepList = view => dom('ol', { className: 'steps' }, ...view.steps.map(s => dom('li', { className: s.done ? 'ok' : '' }, s.done ? '✓ ' : '', s.label, ' ', dom('small', {}, [dateTimeLabel(s.at), s.text].filter(Boolean).join(' · '), ...s.url ? [' · ', dom('a', { href: s.url, target: '_blank', rel: 'noopener' }, 'see it')] : []))));
// What this page is, compared with the live site. The bar says it in short on the Mirror tab, the Go live tab in full.
const pageStatus = () => statusOf(mirrorInfo, deploys, unapprovedCount() + approvedNotes().length, dateTimeLabel);
function showStatus() {
    const e = pageStatus();
    setStatus(e.bar, e.behind);
    if (built.has('live')) {
        refreshers.get('live')?.();
    }
}
/** Asks Vercel what is live. True when it answered. */
async function readLiveDeploy() {
    try {
        if (!VERCEL_QUERY || !mcp)
            return false;
        const e = await mcp.callTool('Vercel', 'list_deployments', VERCEL_QUERY, { cache: false });
        deploys = readDeploys(e.payload);
        showStatus();
        return true;
    }
    catch {
        return false;
    }
}
let pollTimer = 0;
function goLivePanel() {
    const e = new Set;
    let t = false;
    let n = false;
    let r = false;
    const i = dom('p', { className: 'lead' });
    const a = dom('section');
    const o = dom('section');
    const s = dom('section');
    const c = dom('p', { className: 'm' });
    const l = dom('div');
    const statusEl = dom('dl', { className: 'st' });
    const opened = new Set; // releases whose steps are open: the list is drawn again while one is on its way
    c.setAttribute('role', 'status');
    const u = () => approvedNotes().filter(t => !e.has(t.id));
    const d = async () => {
        const e = u().map(({ id: e, name: t, text: n }) => ({ id: e, name: t, text: n }));
        if (!e.length || releaseUnderWay() || n)
            return;
        if (!db) {
            c.textContent = 'This view cannot send. Open the page on claude.ai, signed in.';
            return;
        }
        n = true;
        t = false;
        p();
        c.textContent = 'Sending…';
        const i = 'r' + Date.now().toString(36);
        const a = db.doc('releases/' + i);
        const fresh = await readLiveDeploy(); // what is live now, not what was live when this page was opened
        try {
            // the commit that is live now, so the release can stop if someone else changes the site before it is out;
            // empty when Vercel did not answer, and then the session reads it from the site itself
            await a.set({ state: 'asked', items: e, askedAt: new Date().toISOString(), live: fresh && deploys.find(d => d.state === 'ready')?.commit || '' });
        }
        catch {
            n = false;
            c.textContent = 'That was not saved, so nothing goes live. Try again.';
            p();
            return;
        }
        let sent = '';
        try {
            await sendToClaude(goLiveMessage(i, e));
        }
        catch (t) {
            sent = errorCode(t) === 'consent_required' ? 'refused' : 'unsent';
        }
        if (sent === 'refused') {
            await a.delete().catch(() => { });
            c.textContent = 'Not sent, so nothing goes live. Allow this page to comment for you, then press again.';
        }
        else {
            // a press that could not be sent stays, with Copy and Cancel at once: pasting it starts the same release
            if (sent) {
                await a.update({ unsent: true }).catch(() => { });
            }
            await markReleased(e.map(e => e.id), i).catch(() => { });
            r = true;
            c.textContent = sent ? '' : 'Sent. You can close this page, the steps keep updating here.';
        }
        n = false;
        p();
    };
    // Cancel, for a press nobody picked up: it looks at the record again first, because a session may just have taken it
    const cancelRelease = async e => {
        try {
            const t = db.doc('releases/' + e.id);
            if ((await t.get()).data()?.state !== 'asked') {
                c.textContent = 'Claude has just picked it up, so it was not cancelled.';
                return;
            }
            await t.update({ state: 'stopped', note: 'You cancelled it.', at: new Date().toISOString() });
            c.textContent = 'Cancelled. Nothing went live, and your changes are back in the list.';
        }
        catch {
            c.textContent = 'That was not saved. Try again.';
        }
    };
    const p = () => {
        const g = releaseUnderWay();
        statusEl.replaceChildren(...pageStatus().rows.map(([e, t]) => dom('div', {}, dom('dt', {}, e), dom('dd', {}, t))));
        i.replaceChildren(dom('a', { href: LIVE_URL, target: '_blank', rel: 'noopener' }, 'Open the live site'), .../^https:\/\//.test(cfg.testEditorUrl) ? [' · ', dom('a', { href: cfg.testEditorUrl, target: '_blank', rel: 'noopener' }, 'Open the test editor')] : []);
        const gv = g && releaseView(g, Date.now());
        a.replaceChildren(...g ? [dom('h2', {}, `On its way${g.version ? `: ${g.version}` : ''}`), stepList(gv), dom('p', {}, g.items.map(e => e.name).join(', ')), g.note ? dom('p', { className: 'm' }, g.note) : '', gv.line ? dom('p', { className: 'm' }, gv.line) : '', gv.copy ? dom('div', { className: 'b' }, btn('Copy', () => copyText(gv.copy, e => {
                    c.textContent = e;
                }), 'go'), gv.cancel ? btn('Cancel', () => cancelRelease(g)) : '') : ''] : []);
        a.hidden = !g;
        if (r && !n && !g && releases.length) {
            r = false;
            c.textContent = '';
        }
        const v = approvedNotes();
        const y = u();
        const b = unapprovedCount();
        o.replaceChildren(dom('h2', {}, v.length ? `Approved (${v.length})` : 'Nothing approved yet'), dom('p', { className: 'lead' }, v.length ? `${v.some(e => e.request) ? 'Changes approved on a request are already in the work branch.' : ''}${v.some(e => !e.request) ? ' Untick what should wait.' : ''}${b ? ` ${b} not approved ${b === 1 ? 'stays' : 'stay'} out.` : ''}`.trim() : 'Approve what looks right in Make changes and it shows here, ready to go live.'), ...v.map(n => {
            if (n.request) {
                // it goes out with the next release, so there is nothing to untick; taking it back is a new request
                return dom('article', { className: 'up pick' }, dom('span', { className: 'in' }, '✓'), dom('div', {}, dom('h3', {}, n.name), dom('small', {}, n.request), dom('p', {}, n.text), n.reply ? dom('p', {}, `Done: ${n.reply}`) : '', btn('Not yet, change it', () => followUp(n))));
            }
            const r = dom('input', { type: 'checkbox', checked: !e.has(n.id), onchange: () => {
                    if (r.checked) {
                        e.delete(n.id);
                    }
                    else {
                        e.add(n.id);
                    }
                    t = false;
                    p();
                } });
            r.setAttribute('aria-label', `Include ${n.name}`);
            return dom('article', { className: 'up pick' }, r, dom('div', {}, dom('h3', {}, n.name), dom('p', {}, n.text), n.reply ? dom('p', {}, `Done: ${n.reply}`) : '', btn('Not yet, change it', () => {
                reopenNote(n.id);
                openMakeChanges();
            })));
        }));
        l.replaceChildren(...t && y.length ? [dom('div', { className: 'ask' }, dom('h3', {}, `Put ${y.length === 1 ? 'this change' : `these ${y.length} changes`} live for every customer?`), dom('p', {}, 'Claude tests, pushes to GitHub, and Vercel publishes. If a test fails, nothing goes live.'), dom('div', { className: 'b' }, btn('Yes, GO LIVE', () => {
                d();
            }, 'go'), btn('Cancel', () => {
                t = false;
                p();
            })))] : [dom('div', { className: 'b' }, v.length ? m : btn('Open Make changes', openMakeChanges))]);
        m.textContent = y.length ? `GO LIVE (${y.length})` : 'GO LIVE';
        m.disabled = !y.length || !!g || n;
        m.title = g ? 'One update is already on its way' : '';
        const earlierSteps = e => {
            const t = releaseView(e, Date.now());
            return t.steps.length ? [t.line ? dom('p', { className: 'm' }, t.line) : '', dom('details', { open: !!t.line || opened.has(e.id), ontoggle: t => opened[t.target.open ? 'add' : 'delete'](e.id) }, dom('summary', {}, 'Steps'), stepList(t))] : [];
        };
        const x = releases.filter(e => e.state === 'live' || e.state === 'stopped').sort((e, t) => t.askedAt.localeCompare(e.askedAt));
        s.replaceChildren(...x.length ? [dom('h2', {}, 'Earlier'), ...x.map(e => dom('article', { className: 'up' }, dom('small', {}, dateTimeLabel(e.liveAt ?? e.askedAt)), dom('h3', {}, e.state === 'live' ? `Version ${e.version ?? ''} went live` : 'Stopped, nothing went live'), dom('p', {}, e.items.map(e => e.name).join(', ')), e.note ? dom('p', {}, e.note) : '', ...earlierSteps(e), e.pr?.startsWith('https://github.com/') ? dom('a', { href: e.pr, target: '_blank', rel: 'noopener' }, 'See it on GitHub') : ''))] : []);
        clearTimeout(pollTimer);
        if (g && tabId === 'live') {
            // the clock alone can change what is said here (nobody picked it up, no word); Vercel is asked while it publishes
            pollTimer = window.setTimeout(() => {
                if (g.state === 'publishing') {
                    readLiveDeploy();
                }
                p();
            }, 2e4);
        }
    };
    const m = btn('GO LIVE', () => {
        t = true;
        p();
        l.querySelector('.go')?.focus();
    }, 'go big');
    refreshers.set('live', p);
    p();
    if (mcp) {
        readLiveDeploy();
    }
    return dom('div', { className: 'bk' }, dom('header', {}, dom('h1', {}, 'Go live'), statusEl, i), a, o, l, c, s);
}
function updatesPanel() {
    const e = dom('p', { className: 'm' });
    const t = () => {
        e.textContent = strayCards ? `${strayCards} Tracker ${strayCards === 1 ? 'card was' : 'cards were'} saved on this page after the move. Ask Claude to copy ${strayCards === 1 ? 'it' : 'them'} over.` : '';
    };
    const n = dom('section');
    const r = () => {
        n.replaceChildren(...changes.length ? [dom('h2', {}, 'Changes you asked for'), ...changes.map(e => dom('article', { className: 'up' }, dom('small', {}, [dateLabel(e.approvedAt ?? e.at), e.state].filter(Boolean).join(' · ')), dom('h3', {}, e.name), dom('p', {}, `You: ${e.text}`), e.reply ? dom('p', {}, `Done: ${e.reply}`) : null))] : []);
        n.hidden = !changes.length;
    };
    const ev = dom('section');
    const showEvents = () => {
        ev.replaceChildren(...events.length ? [dom('h2', {}, 'What happened'), ...events.map(e => dom('article', { className: 'up' }, dom('small', {}, [dateTimeLabel(e.at), typeof e.request === 'string' ? e.request : ''].filter(Boolean).join(' · ')), dom('p', {}, String(e.text ?? ''))))] : []);
        ev.hidden = !events.length;
    };
    refreshers.set('updates', () => {
        t();
        r();
        showEvents();
    });
    t();
    r();
    showEvents();
    return dom('div', { className: 'bk' }, dom('header', {}, dom('h1', {}, 'Updates'), dom('p', { className: 'lead' }, 'The Tracker has its own page now: ', dom('a', { href: TRACKER_URL, target: '_blank', rel: 'noopener' }, 'open the Tracker'), '.'), e), ev, n, dom('section', {}, dom('h2', {}, 'This page'), dom('article', { className: 'up' }, dom('small', {}, '24 Dec 2026'), dom('h3', {}, 'The page is now the backend for the site'), dom('p', {}, 'It shows a working copy of the site. Point at anything, collect the changes, send them to Claude, and approve what looks right. Then GO LIVE sends the approved ones to the site. Locked templates, the video check and Claude edit moved in beside it.')), ...PAGE_UPDATES.map(([e, t, n]) => dom('article', { className: 'up' }, dom('small', {}, e), dom('h3', {}, t), dom('p', {}, n)))), dom('section', {}, dom('h2', {}, `What customers read in version ${VERSION}`), dom('ul', {}, ...WHATS_NEW.map(e => dom('li', {}, e)))));
}
function showTab(e) {
    tabId = e;
    for (let t of [...tabsEl.children, goLiveTab])
        if (t.dataset.t === e) {
            t.setAttribute('aria-current', 'page');
        }
        else {
            t.removeAttribute('aria-current');
        }
    document.body.classList.toggle('back-on', e !== 'mirror');
    setBackendTab(e === 'mirror' ? null : e === 'live' ? 'Go live' : TABS.find(t => t[0] === e)[1]);
    backEl.hidden = e === 'mirror';
    if (e === 'mirror') {
        document.querySelectorAll('#mir-back video').forEach(e => e.pause());
    }
    else {
        if (!built.has(e)) {
            built.set(e, { templates: templatesPanel, check: checkPanel, edit: editPanel, updates: updatesPanel, live: goLivePanel }[e]());
        }
        else if (e === 'live') {
            refreshers.get(e)?.(); // what it says about a release also changes with the clock, and that stood still
        }
        backEl.replaceChildren(built.get(e));
        backEl.scrollTop = 0;
    }
}
export function initPanels(info) {
    if (info) {
        mirrorInfo = info;
    }
    tabsEl = dom('nav', { id: 'mir-tabs' }, ...TABS.map(([e, t]) => {
        const n = btn(t, () => showTab(e));
        n.dataset.t = e;
        return n;
    }));
    tabsEl.setAttribute('aria-label', 'Backend');
    const e = document.getElementById('mir');
    e.prepend(tabsEl);
    goLiveTab = btn('Go live', () => showTab('live'), 'golive');
    goLiveTab.dataset.t = 'live';
    e.append(goLiveTab);
    backEl = dom('main', { id: 'mir-back', hidden: true });
    e.after(backEl);
    showTab('mirror');
    watchNotes(() => {
        const e = approvedNotes().length;
        goLiveTab.textContent = e ? `Go live (${e})` : 'Go live';
        showStatus();
    });
    watchRequests(() => built.has('live') && refreshers.get('live')?.());
    for (let e of ['keydown', 'keyup', 'keypress'])
        backEl.addEventListener(e, e => e.stopPropagation());
    const t = async (e) => await window.claude?.use?.(e).catch(() => null) ?? null;
    const n = (...e) => e.forEach(e => built.has(e) && refreshers.get(e)?.());
    t('sample').then(e => {
        claudeApi = e;
        n('check');
    });
    t('mcp').then(e => {
        mcp = e;
        readLiveDeploy(); // at once, so the bar can say whether this page is behind the live site
    });
    t('downloads').then(e => {
        downloads = e;
        n('edit');
    });
    t('db').then(e => {
        if (!e)
            return;
        db = e;
        n('check');
        const t = () => { };
        db.collection('templates').onSnapshot(e => {
            templatesLoaded ||= !e.metadata?.fromCache;
            dbTemplates = e.docs.map(e => ({ ...e.data(), id: e.id }));
            n('templates');
            if (built.has('edit') && !backEl.contains(document.activeElement)) {
                n('edit');
            }
        }, t);
        db.collection('jobs').onSnapshot(e => {
            jobs = Object.fromEntries(e.docs.map(e => [e.id, { ...e.data(), id: e.id }]));
            checkApp?.set({ jobs: jobs });
            n('edit');
        }, t);
        db.collection('releases').onSnapshot(e => {
            releases = e.docs.map(e => ({ items: [], askedAt: '', ...e.data(), id: e.id }));
            setStopped(stoppedIds(releases));
            n('live');
        }, t);
        db.collection('events').orderBy('at', 'desc').limit(200).onSnapshot(e => {
            events = e.docs.map(e => e.data());
            n('updates');
        }, t);
        db.collection('changes').onSnapshot(e => {
            changes = e.docs.map(e => ({ ...e.data(), id: e.id })).sort((e, t) => String(t.approvedAt ?? t.at).localeCompare(String(e.approvedAt ?? e.at)) || e.id.localeCompare(t.id));
            n('updates');
        }, t);
        db.collection('track').onSnapshot(e => {
            strayCards = e.docs.filter(e => String(e.data().updatedAt ?? e.data().createdAt ?? '') > TRACKER_MOVED_AT).length;
            n('updates');
        }, t);
    });
}
