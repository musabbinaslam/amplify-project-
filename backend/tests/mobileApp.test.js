const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildAppReturnDeepLink,
  pushCredentialSidFor,
  dialTimeoutForAgent,
  mobileAppScheme,
} = require('../src/utils/mobileApp');

function withEnv(vars, fn) {
  const saved = {};
  for (const [k, v] of Object.entries(vars)) {
    saved[k] = process.env[k];
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  try { return fn(); } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
}

test('billing return keeps only a well-formed checkout session id', () => {
  withEnv({ MOBILE_APP_SCHEME: undefined }, () => {
    assert.equal(
      buildAppReturnDeepLink('billing', { payment: 'success', session_id: 'cs_test_a1B2c3D4e5' }),
      'callsflow://billing?payment=success&session_id=cs_test_a1B2c3D4e5',
    );
    assert.equal(
      buildAppReturnDeepLink('billing', { payment: 'success', session_id: 'https://evil.example/x' }),
      'callsflow://billing?payment=success',
    );
    assert.equal(buildAppReturnDeepLink('billing', { payment: 'weird' }), 'callsflow://billing?payment=cancelled');
  });
});

test('persona return forwards the inquiry id and status only', () => {
  withEnv({ MOBILE_APP_SCHEME: undefined }, () => {
    assert.equal(
      buildAppReturnDeepLink('persona', { 'inquiry-id': 'inq_AbCd1234EfGh', status: 'completed', extra: 'x' }),
      'callsflow://persona?inquiryId=inq_AbCd1234EfGh&status=completed',
    );
    assert.equal(buildAppReturnDeepLink('persona', { 'inquiry-id': '<script>' }), 'callsflow://persona?');
  });
});

test('unknown return targets are rejected and the scheme cannot be hijacked', () => {
  assert.equal(buildAppReturnDeepLink('anything', {}), null);
  withEnv({ MOBILE_APP_SCHEME: 'https://evil.example' }, () => {
    assert.equal(mobileAppScheme(), 'callsflow');
  });
  withEnv({ MOBILE_APP_SCHEME: 'callsflowdev' }, () => {
    assert.equal(buildAppReturnDeepLink('billing', { payment: 'cancelled' }), 'callsflowdev://billing?payment=cancelled');
  });
});

test('push credential is read per platform and must look like a credential SID', () => {
  const sid = `CR${'a1'.repeat(16)}`;
  withEnv({ TWILIO_PUSH_CREDENTIAL_SID_IOS: sid, TWILIO_PUSH_CREDENTIAL_SID_ANDROID: 'not-a-sid' }, () => {
    assert.equal(pushCredentialSidFor('ios'), sid);
    assert.equal(pushCredentialSidFor('android'), null);
    assert.equal(pushCredentialSidFor('web'), null);
  });
});

test('mobile agents ring longer than web agents, within the stale-ringing limit', () => {
  withEnv({ MOBILE_DIAL_TIMEOUT_SECONDS: undefined }, () => {
    assert.equal(dialTimeoutForAgent({ client: 'web' }), 10);
    assert.equal(dialTimeoutForAgent({}), 10);
    assert.equal(dialTimeoutForAgent(null), 10);
    assert.equal(dialTimeoutForAgent({ client: 'mobile' }), 15);
  });
  withEnv({ MOBILE_DIAL_TIMEOUT_SECONDS: '60' }, () => {
    assert.equal(dialTimeoutForAgent({ client: 'mobile' }), 18);
  });
  withEnv({ MOBILE_DIAL_TIMEOUT_SECONDS: '3' }, () => {
    assert.equal(dialTimeoutForAgent({ client: 'mobile' }), 10);
  });
});
