function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function serviceLabel(service) {
  return service === 'paid' ? 'Paid advanced service / خدمة متقدمة مدفوعة' : 'Free student formatting / تنسيق مجاني للطلبة';
}

export function buildNotificationEmail({
  kind,
  idempotencyKey,
  trackingCode,
  student,
  service,
  text,
  files = [],
  createdAt,
  expiresAt,
  waitUntil = null,
  clientLanguage = 'ar',
  attachmentsNote = ''
}) {
  const isAddition = kind === 'addition';
  const subject = isAddition
    ? `WI9AYAH PRO · Addition · ${trackingCode}`
    : `WI9AYAH PRO · ${trackingCode}`;

  const textLines = [
    isAddition ? 'WI9AYAH PRO — New Addition to Existing Request' : 'WI9AYAH PRO — New Student Request',
    `Tracking Code: ${trackingCode}`,
    `Student: ${student.first_name} ${student.last_name}`,
    `Student Email: ${student.email}`,
    `Service: ${serviceLabel(service)}`,
    `Language: ${clientLanguage.toUpperCase()}`,
    `Submitted At (UTC): ${createdAt}`,
    ...(waitUntil ? [`Addition Wait Until (UTC, 24h max): ${waitUntil}`] : []),
    `Scheduled Retention Deletion (UTC, 48h): ${expiresAt}`,
    `Attachments (${files.length}): ${files.length ? files.map(f => `${f.name} (${formatBytes(f.size)})`).join(', ') : 'None'}`,
    ...(attachmentsNote ? [`Note: ${attachmentsNote}`] : []),
    '',
    '--- Submitted Text ---',
    text || '(No text provided — see attached files.)'
  ];

  const filesHtml = files.length
    ? `<ul>${files.map(f => `<li>${escapeHtml(f.name)} <span style="color:#536b64">(${escapeHtml(formatBytes(f.size))})</span></li>`).join('')}</ul>`
    : '<p style="color:#536b64">None</p>';

  const html = `
  <div style="font-family:'Segoe UI',Tahoma,Arial,sans-serif;max-width:640px;margin:0 auto;color:#203a36;line-height:1.6;">
    <div style="background:#174c44;color:#fff;padding:18px 22px;border-radius:12px 12px 0 0;">
      <strong style="font-size:16px;">WI9AYAH PRO</strong>
      <div style="font-size:13px;opacity:0.9;margin-top:4px;">${isAddition ? 'New Addition / إضافة جديدة' : 'New Request / طلب جديد'} · <span dir="ltr">${escapeHtml(trackingCode)}</span></div>
    </div>
    <div style="border:1px solid #dce4d9;border-top:0;border-radius:0 0 12px 12px;padding:20px 22px;background:#fffefa;">
      <table style="width:100%;border-collapse:collapse;font-size:14px;">
        <tr><td style="padding:6px 0;color:#536b64;width:165px;">Tracking Code</td><td style="padding:6px 0;font-weight:700;" dir="ltr">${escapeHtml(trackingCode)}</td></tr>
        <tr><td style="padding:6px 0;color:#536b64;">Student</td><td style="padding:6px 0;">${escapeHtml(`${student.first_name} ${student.last_name}`)}</td></tr>
        <tr><td style="padding:6px 0;color:#536b64;">Student Email</td><td style="padding:6px 0;" dir="ltr">${escapeHtml(student.email)}</td></tr>
        <tr><td style="padding:6px 0;color:#536b64;">Service</td><td style="padding:6px 0;">${escapeHtml(serviceLabel(service))}</td></tr>
        <tr><td style="padding:6px 0;color:#536b64;">Submitted At</td><td style="padding:6px 0;" dir="ltr">${escapeHtml(createdAt)}</td></tr>
        ${waitUntil ? `<tr><td style="padding:6px 0;color:#536b64;">Addition Wait Until</td><td style="padding:6px 0;" dir="ltr">${escapeHtml(waitUntil)}</td></tr>` : ''}
        <tr><td style="padding:6px 0;color:#536b64;">48h Deletion Target</td><td style="padding:6px 0;" dir="ltr">${escapeHtml(expiresAt)}</td></tr>
      </table>
      <hr style="border:0;border-top:1px solid #dce4d9;margin:16px 0;" />
      <h3 style="margin:0 0 8px;font-size:15px;">Attachments (${files.length})</h3>
      ${filesHtml}
      ${attachmentsNote ? `<p style="color:#884b25;font-size:13px;">${escapeHtml(attachmentsNote)}</p>` : ''}
      <h3 style="margin:16px 0 8px;font-size:15px;">Submitted Text</h3>
      <div style="white-space:pre-wrap;background:#f4f7f1;border:1px solid #dce4d9;border-radius:8px;padding:12px;font-size:14px;">${escapeHtml(text || '(No text provided — see attached files.)')}</div>
      <p style="margin-top:18px;font-size:12px;color:#536b64;">
        Retention note: Application records &amp; Supabase Storage files are scheduled for deletion 48 hours after request creation.
        Email copies delivered to this inbox follow the mailbox owner's retention rules.
      </p>
    </div>
  </div>`;

  return {
    idempotencyKey,
    subject,
    text: textLines.join('\n'),
    html,
    replyTo: student.email,
    attachments: files
      .filter(f => f.bytes && f.bytes.length > 0)
      .map(f => ({
        filename: f.name,
        content: f.bytes.toString('base64')
      }))
  };
}

/**
 * Sends notification email via Resend.
 * Never returns or throws the private recipient address or API key.
 */
export async function sendResendEmail({
  mailKey,
  mailFrom,
  recipient,
  payload,
  fetchImpl = globalThis.fetch
}) {
  if (!mailKey || !mailFrom || !recipient) {
    return { ok: false, state: 'skipped', errorCode: 'mail_not_configured' };
  }

  try {
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${mailKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': payload.idempotencyKey
      },
      body: JSON.stringify({
        from: mailFrom,
        to: [recipient],
        reply_to: payload.replyTo,
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
        attachments: payload.attachments
      })
    });

    if (response?.ok) {
      return { ok: true, state: 'sent', errorCode: null };
    }

    const status = response?.status || 0;
    return { ok: false, state: 'failed', errorCode: `mail_http_${status}` };
  } catch {
    return { ok: false, state: 'failed', errorCode: 'mail_network_error' };
  }
}
