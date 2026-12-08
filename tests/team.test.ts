import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isTeamEmail } from '../src/lib/team.ts';

const D = ['ugenticai.com', 'soaringmedia.in'];
test('team domain allowed, any case/space', () => assert.equal(isTeamEmail('  Ana@UgenticAI.com ', D, []), true));
test('other domain refused', () => assert.equal(isTeamEmail('ana@gmail.com', D, []), false));
test('lookalike subdomain refused', () => assert.equal(isTeamEmail('ana@evil.ugenticai.com', D, []), false));
test('invited email allowed', () => assert.equal(isTeamEmail('Guest@gmail.com', D, ['guest@gmail.com']), true));
test('no @ refused', () => assert.equal(isTeamEmail('ugenticai.com', D, []), false));

import { signInAllowed, bypassAllowed, flagOn } from '../src/lib/team.ts';
test('open sign-in allows any email', () => assert.equal(signInAllowed('a@gmail.com', false, D, []), true));
test('team-only refuses non-team', () => assert.equal(signInAllowed('a@gmail.com', true, D, []), false));
test('team-only allows team', () => assert.equal(signInAllowed('a@ugenticai.com', true, D, []), true));
test('bypass on preview without auth', () => assert.equal(bypassAllowed(false, 'preview'), true));
test('no bypass in production', () => assert.equal(bypassAllowed(false, 'production'), false));
test('no bypass when configured', () => assert.equal(bypassAllowed(true, 'preview'), false));
test('bypass in local dev', () => assert.equal(bypassAllowed(false, undefined), true));
test('flagOn true/1 any case', () => { assert.equal(flagOn('TRUE'), true); assert.equal(flagOn('1'), true); });
test('flagOn false/undefined/yes', () => { assert.equal(flagOn('false'), false); assert.equal(flagOn(undefined), false); assert.equal(flagOn('yes'), false); });
