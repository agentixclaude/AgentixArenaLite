import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isTeamEmail } from '../src/lib/team.ts';

const D = ['ugenticai.com', 'soaringmedia.in'];
test('team domain allowed, any case/space', () => assert.equal(isTeamEmail('  Ana@UgenticAI.com ', D, []), true));
test('other domain refused', () => assert.equal(isTeamEmail('ana@gmail.com', D, []), false));
test('lookalike subdomain refused', () => assert.equal(isTeamEmail('ana@evil.ugenticai.com', D, []), false));
test('invited email allowed', () => assert.equal(isTeamEmail('Guest@gmail.com', D, ['guest@gmail.com']), true));
test('no @ refused', () => assert.equal(isTeamEmail('ugenticai.com', D, []), false));
