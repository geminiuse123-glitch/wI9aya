import assert from 'node:assert/strict';
import test from 'node:test';
import {
  generateThesisCode,
  generateTrackingCode,
  getFileExtension,
  sanitizeFilename,
  signUploadToken,
  THESIS_CODE_REGEX,
  TRACKING_CODE_REGEX,
  validateAvatarBase64,
  validateBase64Files,
  validateFileManifest,
  validateFormattingPrefs,
  validatePrepareRequest,
  validatePushSubscription,
  validateRatingInput,
  validateRevisionInput,
  validateSignupInput,
  validateSupportMessage,
  validateThesisInquiry,
  verifyFileMagicBytes,
  verifyImageMagicBytes,
  verifyUploadToken
} from '../server/validation.js';

const PDF_BYTES = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n', 'ascii');
const DOC_BYTES = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00]);
const DOCX_BYTES = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const JPG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const WEBP_BYTES = Buffer.from('RIFF\x24\x00\x00\x00WEBP', 'binary');

test('generateTrackingCode matches WIQ-XXXXXX format', () => {
  for (let i = 0; i < 50; i++) {
    assert.match(generateTrackingCode(), TRACKING_CODE_REGEX);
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
});

test('verifyImageMagicBytes and validateAvatarBase64 enforce PNG/JPG/WebP', () => {
  assert.equal(verifyImageMagicBytes('png', PNG_BYTES), true);
  assert.equal(verifyImageMagicBytes('jpg', JPG_BYTES), true);
  assert.equal(verifyImageMagicBytes('webp', WEBP_BYTES), true);
  assert.equal(verifyImageMagicBytes('png', Buffer.from('fake png image!!')), false);

  assert.equal(validateAvatarBase64(null).avatar, null);
  assert.equal(validateAvatarBase64({ name: 'bad.svg', content: Buffer.from('<svg/>').toString('base64') }).error, 'unsupported_avatar_type');
  assert.equal(validateAvatarBase64({ name: 'fake.png', content: Buffer.from('not a png at all').toString('base64') }).error, 'invalid_avatar');
  const ok = validateAvatarBase64({ name: 'me.png', content: PNG_BYTES.toString('base64') });
  assert.equal(ok.error, undefined);
  assert.equal(ok.avatar.contentType, 'image/png');
});

test('validateSignupInput enforces required avatar, password length, and terms', () => {
  const base = {
    first: 'سارة',
    last: 'علي',
    email: 'Sara@Example.COM',
    password: 'StrongPassword1!',
    terms: true,
    avatar: { name: 'p.png', content: PNG_BYTES.toString('base64') }
  };
  const ok = validateSignupInput(base);
  assert.equal(ok.error, undefined);
  assert.equal(ok.data.emailNormalized, 'sara@example.com');
  assert.equal(validateSignupInput({ ...base, avatar: null }).error, 'avatar_required');
  assert.equal(validateSignupInput({ ...base, terms: false }).error, 'terms_required');
  assert.equal(validateSignupInput({ ...base, password: 'short' }).error, 'weak_password');
  assert.equal(validateSignupInput({ ...base, email: 'invalid' }).error, 'invalid_email');
});

test('validateSupportMessage enforces non-empty text and max length', () => {
  assert.equal(validateSupportMessage({ body: '   ' }).error, 'message_required');
  assert.equal(validateSupportMessage({ body: 'a'.repeat(5001) }).error, 'message_too_long');
  assert.equal(validateSupportMessage({ body: 'مرحباً فريق الدعم' }).data.body, 'مرحباً فريق الدعم');
});

test('validateFileManifest enforces allowed formats, sizes, and content requirement', () => {
  assert.equal(validateFileManifest([], false).error, 'content_required');
  assert.equal(validateFileManifest([], true).files.length, 0);
  assert.equal(validateFileManifest([{ name: 'script.exe', size: 100 }], false).error, 'unsupported_file_type');
  assert.equal(validateFileManifest([{ name: 'empty.pdf', size: 0 }], false).error, 'invalid_file_size');
  assert.equal(validateFileManifest([{ name: 'huge.pdf', size: 11 * 1024 * 1024 }], false).error, 'file_too_large');
});

test('validateBase64Files rejects mismatched magic bytes', () => {
  assert.equal(
    validateBase64Files([{ name: 'fake.pdf', content: Buffer.from('hello world').toString('base64') }], false).error,
    'invalid_file_content'
  );
  assert.equal(
    validateBase64Files([{ name: 'real.pdf', content: PDF_BYTES.toString('base64') }], false).files.length,
    1
  );
});

test('validatePrepareRequest blocks paid services when coming soon', () => {
  const base = {
    first: 'سارة',
    last: 'علي',
    email: 'sara@example.com',
    service: 'free',
    text: 'نص تجريبي',
    consent: true,
    files: []
  };
  assert.equal(validatePrepareRequest(base).error, undefined);
  assert.equal(validatePrepareRequest({ ...base, service: 'paid' }).error, 'service_coming_soon');
  assert.equal(validatePrepareRequest({ ...base, consent: false }).error, 'consent_required');
});

test('HMAC upload token validates signature, scope, and expiry', () => {
  const secret = 'test-secret-key-123';
  const tok = signUploadToken({ scope: 'request_complete', requestId: 'req-1' }, secret, 5000);
  assert.ok(verifyUploadToken(tok, secret, { scope: 'request_complete', requestId: 'req-1' }));
  assert.equal(verifyUploadToken(tok, secret, { scope: 'request_complete', requestId: 'req-2' }), null);
  assert.equal(verifyUploadToken(tok, 'wrong-secret', { scope: 'request_complete', requestId: 'req-1' }), null);
});

test('reference images PNG/JPG/WebP pass magic byte verification in doc uploads', () => {
  assert.equal(verifyFileMagicBytes('png', PNG_BYTES), true);
  assert.equal(verifyFileMagicBytes('jpg', JPG_BYTES), true);
  assert.equal(verifyFileMagicBytes('jpeg', JPG_BYTES), true);
  assert.equal(verifyFileMagicBytes('webp', WEBP_BYTES), true);
  assert.equal(verifyFileMagicBytes('png', Buffer.from('not an image')), false);
  const manifest = validateFileManifest([{ name: 'notes.png', size: 1024 }, { name: 'page.jpg', size: 2048 }], false);
  assert.equal(manifest.error, undefined);
  assert.equal(manifest.files.length, 2);
});

test('formatting preferences, rating, revision, thesis inquiry, and push validation', () => {
  for (let i = 0; i < 20; i++) {
    assert.match(generateThesisCode(), THESIS_CODE_REGEX);
  }
  const prefs = validateFormattingPrefs({
    docType: 'thesis_plan',
    citationStyle: 'apa',
    fontChoice: 'cairo',
    lineSpacing: '1.5',
    formattingNotes: 'هوامش 2.5 سم'
  });
  assert.equal(prefs.docType, 'thesis_plan');
  assert.equal(prefs.citationStyle, 'apa');
  assert.equal(prefs.fontChoice, 'cairo');
  assert.equal(prefs.lineSpacing, '1.5');
  assert.equal(prefs.formattingNotes, 'هوامش 2.5 سم');

  const fallback = validateFormattingPrefs({ docType: 'bad', citationStyle: 'bad' });
  assert.equal(fallback.docType, 'other');
  assert.equal(fallback.citationStyle, 'none');

  const sampleUuid = '11111111-1111-4111-8111-111111111111';
  assert.equal(validateRatingInput({ requestId: 'bad', rating: 5 }).error, 'invalid_request_id');
  assert.equal(validateRatingInput({ requestId: sampleUuid, rating: 0 }).error, 'invalid_rating');
  assert.equal(validateRatingInput({ requestId: sampleUuid, rating: 6 }).error, 'invalid_rating');
  assert.equal(validateRatingInput({ requestId: sampleUuid, rating: 5, comment: 'ممتاز' }).data.rating, 5);

  assert.equal(validateRevisionInput({ requestId: 'bad', note: 'تعديل' }).error, 'invalid_request_id');
  assert.equal(validateRevisionInput({ requestId: sampleUuid, note: '   ' }).error, 'revision_note_required');
  assert.equal(validateRevisionInput({ requestId: sampleUuid, note: 'تعديل رقم الصفحة الأولى' }).data.note, 'تعديل رقم الصفحة الأولى');

  const badWa = validateThesisInquiry({ first: 'أحمد', last: 'علي', whatsapp: '123', degree: 'master', topic: 'الذكاء الاصطناعي' });
  assert.equal(badWa.error, 'invalid_whatsapp');
  const badDeg = validateThesisInquiry({ first: 'أحمد', last: 'علي', whatsapp: '+201001234567', degree: 'diploma', topic: 'الذكاء الاصطناعي' });
  assert.equal(badDeg.error, 'invalid_degree');
  const okThesis = validateThesisInquiry({ first: 'أحمد', last: 'علي', whatsapp: '+20 100 123 4567', degree: 'phd', topic: 'تطوير التعليم الجامعي' });
  assert.equal(okThesis.error, undefined);
  assert.equal(okThesis.data.degree, 'phd');

  const badPush = validatePushSubscription({ subscription: { endpoint: 'http://insecure.local/push' } });
  assert.ok(badPush.error);
  const okPush = validatePushSubscription({
    subscription: {
      endpoint: 'https://fcm.googleapis.com/fcm/send/sample-endpoint-123456',
      keys: { p256dh: 'B'.repeat(40), auth: 'A'.repeat(16) }
    }
  });
  assert.equal(okPush.error, undefined);
});
