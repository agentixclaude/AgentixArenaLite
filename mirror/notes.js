// "Point at something" and "Make changes": the bar above the mirror, the change notes and their side panel.
// Lifted from the compiled backend page on 25 Dec 2026. Texts, ids, classes, database paths and message formats are
// kept as they were: other Claude sessions read the messages this file sends.

const NOTES_KEY = 'mirror.notes';
const CHANGE_KINDS = [['layout', 'Layout', 'Where things sit, size, order, add or remove'], ['look', 'Look and theme', 'Colours, text size, corners'], ['works', 'How it works', 'What it does when you use it'], ['words', 'Words', 'The text itself'], ['ask', 'Question', 'Ask before changing']];
const kindLabel = e => CHANGE_KINDS.find(t => t[0] === e)?.[1] ?? '';
let notesDb = null;
let commentsApi = null;
let notes = [];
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
const notesToSend = () => notes.filter(e => !e.status && !e.skip && !!(e.text || e.words || e.look?.length));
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
    if (!(t && t.status !== 'approved')) {
        saveNote({ css: '', was: '', words: '', version: mirrorVersion, at: new Date().toISOString(), type: 'works', ...e });
    }
};
export const openMakeChanges = () => showMakeChanges();
const isApproved = e => e.status === 'approved' && !e.told && !e.release;
export const approvedNotes = () => notes.filter(isApproved).map(e => ({ id: e.id, name: e.name, where: e.view || e.where, text: e.text || (e.words ? `New words: ${e.words}` : (e.look ?? []).map(e => `${e.k}: ${e.from} to ${e.to}`).join(', ')), reply: e.reply }));
export const unapprovedCount = () => notes.filter(e => !e.status || e.status === 'sent' || e.status === 'done').length;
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
    if (notesDb)
        try {
            await notesDb.doc('notes/' + e.id).set(JSON.parse(JSON.stringify(e)));
            return;
        }
        catch {
            say('That did not save to the page, so it is kept in this browser.');
        }
    notes = [...notes.filter(t => t.id !== e.id), e].sort((e, t) => e.at.localeCompare(t.at));
    browserNotes.write();
    refreshBar();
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
function showMakeChanges() {
    const e = openPanel('Make changes');
    changesButton.setAttribute('aria-expanded', 'true');
    const t = el('p', { className: 'm' });
    t.setAttribute('role', 'status');
    const n = el('div');
    const r = el('div', { className: 'mirp-f' });
    const i = e => {
        const t = el('article', {});
        const n = !e.status;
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
        t.append(el('small', {}, [/^(Tab|Tab button|Whole site)$/.test(e.kind) ? '' : e.where, e.view ?? '', kindLabel(e.type), e.status ? STATUS_LABELS[e.status] : ''].filter(Boolean).join(' · ')));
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
        if (e.reply) {
            t.append(el('p', { className: 'r' }, e.reply));
        }
        const i = el('div', { className: 'b' });
        if (e.status === 'done' || e.status === 'answered') {
            i.append(button(e.status === 'done' ? 'Approve' : 'Got it', () => {
                saveNote({ ...e, status: 'approved', told: e.status === 'answered' });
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
            n.replaceChildren(...e('Check these', notes.filter(e => e.status === 'done' || e.status === 'answered')), ...e('To send', notes.filter(e => !e.status)), ...e('With Claude', notes.filter(e => e.status === 'sent')), ...e('Approved, waiting in Go live', notes.filter(isApproved)), ...e('On the way to the site', notes.filter(e => !!e.release)));
            if (!notes.length) {
                n.append(el('p', {}, 'Nothing here yet. Press Point at something and click any part, or add a change for the whole tab.'));
            }
        }
        const e = notesToSend();
        o.disabled = !e.length;
        o.textContent = e.length ? `Send ${e.length} to Claude` : 'Nothing to send';
        s.hidden = !e.length;
    };
    const o = button('', () => {
        (async () => {
            const e = notesToSend();
            if (e.length) {
                o.disabled = true;
                t.textContent = 'Sending…';
                try {
                    await sendToClaude(changesMessage(e));
                    for (let t of e)
                        await saveNote({ ...t, status: 'sent' });
                    t.textContent = `Sent ${e.length}. Claude's answers show here.`;
                }
                catch (e) {
                    const n = e.code;
                    t.textContent = n === 'consent_required' ? 'Not sent. Allow this page to comment for you, then press Send again.' : 'Not sent, and your list is safe. Press Copy, then paste it to Claude in the chat.';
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
    const e = notes.filter(e => !e.status || e.status === 'done' || e.status === 'answered').length;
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
export function initNotes(e) {
    mirrorVersion = e;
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
        notesDb = await e?.use?.('db').catch(() => null) ?? null;
        if (!notesDb)
            return;
        const t = browserNotes.read();
        notesDb.collection('notes').onSnapshot(e => {
            notes = e.docs.map(e => e.data()).sort((e, t) => e.at.localeCompare(t.at));
            refreshBar();
        }, () => {
            notesDb = null;
            notes = browserNotes.read();
            refreshBar();
        });
        for (let e of t)
            await notesDb.doc('notes/' + e.id).set(e).catch(() => { });
        if (t.length)
            try {
                localStorage.removeItem(NOTES_KEY);
            }
            catch { }
    })();
}
