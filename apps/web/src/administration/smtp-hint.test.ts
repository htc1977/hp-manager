import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { smtpTestHint, smtpTestRecipient } from './smtp-hint';

describe('SMTP-Testmail', () => {
  it('nennt die gespeicherte Zieladresse', () => {
    assert.equal(smtpTestRecipient({ fromAddress: 'a@b.test', user: 'u' }), 'a@b.test');
    assert.equal(smtpTestRecipient({ fromAddress: ' ', user: 'u@b.test' }), 'u@b.test');
    const hint = smtpTestHint({ fromAddress: 'a@b.test', user: 'u' }, false);
    assert.match(hint, /geht an a@b\.test/);
    assert.match(hint, /gespeicherten Stand/);
    assert.match(smtpTestHint({ fromAddress: 'a@b.test', user: 'u' }, true), /ungespeicherte/);
  });
});
