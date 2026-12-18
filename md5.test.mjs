// Lancer : node md5.test.mjs
import assert from 'node:assert/strict';
import { md5 } from './md5.js';

assert.equal(md5(''), 'd41d8cd98f00b204e9800998ecf8427e');
assert.equal(md5('abc'), '900150983cd24fb0d6963f7d28e17f72');
assert.equal(md5('The quick brown fox jumps over the lazy dog'), '9e107d9d372bb6826bd81d3542a419d6');
assert.equal(md5('a'.repeat(56)), '3b0c8ac703f828b04c6c197006d17218'); // bord de bloc
assert.equal(md5('sesame' + 'c19b2d'), '26719a1196d2a940705a59634eb18eab'); // exemple de la doc Subsonic
console.log('md5 ok');
