const test = require('node:test');
const assert = require('node:assert/strict');
const { skippedAudioReview } = require('../src/services/qaInsightService');

test('skippedAudioReview maps Gemini billing/quota/fallback to failed, not clear', () => {
  for (const source of ['billing', 'quota', 'fallback']) {
    const row = skippedAudioReview(source, `Audio analysis failed: ${source}`);
    assert.equal(row.status, 'failed');
    assert.equal(row.source, source);
    assert.equal(row.violations.length, 0);
  }
});

test('skippedAudioReview keeps skip paths as clear', () => {
  for (const source of ['disabled', 'no_recording', 'mock_call', 'no_rules', 'recording_fetch_failed']) {
    assert.equal(skippedAudioReview(source, 'skipped').status, 'clear');
  }
});
