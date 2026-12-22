import assert from 'node:assert/strict';
import test from 'node:test';
import {
  generateTrackingCode,
  getFileExtension,
  sanitizeFilename,
  signUploadToken,
  TRACKING_CODE_REGEX,
  validateBase64Files,
  validateFileManifest,
  validatePrepareRequest,
  verifyFileMagicBytes,
  verifyUploadToken
} from '../server/validation.js';

const PDF_BYTES = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n', 'ascii');
const DOC_BYTES = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00]);
const DOCX_BYTES = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);

test('generateTrackingCode matches WIQ-XXXXXX format', () => {
  for (let i = 0; i < 50; i++) {
    const code = generateTrackingCode();
    assert.match(code, TRACKING_CODE_REGEX);
  }
});

test('sanitizeFilename strips traversal and preserves Arabic filenames', () => {
  assert.equal(sanitizeFilename('../../secret/بحث_الماجستير.docx'), 'بحث_الماجستير.docx');
  assert.equal(sanitizeFilename('C:\\fakepath\\خطة:البحث?.pdf'), 'خطةالبحث.pdf');
  assert.equal(getFileExtension('بحث.تخرج.DOCX'), 'docx');
  assert.equal(getFileExtension('noext'), '');
});

test('verifyFileMagicBytes accepts valid PDF/DOC/DOCX and rejects spoofed files', () => {
  assert.equal(verifyFileMagicBytes('pdf', PDF_BYTES), true);
  assert.equal(verifyFileMagicBytes('doc', DOC_BYTES), true);
  assert.equal(verifyFileMagicBytes('docx', DOCX_BYTES), true);

  const fake = Buffer.from('not a real document', 'utf8');
  assert.equal(verifyFileMagicBytes('pdf', fake), false);
  assert.equal(verifyFileMagicBytes('doc', fake), false);
  assert.equal(verifyFileMagicBytes('docx', fake), false);
  assert.equal(verifyFileMagicBytes('pdf', DOCX_BYTES), false);
});

test('validateFileManifest enforces allowed formats, sizes, and content requirement', () => {
  assert.equal(validateFileManifest([], false).error, 'content_required');
  assert.equal(validateFileManifest([], true).files.length, 0);
  assert.equal(validateFileManifest([{ name: 'script.exe', size: 100 }], false).error, 'unsupported_file_type');
  assert.equal(validateFileManifest([{ name: 'empty.pdf', size: 0 }], false).error, 'invalid_file_size');
  assert.equal(validateFileManifest([{ name: 'huge.pdf', size: 11 * 1024 * 1024 }], false).error, 'file_too_large');
  assert.equal(
    validateFileManifest(
      [
        { name: 'a.pdf', size: 10 * 1024 * 1024 },
        { name: 'b.pdf', size: 9 * 1024 * 1024 }
      ],
      false
    ).error,
    'total_size_exceeded'
  );
  const ok = validateFileManifest([{ name: 'ملف.docx', size: 2048 }], false);
  assert.equal(ok.error, undefined);
  assert.equal(ok.files[0].ext, 'docx');
});

test('validateBase64Files rejects mismatched magic bytes', () => {
  const spoofed = validateBase64Files(
    [{ name: 'fake.pdf', content: Buffer.from('hello world').toString('base64') }],
    false
  );
  assert.equal(spoofed.error, 'invalid_file_content');

  const valid = validateBase64Files(
    [{ name: 'real.pdf', content: PDF_BYTES.toString('base64') }],
    false
  );
  assert.equal(valid.error, undefined);
  assert.equal(valid.files.length, 1);
  assert.equal(valid.files[0].sha256.length, 64);
});

test('validatePrepareRequest enforces consent, email, and honeypot', () => {
  const base = {
    first: 'سارة',
    last: 'علي',
    email: 'Sara@Example.COM',
    service: 'free',
    text: 'نص تجريبي للتنسيق',
    consent: true,
    files: []
  };
  const ok = validatePrepareRequest(base);
  assert.equal(ok.error, undefined);
  assert.equal(ok.data.emailNormalized, 'sara@example.com');

  assert.equal(validatePrepareRequest({ ...base, consent: false }).error, 'consent_required');
  assert.equal(validatePrepareRequest({ ...base, email: 'bad' }).error, 'invalid_email');
  assert.equal(validatePrepareRequest({ ...base, website: 'http://spam.example' }).error, 'invalid_request');
});

test('HMAC upload token validates signature, scope, and expiry', () => {
  const secret = 'test-secret-key-123';
  const tok = signUploadToken({ scope: 'request_complete', requestId: 'req-1' }, secret, 5000);
  assert.ok(verifyUploadToken(tok, secret, { scope: 'request_complete', requestId: 'req-1' }));
  assert.equal(verifyUploadToken(tok, secret, { scope: 'request_complete', requestId: 'req-2' }), null);
  assert.equal(verifyUploadToken(tok, 'wrong-secret', { scope: 'request_complete', requestId: 'req-1' }), null);

  const expired = signUploadToken({ scope: 'request_complete', requestId: 'req-1' }, secret, -10);
  assert.equal(verifyUploadToken(expired, secret, { scope: 'request_complete', requestId: 'req-1' }), null);
});
