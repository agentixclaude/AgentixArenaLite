// "Point at something" and "Make changes": the bar above the mirror, the change notes and their side panel.
// Lifted from the compiled backend page on 25 Dec 2026. Texts, ids, classes, database paths and message formats are
// kept as they were: other Claude sessions read the messages this file sends.
// Since step 3 a note that Send hands to the cloud task belongs to a change request (requests.ts has its rules).

import { cfg } from './config';
import { card, commentSays, followed, noteStatus, oldFlowReset, readRequest, requestOf, route, startLink, taskSays, waitsForOwner, wayLine } from './requests';
import { again, ask, send, sendByComment } from './requestflow';
import { waits } from './release';

const NOTES_KEY = 'mirror.notes';
const CHANGE_KINDS = [['layout', 'Layout', 'Where things sit, size, order, add or remove'], ['look', 'Look and theme', 'Colours, text size, corners'], ['works', 'How it works', 'What it does when you use it'], ['words', 'Words', 'The text itself'], ['ask', 'Question', 'Ask before changing']];
const kindLabel = e => CHANGE_KINDS.find(t => t[0] === e)?.[1] ?? '';
let notesDb = null;
let commentsApi = null;
let notes = [];
let requests = []; // the change requests of this page, newest first
let requestsById = new Map;
let requestsByNote = new Map; // the request each note follows (requests.ts, followed)
let mcpApi = null;
let mirrorCommit = '';
let requestWatcher = null;
let openAsk = null; // the card on which the owner is writing what to change, or confirming a discard: { id, kind, el, text }
let oldNotesSeen = false;
let stuckTimer = 0;
const startFailures = new Map; // why each of them did not start
const notStarted = new Set; // requests whose task did not start when the page last asked for it
// a note that belongs to a request follows it; one without keeps its own word
const reqOf = e => requestOf(e, requestsById, requestsByNote);
const stateOf = e => noteStatus(e, reqOf(e));
// this page can reach the cloud task: it has the setting, the database and the connector
const taskReady = () => !!(cfg.changeTrigger && notesDb && mcpApi);
const flow = () => ({ db: notesDb, fire: async (e) => mcpApi.callTool('Claude Code Remote', 'fire_trigger', { trigger_id: cfg.changeTrigger, text: e }, { cache: false }), saveNote, mirror: { version: mirrorVersion, commit: mirrorCommit }, failed: (id, why) => startFailures.set(id, why) });
const indexRequests = () => {
    requestsById = new Map(requests.map(e => [e.id, e]));
    requestsByNote = followed(requests);
};
// what the page itself just saved about a request shows at once, before the database has answered
const putRequest = e => {
    requests = [e, ...requests.filter(t => t.id !== e.id)].sort((e, t) => t.createdAt.localeCompare(e.createdAt));
    indexRequests();
};
// like replaceChildren, but a node that stays is never taken out of the page: a box someone is typing in keeps its
// words and its focus, and a button under the pointer keeps its click
const setChildren = (e, t) => {
    const n = new Set(t);
    for (let t of [...e.childNodes])
        if (!n.has(t)) {
            t.remove();
        }
    let r = e.firstChild;
    for (let n of t)
        if (n === r) {
            r = r.nextSibling;
        }
        else {
            e.insertBefore(n, r);
        }
};
let pointing = false;
let mirrorVersion = '';
let panelEl = null;
let undoLook = null;
let refreshPanel = null;
const el = (e, t = {}, ...n) => {
    const r = Object.assign(document.createElement(e), t);
    r.append(...n);
    return r;
};
const button = (e, t, n = '') => el('button', { type: 'button', onclick: t, className: n }, e);
const tidy = (e, t = 60) => {
    const n = (e ?? '').replace(/\s+/g, ' ').trim();
    return n.length > t ? n.slice(0, t - 1).trimEnd() + '…' : n;
};
const browserNotes = { read: () => {
        try {
            return JSON.parse(localStorage.getItem(NOTES_KEY) ?? '[]');
        }
        catch {
            return [];
        }
    }, write: () => {
        try {
            localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
        }
        catch { }
    } };
