const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

/**
 * The backend trusts fields on users/{uid} (role, wallet, flagged, personaStatus,
 * agency and billing data), and the apps never talk to Firestore directly, so the
 * client rules must stay deny-all. This fails as soon as someone adds an `allow`
 * that can be true; a rule that opens client access needs its own emulator tests.
 */
test('firestore.rules grants clients no access', () => {
  const rules = fs.readFileSync(path.resolve(__dirname, '../firestore.rules'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');

  const allows = rules.match(/\ballow\b[^;]*;/g) || [];
  assert.ok(allows.length > 0, 'expected an explicit deny-all rule');
  for (const statement of allows) {
    assert.match(statement.replace(/\s+/g, ' '), /^allow [a-z, ]+: if false;$/, `client access granted by: ${statement.trim()}`);
  }
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
});
