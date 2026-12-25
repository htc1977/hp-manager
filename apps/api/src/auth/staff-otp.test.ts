import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hashStaffOtpCode, otpGloballyDisabled, staffOtpCodesMatch } from './staff-otp';

describe('Mitarbeiter-OTP Hilfen', () => {
  it('erkennt DISABLE_OTP nur bei wahren Werten', () => {
    assert.equal(otpGloballyDisabled(undefined), false);
    assert.equal(otpGloballyDisabled(''), false);
    assert.equal(otpGloballyDisabled('false'), false);
    assert.equal(otpGloballyDisabled('true'), true);
    assert.equal(otpGloballyDisabled('TRUE'), true);
    assert.equal(otpGloballyDisabled('1'), true);
  });

  it('vergleicht E-Mail-Codes über den Hash', () => {
    const hash = hashStaffOtpCode('123456');
    assert.equal(staffOtpCodesMatch(hash, '123456'), true);
    assert.equal(staffOtpCodesMatch(hash, '000000'), false);
    assert.equal(hash.includes('123456'), false);
  });
});