const notesToSend = () => notes.filter(e => !stateOf(e) && !e.skip && !!(e.text || e.words || e.look?.length));
const SHELL_PARTS = '#mir,.mirp,#mir-tip,#mir-back';
let backendTab = null;
export const setBackendTab = e => {
    backendTab = e;
    if (e) {
        setPointing(false);
    }
    if (panelEl) {
        closePanel();
    }
};
export const addNote = e => {
    const t = notes.find(t => t.id === e.id);
    if (!(t && stateOf(t) !== 'approved')) {
        saveNote({ css: '', was: '', words: '', version: mirrorVersion, at: new Date().toISOString(), type: 'works', ...e });
    }
};
export const openMakeChanges = () => showMakeChanges();
let stoppedReleases = new Set; // a change whose release stopped went nowhere, so it waits in Go live again
const isApproved = e => stateOf(e) === 'approved' && waits(e, stoppedReleases);
export const setStopped = e => {
    stoppedReleases = e;
    notesWatcher?.();
};
export const approvedNotes = () => notes.filter(isApproved).map(e => ({ id: e.id, name: e.name, where: e.view || e.where, text: e.text || (e.words ? `New words: ${e.words}` : (e.look ?? []).map(e => `${e.k}: ${e.from} to ${e.to}`).join(', ')), reply: reqOf(e)?.replies[e.id] ?? e.reply, request: reqOf(e)?.id ?? '' }));
export const unapprovedCount = () => notes.filter(e => [undefined, 'sent', 'done'].includes(stateOf(e))).length;
export const reopenNote = e => {
    const t = notes.find(t => t.id === e);
    if (t) {
        saveNote({ ...t, status: 'done' });
    }
};
export const markReleased = async (e, t) => {
    for (let n of notes.filter(t => e.includes(t.id)))
        await saveNote({ ...n, release: t });
};
let notesWatcher = null;
export const watchNotes = e => {
    notesWatcher = e;
    e();
};
export const requestList = () => requests;
export const watchRequests = e => {
    requestWatcher = e;
};
/** From Go live, for a change that is already in the work branch: a new note that asks to undo or change it. */
export const followUp = e => {
    const t = notes.find(t => t.id === e.id) ?? e;
    addNote({ id: 'n' + Date.now().toString(36), kind: t.kind ?? 'Whole site', name: t.name, where: t.where ?? '', view: t.view, text: `Undo or change ${e.request}: ` });
    showMakeChanges();
};
/** The bar's words about this page: the live mirror, a preview, or behind (panels.js works them out with status.ts). */
export const setStatus = (text, late) => {
    const who = document.querySelector('#mir .who');
    if (who) {
        who.textContent = text;
        who.classList.toggle('late', !!late);
    }
};
export async function sendToClaude(e) {
    if (!commentsApi || await commentsApi.canSendToClaude() !== 'available')
        throw Error('off');
    await commentsApi.sendToClaude({ anchor: await commentsApi.anchorFor(document.getElementById('mir')), text: e });
}
const currentTab = () => tidy(document.querySelector('.topnav [aria-current], .topnav .on')?.textContent?.replace(/\d+$/, '')) || 'Projects';
const currentView = () => [...document.querySelectorAll('.libbar > .on, .libnav > div > .on, .more-nav .on')].filter(e => e.offsetParent !== null).map(e => tidy(e.textContent?.replace(/\d+$/, ''), 30)).join(', ');
const headingOf = e => tidy(e.querySelector('h1,h2,h3,.card-t,summary')?.textContent, 40);
const textOf = e => tidy(e.innerText || e.textContent, 40);
const dialogOf = e => e.closest('dialog');
const pageOf = e => dialogOf(e) ?? e.closest('.page') ?? [...document.querySelectorAll('.main .page, .main > *')].find(e => e.offsetParent !== null) ?? document.querySelector('.app') ?? e;
function scopesFor(e) {
    const t = [];
    const n = (e, n, r, i, a) => {
        if (r && !t.some(e => e.el === r)) {
            t.push({ id: e, label: n, el: r, kind: i, name: a || i });
        }
    };
    const r = e.closest('.topnav button');
    if (r) {
        const n = tidy(r.textContent?.replace(/\d+$/, ''));
        t.push({ id: 'tab', label: 'Whole tab', el: n === currentTab() ? pageOf(e) : r, kind: 'Tab', name: n }, { id: 'tab-button', label: 'Just the button', el: r, kind: 'Tab button', name: n });
    }
    const i = e.closest('button,a,label,select,input,textarea,[role=tab]');
    if (i && !r && !i.matches('.theme,.tpick')) {
        const e = i.matches('[role=tab]') || i.closest('.morph,nav') ? 'Option' : i.matches('input,select,textarea,label') ? 'Setting' : 'Button';
        n('button', e, i, e, tidy(i.getAttribute('aria-label')) || textOf(i));
    }
    if (!i) {
        const t = e.closest('h1,h2,h3,p,li,b,span,img,video,canvas,.tname,.note');
        if (t) {
            n('part', t.matches('img,video,canvas') ? 'Picture or video' : 'Text', t, t.matches('img,video,canvas') ? 'Picture or video' : 'Text', textOf(t) || tidy(t.getAttribute('alt')));
        }
    }
    const a = e.closest('.tcard,.theme,.pcard,.render-row,.theme-card');
    if (a) {
        n('card', 'Card', a, a.matches('.tcard') ? 'Template card' : a.matches('.pcard') ? 'Project card' : 'Card', tidy(a.querySelector('.tname,.pname,b,.card-t')?.textContent, 40));
    }
    const o = pageOf(e);
    const s = e.closest('.topbar');
    if (s)
        n('section', 'Section', s, 'Section', 'Top bar');
    else
        for (let r = e.closest('.srow,.libnav,.libbar,.fside,.more-nav,.card:not(.render-row),.drop,.page-head,section,nav,.cats'); r && o.contains(r) && r !== o && t.length < 5; r = r.parentElement?.closest('.srow,.fside,.card,section') ?? null)
            if (!t.some(e => e.id === 'section')) {
                n('section', 'Section', r, 'Section', headingOf(r) || tidy(r.getAttribute('aria-label')) || textOf(r));
            }
    const c = o.matches('dialog');
    if (!s) {
        n('tab', c ? 'Whole window' : 'Whole tab', o, c ? 'Window' : 'Tab', c ? headingOf(o) : currentTab());
    }
    n('site', 'Whole site', document.querySelector('.app'), 'Whole site', 'Every tab');
    return t;
}
const defaultScope = e => {
    const t = scopesFor(e);
    return t[1]?.id === 'tab-button' ? { ...t[0], el: t[1].el } : t.find(e => e.id !== 'part') && t[0].id === 'part' && t[0].kind !== 'Text' ? t[1] ?? t[0] : t[0];
};
function cssPath(e) {
    const t = [];
    for (let n = e; n && n.id !== 'root' && t.length < 5; n = n.parentElement)
        t.unshift(n.tagName.toLowerCase() + [...n.classList].filter(e => !e.startsWith('mir')).slice(0, 2).map(e => '.' + e).join(''));
    return t.join(' > ');
}
function onlyTextNode(e) {
    const t = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    const n = [];
    for (; t.nextNode();)
        if (/[^\d\s]/.test(t.currentNode.nodeValue ?? '')) {
            n.push(t.currentNode);
        }
    return n.length === 1 ? n[0] : null;
}
function mountIn(e, t) {
    if (e.parentElement === t)
        return;
    const n = t.matches('dialog');
    if (n) {
        e.setAttribute('popover', 'manual');
    }
    else {
        e.removeAttribute('popover');
    }
    t.append(e);
    if (n)
        try {
            e.showPopover();
        }
        catch { }
}
let hitEl = null;
const tip = el('div', { id: 'mir-tip', hidden: true });
function highlight(e) {
    if (e?.el !== hitEl) {
        hitEl?.removeAttribute('data-mir-hit');
        hitEl = e?.el ?? null;
        hitEl?.setAttribute('data-mir-hit', '');
    }
    if (!e) {
        tip.hidden = true;
        return;
    }
    mountIn(tip, e.el.closest('dialog') ?? document.body);
    tip.textContent = e.name && e.name !== e.kind ? `${e.kind}: ${e.name}` : e.kind;
    tip.hidden = false;
    const t = e.el.getBoundingClientRect();
    tip.style.left = Math.max(4, t.left) + 'px';
    tip.style.top = (t.top > 40 ? t.top - 32 : Math.min(innerHeight - 40, Math.max(t.top, 0) + 6)) + 'px';
}
async function saveNote(e) {
    // in memory first: what the owner just typed or ticked is what Send takes, also before the database has answered
    notes = [...notes.filter(t => t.id !== e.id), e].sort((e, t) => e.at.localeCompare(t.at));
    refreshBar();
    if (notesDb)
        try {
            await notesDb.doc('notes/' + e.id).set(JSON.parse(JSON.stringify(e)));
            return;
        }
        catch {
            say('That did not save to the page, so it is kept in this browser.');
        }
    browserNotes.write();
}
async function deleteNote(e) {
    if (notesDb) {
        await notesDb.doc('notes/' + e).delete().catch(() => say('That could not be deleted. Try again.'));
    }
    else {
        notes = notes.filter(t => t.id !== e);
        browserNotes.write();
        refreshBar();
    }
}
function closePanel() {
    undoLook?.();
    undoLook = null;
    refreshPanel = null;
    panelEl?.remove();
    panelEl = null;
    document.documentElement.classList.remove('mir-open');
    highlight(null);
    changesButton.setAttribute('aria-expanded', 'false');
}
function openPanel(e, t = document.body) {
    closePanel();
    const n = el('div', { className: 'mirp-b' });
    panelEl = el('aside', { className: 'mirp' }, el('header', {}, el('h2', {}, e), button('Close', closePanel, 'x')), n);
    panelEl.setAttribute('aria-label', e);
    mountIn(panelEl, t);
    document.documentElement.classList.add('mir-open');
    return n;
}
let sayTimer = 0;
function say(e) {
    const t = document.getElementById('mir-say');
    t.textContent = e;
    clearTimeout(sayTimer);
    sayTimer = window.setTimeout(() => {
        t.textContent = '';
    }, 9e3);
}
const hex = e => {
    const t = e.match(/[\d.]+/g)?.map(Number);
    return !t || t.length > 3 && t[3] === 0 ? '' : '#' + t.slice(0, 3).map(e => Math.round(e).toString(16).padStart(2, '0')).join('');
};
function lookEditor(e, t) {
    const n = e.id === 'site' ? document.documentElement : e.el;
    const r = getComputedStyle(n);
    const i = e.el.querySelector('h1,h2,h3,b,p,span');
    const a = e.id === 'site' ? [['Accent', '--orange', r.getPropertyValue('--orange').trim(), 'color'], ['Background', '--bg', r.getPropertyValue('--bg').trim(), 'color'], ['Panels', '--panel', r.getPropertyValue('--panel').trim(), 'color'], ['Text', '--ink', r.getPropertyValue('--ink').trim(), 'color']] : [['Text', 'color', hex(getComputedStyle(e.id === 'tab' && i ? i : n).color), 'color'], ['Background', 'background-color', hex(r.backgroundColor) || '#090b0e', 'color'], ['Text size', 'font-size', parseFloat(r.fontSize) + '', 'px'], ['Corners', 'border-radius', (parseFloat(r.borderRadius) || 0) + '', 'px']];
    const o = n.style.cssText;
    const s = undoLook;
    undoLook = () => {
        n.style.cssText = o;
        s?.();
    };
    return el('div', { className: 'lk' }, ...a.map(([e, r, i, a]) => {
        const o = el('input', a === 'color' ? { type: 'color', value: i } : { type: 'number', value: i, min: '0', max: '200' });
        o.oninput = () => {
            const s = a === 'px' ? o.value + 'px' : o.value;
            n.style.setProperty(r, s, 'important');
            t.set(r, { k: e, css: r, from: a === 'px' ? i + 'px' : i, to: s });
        };
        return el('label', {}, e, o);
    }));
}
function openAddChange(e, t) {
    const n = scopesFor(e);
    const r = openPanel('Add a change', e.closest('dialog') ?? document.body);
    let i = (t ? n.find(e => e.id === t) : null) ?? defaultScope(e);
    i = n.find(e => e.id === i.id) ?? n[0];
    let a;
    const o = new Map;
    const s = el('p', { className: 'on-what' });
    const c = (e, t, n, r) => {
        const i = el('div', { className: 'chips' });
        i.setAttribute('role', 'group');
        i.setAttribute('aria-label', e);
        const a = () => i.replaceChildren(...t.map(([e, t, i]) => {
            const o = button(t, () => {
                r(e);
                a();
            });
            if (i) {
                o.title = i;
            }
            o.setAttribute('aria-pressed', String(n() === e));
            return o;
        }));
        a();
        return i;
    };
    const l = el('div');
    const u = el('textarea', { id: 'mir-what', rows: 4, placeholder: 'Say it in your own words' });
    const d = el('textarea', { id: 'mir-words', rows: 2 });
    const f = el('p', { className: 'm' });
    f.setAttribute('role', 'alert');
    let p = null;
    let m = '';
    const h = () => {
        undoLook?.();
        undoLook = null;
        o.clear();
        s.replaceChildren(el('b', {}, i.name), el('span', {}, ['site', 'tab', 'tab-button'].includes(i.id) ? '' : ` in ${currentTab()}`));
        highlight(i);
        tip.hidden = true;
        p = onlyTextNode(i.el);
        m = (p?.nodeValue ?? '').trim();
        d.value = m;
        l.replaceChildren(...a === 'look' ? [lookEditor(i, o)] : a === 'words' && p ? [el('label', { htmlFor: 'mir-words' }, 'Type over the words'), d] : []);
    };
    const g = button('Add to list', () => {
        const e = u.value.trim();
        const t = a === 'words' && p && d.value.trim() !== m ? d.value.trim() : '';
        if (!e && !t && !o.size) {
            f.textContent = 'Say what should change first.';
            u.focus();
            return;
        }
        const n = { id: 'n' + Date.now().toString(36), kind: i.kind, name: i.name, where: i.id === 'tab' || i.id === 'tab-button' ? i.name : currentTab(), tab: currentTab(), view: currentView(), screen: `${innerWidth}x${innerHeight}`, scope: i.id, type: a, css: cssPath(i.el), was: t ? m : '', text: e, words: t, look: [...o.values()], version: mirrorVersion, at: new Date().toISOString() };
        if (t && p?.isConnected) {
            p.nodeValue = t;
        }
        undoLook = null;
        saveNote(n);
        closePanel();
        say('Added. Point at another part, or open Make changes to send.');
    }, 'go');
    r.append(s, el('h3', {}, 'How much of the page?'), c('How much of the page', n.map(e => [e.id, e.label, e.name]), () => i.id, e => {
        i = n.find(t => t.id === e);
        h();
    }), el('h3', {}, 'What kind of change?'), c('What kind of change', CHANGE_KINDS, () => a, e => {
        a = a === e ? undefined : e;
        h();
    }), l, el('label', { htmlFor: 'mir-what' }, 'What should change?'), u, f, el('div', { className: 'b' }, g));
    h();
    u.focus({ preventScroll: true });
}
const noteLine = e => [`${e.kind === 'Whole site' ? 'Whole site' : `${e.kind} "${e.name}"`}${e.where && !/^(Tab|Tab button|Whole site)$/.test(e.kind) ? ` in ${e.where}` : ''}${e.view && e.kind !== 'Whole site' ? ` (${e.view} open)` : ''}${e.type ? ` [${kindLabel(e.type)}]` : ''}:`, e.status === 'approved' ? 'APPROVED, looks right in the mirror.' : e.text, e.words && `New words: "${e.words}" in place of "${e.was}".`, ...(e.look ?? []).map(e => `${e.k}: ${e.from} to ${e.to}.`), `(${e.id})`].filter(Boolean).join(' ');
function changesMessage(e) {
    let t = `Arena mirror, version ${mirrorVersion}: ${e.length} to handle. Full text is in this page's notes.`;
    for (let [n, r] of e.entries()) {
        const i = `\n${n + 1}. ${noteLine(r)}`;
        if (new TextEncoder().encode(t + i).length > 3940) {
            t += `\n…and ${e.length - n} more in the notes.`;
            break;
        }
        t += i;
    }
    return t;
}
const STATUS_LABELS = { sent: 'Sent to Claude', done: 'Changed in this mirror', answered: 'Answered', approved: 'Approved' };
const ASK_LABELS = { approve: 'Approve', change: 'Request changes', discard: 'Discard', build: 'Try again' };
// For the Copy fallback: the request as a message any Claude Code session can take up.
const requestMessage = e => `Change request ${e.id} (Arena mirror, version ${e.mirror.version}): ${e.notes.length} to handle. Claim it in this page's requests and do what it asks, as AGENTS.md says.` + e.notes.map((e, t) => `\n${t + 1}. ${noteLine(e)}`).join('');
// The owner's decision on a request (requestflow.ts writes it). True when the ask is saved.
async function decide(e, t, n = '') {
    const r = await ask(flow(), requestsById.get(e.id) ?? e, t, n);
    if (r.request) {
        putRequest(r.request);
    }
    if (r.did === 'started') {
        notStarted.delete(e.id);
    }
    else if (r.did === 'unstarted') {
        notStarted.add(e.id);
        say(`Saved, but the task did not start. Press Start the builder on the card of ${e.id}.`);
    }
    else if (r.did === 'unsaved') {
        say('That was not saved. Try again.');
    }
    else if (r.did === 'moved') {
        say(`${e.id} has moved on. Look at its card again.`);
        if (openAsk?.id === e.id) {
            openAsk = null;
        }
        refreshPanel?.();
    }
    return !!r.request;
}
function requestCard(e) {
    const t = card(e, Date.now());
    if (openAsk?.id === e.id) {
        if (!t.buttons.includes(openAsk.kind)) {
            openAsk = null; // the request has moved on
        }
        else if (openAsk.el?.isConnected)
            return openAsk.el; // the owner is in the middle of this decision: its card stays as it is
    }
    if (!e.ask) {
        notStarted.delete(e.id);
    }
    const n = el('article', { className: 'rq' });
    n.dataset.r = e.id;
    n.append(el('div', { className: 'h' }, el('b', {}, t.title)), el('small', {}, t.status));
    if (notStarted.has(e.id) && startFailures.has(e.id))
        n.append(el('p', {}, `The cloud task did not start. Reason: ${startFailures.get(e.id)}`));
    const by = startLink(e, cfg.changeTrigger);
    if (by) {
        n.append(el('p', {}, el('a', { href: by.href, target: '_blank', rel: 'noopener' }, by.text), ' (its page opens, run it there)'));
    }
    for (let e of t.lines)
        n.append(el('p', {}, e));
    for (let t of e.notes)
        n.append(el('p', { className: e.replies[t.id] ? 'r' : '' }, `${t.kind === 'Whole site' ? 'Whole site' : `${t.kind}: ${tidy(t.name, 44)}`}. ${e.replies[t.id] ?? t.text}`));
    if (t.link) {
        n.append(el('p', {}, el('a', { href: t.link.href, target: '_blank', rel: 'noopener' }, t.link.text)));
    }
    const r = el('div', { className: 'b' });
    const i = () => {
        openAsk = null;
        // the list waits while a text box in it has the focus, so the decision's own box lets go of it first
        if (n.contains(document.activeElement)) {
            document.activeElement.blur();
        }
        refreshPanel?.();
    };
    if (openAsk?.id === e.id && openAsk.kind === 'change') {
        const a = el('textarea', { rows: 3, placeholder: 'What should be different?', value: openAsk.text ?? '', oninput: () => {
                if (openAsk) {
                    openAsk.text = a.value;
                }
            } });
        a.setAttribute('aria-label', `What to change in ${e.id}`);
        n.append(a);
        r.append(button('Send', async () => {
            const t = a.value.trim();
            if (t && await decide(e, 'change', t)) {
                i();
            }
        }, 'go'), button('Cancel', i));
        openAsk.el = n;
        setTimeout(() => a.focus());
    }
    else if (openAsk?.id === e.id && openAsk.kind === 'discard') {
        n.append(el('p', {}, 'Discard this change? Its notes go back to "To send".'));
        r.append(button('Yes, discard', async () => {
            if (await decide(e, 'discard')) {
                i();
            }
        }, 'go'), button('Keep it', i));
        openAsk.el = n;
    }
    else {
        for (let i of t.buttons)
            r.append(button(ASK_LABELS[i], () => {
                if (i === 'change' || i === 'discard') {
                    openAsk = { id: e.id, kind: i };
                    refreshPanel?.();
                }
                else {
                    decide(e, i).then(() => refreshPanel?.());
                }
            }, i === 'approve' || i === 'build' ? 'go' : ''));
        if (e.ask && (t.stuck || notStarted.has(e.id))) {
            r.append(button('Start it again', () => {
                again(flow(), e).then(t => {
                    if (t === 'busy')
                        return;
                    if (t === 'started') {
                        notStarted.delete(e.id);
                    }
                    else {
                        notStarted.add(e.id);
                    }
                    say(t === 'started' ? `Started the task for ${e.id} again.` : 'The task did not start. Press Start the builder, or Copy and paste it to Claude.');
                    refreshPanel?.();
                });
            }));
        }
        if (t.stuck || t.quiet || notStarted.has(e.id)) {
            r.append(button('Copy', () => {
                navigator.clipboard.writeText(requestMessage(e)).then(() => say('Copied.'), () => say('This browser blocked the copy.'));
            }));
        }
    }
    if (r.childElementCount) {
        n.append(r);
    }
    return n;
}
function showMakeChanges() {
    const e = openPanel('Make changes');
    changesButton.setAttribute('aria-expanded', 'true');
    const t = el('p', { className: 'm' });
    t.setAttribute('role', 'status');
    const n = el('div');
    const r = el('div', { className: 'mirp-f' });
    const i = e => {
        const t = el('article', {});
        const st = stateOf(e);
        const rq = reqOf(e);
        const rp = rq?.replies[e.id] ?? e.reply;
        const n = !st;
        t.dataset.n = e.id;
        const r = el('div', { className: 'h' });
        if (n) {
            const t = el('input', { type: 'checkbox', checked: !e.skip, onchange: () => {
                    saveNote({ ...e, skip: !t.checked });
                } });
            t.setAttribute('aria-label', `Send the change for ${e.name}`);
            r.append(t);
        }
        r.append(el('b', {}, e.kind === 'Whole site' ? 'Whole site' : `${e.kind}: ${tidy(e.name, 44)}`));
        t.append(r);
        t.append(el('small', {}, [/^(Tab|Tab button|Whole site)$/.test(e.kind) ? '' : e.where, e.view ?? '', kindLabel(e.type), wayLine(e, st, !!rq, taskReady()) || (st ? STATUS_LABELS[st] : ''), st && rq ? rq.id : ''].filter(Boolean).join(' · ')));
        if (n) {
            const n = el('textarea', { value: e.text, rows: Math.min(6, 1 + Math.ceil(e.text.length / 46)), onchange: () => {
                    if (n.value.trim() !== e.text) {
                        saveNote({ ...e, text: n.value.trim() });
                    }
                } });
            n.setAttribute('aria-label', `Change for ${e.name}`);
            t.append(n);
        }
        else
            t.append(el('p', {}, e.text));
        if (e.words) {
            t.append(el('p', {}, `New words: ${e.words}`));
        }
        for (let n of e.look ?? [])
            t.append(el('p', {}, `${n.k}: ${n.from} to ${n.to}`));
        if (rp) {
            t.append(el('p', { className: 'r' }, rp));
        }
        const i = el('div', { className: 'b' });
        if (st === 'done' || st === 'answered') {
            i.append(button(st === 'done' ? 'Approve' : 'Got it', () => {
                saveNote({ ...e, status: 'approved', told: st === 'answered' });
            }, 'go'), button('Change again', () => {
                saveNote({ ...e, status: undefined, skip: false, text: e.text, reply: e.reply });
            }));
        }
        if (n) {
            i.append(button('Delete', () => {
                deleteNote(e.id);
            }));
        }
        if (i.childElementCount) {
            t.append(i);
        }
        return t;
    };
    const a = () => {
        if (n.contains(document.activeElement) && document.activeElement?.tagName === 'TEXTAREA')
            document.activeElement.addEventListener('blur', () => setTimeout(() => refreshPanel?.()), { once: true });
        else {
            const e = (e, t) => t.length ? [el('h3', {}, `${e} (${t.length})`), ...t.map(i)] : [];
            const t = requests.filter(e => e.state !== 'approved' && e.state !== 'discarded');
            const r = requests.filter(e => e.state === 'discarded');
            setChildren(n, [...t.length ? [el('h3', {}, `Requests (${t.length})`), ...t.map(requestCard)] : [], ...e('Check these', notes.filter(e => stateOf(e) === 'done' || stateOf(e) === 'answered')), ...e('To send', notes.filter(e => !stateOf(e))), ...e('With Claude', notes.filter(e => stateOf(e) === 'sent' && !reqOf(e))), ...e('Approved, waiting in Go live', notes.filter(isApproved)), ...e('On the way to the site', notes.filter(e => !!e.release)), ...r.length ? [el('details', {}, el('summary', {}, `Discarded (${r.length})`), ...r.map(e => el('p', {}, `${e.id}: ${e.notes.map(e => tidy(e.name, 30)).join(', ')}`)))] : []]);
            clearTimeout(stuckTimer);
            // a card changes with time too: an ask nobody took, a task that went silent
            if (requests.some(e => e.ask || e.state === 'queued' || e.state === 'working')) {
                stuckTimer = window.setTimeout(() => refreshPanel?.(), 3e4);
            }
            if (!notes.length && !requests.length) {
                n.append(el('p', {}, 'Nothing here yet. Press Point at something and click any part, or add a change for the whole tab.'));
            }
        }
        const e = notesToSend();
        o.disabled = sending || !e.length;
        o.textContent = e.length ? `Send ${e.length} to Claude` : 'Nothing to send';
        s.hidden = !e.length;
    };
    let sending = false; // one Send at a time: the button stays off until it has finished, whatever arrives meanwhile
    const o = button('', () => {
        (async () => {
            const e = notesToSend();
            if (e.length && !sending) {
                sending = true;
                o.disabled = true;
                t.textContent = 'Sending…';
                try {
                // the cloud task takes site changes; a change to this page itself and "Add to the site" stay with Claude on the owner's computer
                const n = taskReady() ? e.filter(e => route(e) === 'task') : [];
                const r = e.filter(e => !n.includes(e));
                const i = [];
                if (n.length) {
                    // the request is saved first, so no note can leave "To send" for nothing (requestflow.ts)
                    const e = await send(flow(), n);
                    if (e.request) {
                        putRequest(e.request);
                        if (e.started) {
                            notStarted.delete(e.id);
                        }
                        else {
                            notStarted.add(e.id);
                        }
                    }
                    i.push(taskSays(n.length, e.id, !!e.request, e.started));
                }
                if (r.length)
                    try {
                        await sendByComment(() => sendToClaude(changesMessage(r)), saveNote, r);
                        const e = r.filter(e => route(e) === 'mac').length;
                        i.push(commentSays(e, r.length - e));
                    }
                    catch (e) {
                        i.push(e.code === 'consent_required' ? 'Not sent. Allow this page to comment for you, then press Send again.' : 'Not sent, and your list is safe. Press Copy, then paste it to Claude in the chat.');
                    }
                t.textContent = i.join(' ');
                }
                finally {
                    sending = false;
                    a();
                }
            }
        })();
    }, 'go');
    const s = button('Copy', () => {
        navigator.clipboard.writeText(changesMessage(notesToSend())).then(() => {
            t.textContent = 'Copied.';
        }, () => {
            t.textContent = 'This browser blocked the copy.';
        });
    });
    r.append(t, el('div', { className: 'b' }, o, s));
    e.append(backendTab ? el('div', { className: 'b add' }, button(`Change the ${backendTab} tab`, () => {
        const e = 'n' + Date.now().toString(36);
        addNote({ id: e, kind: 'Backend tab', name: backendTab, where: backendTab, text: '' });
        setTimeout(() => n.querySelector(`[data-n=${e}] textarea`)?.focus());
    })) : el('div', { className: 'b add' }, button('Point at something', () => {
        closePanel();
        setPointing(true);
    }), button('This whole tab', () => openAddChange(document.querySelector('.main') ?? document.body, 'tab')), button('Whole site and theme', () => openAddChange(document.querySelector('.main') ?? document.body, 'site'))), n);
    panelEl.append(r);
    refreshPanel = a;
    a();
}
let pointButton;
let changesButton;
const refreshBar = () => {
    const e = notes.filter(e => [undefined, 'done', 'answered'].includes(stateOf(e))).length + requests.filter(e => waitsForOwner(e, Date.now())).length;
    changesButton.textContent = e ? `Make changes (${e})` : 'Make changes';
    refreshPanel?.();
    notesWatcher?.();
};
const setPointing = e => {
    pointing = e;
    pointButton.setAttribute('aria-pressed', String(e));
    pointButton.textContent = e ? 'Stop pointing' : 'Point at something';
    document.documentElement.classList.toggle('mir-on', e);
    if (!e) {
        highlight(null);
    }
    say(e ? 'Click any part. You can make it bigger or smaller next.' : '');
};
export function initNotes(e, commit = '') {
    mirrorVersion = e;
    mirrorCommit = commit;
    pointButton = button('', () => {
        if (!pointing) {
            closePanel();
        }
        setPointing(!pointing);
    }, 'pt');
    changesButton = button('', () => {
        setPointing(false);
        if (panelEl && changesButton.getAttribute('aria-expanded') === 'true') {
            closePanel();
        }
        else {
            showMakeChanges();
        }
    }, 'dark');
    const t = el('span', { id: 'mir-say' });
    t.setAttribute('role', 'status');
    document.body.prepend(el('div', { id: 'mir' }, el('span', { className: 'who' }, `Mirror · v${e}`), t, pointButton, changesButton));
    setPointing(false);
    notes = browserNotes.read();
    refreshBar();
    const n = e => !(e instanceof Element) || !!e.closest(SHELL_PARTS);
    addEventListener('pointermove', e => {
        if (pointing) {
            highlight(n(e.target) ? null : defaultScope(e.target));
        }
    }, true);
    for (let e of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
        addEventListener(e, t => {
            if (pointing && !n(t.target)) {
                t.preventDefault();
                t.stopImmediatePropagation();
                if (e === 'click') {
                    setPointing(false);
                    openAddChange(t.target);
                }
            }
        }, true);
    addEventListener('keydown', e => {
        if (e.key === 'Escape' && (pointing || panelEl)) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (pointing) {
                setPointing(false);
            }
            else {
                closePanel();
            }
        }
        else {
            if (e.target instanceof Element && e.target.closest('.mirp')) {
                e.stopPropagation();
            }
        }
    }, true);
    (async () => {
        const e = window.claude;
        e?.use?.('comments').then(e => {
            commentsApi = e;
        }).catch(() => { });
        e?.use?.('mcp').then(e => {
            mcpApi = e;
            refreshBar(); // the notes now say whether they go to the cloud task
        }).catch(() => { });
        notesDb = await e?.use?.('db').catch(() => null) ?? null;
        if (!notesDb)
            return;
        const t = browserNotes.read();
        notesDb.collection('notes').onSnapshot(e => {
            notes = e.docs.map(e => e.data()).sort((e, t) => e.at.localeCompare(t.at));
            // once, and only on what the database really holds: notes the old flow left half way go back to "To send"
            if (!oldNotesSeen && !e.metadata?.fromCache) {
                oldNotesSeen = true;
                for (let e of notes) {
                    const t = oldFlowReset(e);
                    if (t) {
                        saveNote(t);
                    }
                }
            }
            refreshBar();
        }, () => {
            notesDb = null;
            notes = browserNotes.read();
            refreshBar();
        });
        notesDb.collection('requests').onSnapshot(e => {
            requests = e.docs.map(e => readRequest(e.id, e.data())).sort((e, t) => t.createdAt.localeCompare(e.createdAt));
            indexRequests();
            refreshBar();
            requestWatcher?.();
        }, () => { });
        for (let e of t)
            await notesDb.doc('notes/' + e.id).set(e).catch(() => { });
        if (t.length)
            try {
                localStorage.removeItem(NOTES_KEY);
            }
            catch { }
    })();
}
