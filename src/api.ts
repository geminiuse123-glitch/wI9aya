import { STORAGE_BUCKET, supabase } from './supabase';

export type Language = 'ar' | 'en';
export type ServiceType = 'free' | 'paid';
export type RequestStatus = 'in_progress' | 'completed' | 'cancelled';

export const ALLOWED_EXTENSIONS = ['pdf', 'doc', 'docx'] as const;
export const MAX_FILES = 10;
export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per file
export const MAX_TOTAL_BYTES = 18 * 1024 * 1024; // 18 MB total
export const MAX_TEXT_LENGTH = 50_000;

export interface SignedUploadItem {
  fileId: string;
  name: string;
  path: string;
  token: string | null;
  signedUrl: string;
  contentType: string;
  size: number;
}

export interface SubmitResult {
  code: string;
  expiresAt: string;
  notification: 'sent' | 'failed' | 'pending' | 'skipped';
  filesCount?: number;
  waitUntil?: string;
}

export interface TrackLookupResult {
  found: boolean;
  code?: string;
  status?: RequestStatus;
  service?: ServiceType;
  createdAt?: string;
  expiresAt?: string;
  additionsCount?: number;
  filesCount?: number;
  activeWaitUntil?: string | null;
}

export interface AdminFileDTO {
  id: string;
  name: string;
  contentType: string;
  size: number;
  createdAt: string;
  expiresAt: string;
}

export interface AdminAdditionDTO {
  id: string;
  text: string;
  createdAt: string;
  waitUntil: string;
  expiresAt: string;
  notificationState: string;
  notificationError: string | null;
  files: AdminFileDTO[];
}

export interface AdminRequestDTO {
  id: string;
  code: string;
  service: ServiceType;
  status: RequestStatus;
  text: string;
  createdAt: string;
  expiresAt: string;
  isExpired: boolean;
  notificationState: string;
  notificationError: string | null;
  notificationAttempts: number;
  clientLanguage: Language;
  files: AdminFileDTO[];
  additions: AdminAdditionDTO[];
}

export interface AdminStudentDTO {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  expiresAt: string;
  requests: AdminRequestDTO[];
}

export interface AdminStatsDTO {
  students: number;
  requests: number;
  files: number;
  additions: number;
  overdueExpired: number;
}

export interface AdminListResponse {
  students: AdminStudentDTO[];
  mailConfigured?: boolean;
  stats: AdminStatsDTO;
  generatedAt: string;
}

export interface CleanupSummary {
  checkedAt: string;
  dryRun: boolean;
  expiredRequestsFound: number;
  abandonedRequestsFound: number;
  abandonedAdditionsFound: number;
  expiredFilesFound: number;
  orphanStorageObjectsFound: number;
  deletedStorageObjects: number;
  deletedRequests: number;
  deletedAdditions: number;
  deletedFiles: number;
  deletedStudents: number;
  deletedRateLimits: number;
  errors: string[];
}

export class ApiError extends Error {
  code: string;
  status: number;
  file?: string;
  constructor(code: string, status = 0, file?: string) {
    super(code);
    this.code = code;
    this.status = status;
    this.file = file;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateSelectedFiles(files: File[], lang: Language): string | null {
  if (files.length > MAX_FILES) {
    return getApiErrorMessage('too_many_files', lang);
  }
  let total = 0;
  for (const file of files) {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!ALLOWED_EXTENSIONS.includes(ext as (typeof ALLOWED_EXTENSIONS)[number])) {
      return getApiErrorMessage('unsupported_file_type', lang, file.name);
    }
    if (file.size <= 0) {
      return getApiErrorMessage('invalid_file_size', lang, file.name);
    }
    if (file.size > MAX_FILE_BYTES) {
      return getApiErrorMessage('file_too_large', lang, file.name);
    }
    total += file.size;
    if (total > MAX_TOTAL_BYTES) {
      return getApiErrorMessage('total_size_exceeded', lang);
    }
  }
  return null;
}

export function getApiErrorMessage(code: string, lang: Language, file?: string): string {
  const ar = lang === 'ar';
  const suffix = file ? (ar ? ` (${file})` : ` (${file})`) : '';

  const messages: Record<string, [string, string]> = {
    service_unavailable: [
      'الخدمة غير متاحة للاستقبال حالياً. يرجى المحاولة لاحقاً أو مراسلتنا عبر support@wi9ayah.pro.',
      'The service is currently unavailable for submissions. Please try again later or email support@wi9ayah.pro.'
    ],
    rate_limited: [
      'تم تجاوز الحد المسموح من المحاولات حالياً. يرجى الانتظار قليلاً ثم إعادة المحاولة.',
      'Too many attempts right now. Please wait a moment and try again.'
    ],
    unsupported_file_type: [
      `نوع الملف غير مدعوم${suffix}. الصيغ المقبولة فقط: PDF وDOC وDOCX.`,
      `Unsupported file format${suffix}. Only PDF, DOC, and DOCX files are accepted.`
    ],
    invalid_file_size: [
      `الملف فارغ أو غير صالح${suffix}.`,
      `The file is empty or invalid${suffix}.`
    ],
    file_too_large: [
      `حجم الملف يتجاوز الحد الأقصى (10 ميجابايت لكل ملف)${suffix}.`,
      `File exceeds the maximum size (10 MB per file)${suffix}.`
    ],
    total_size_exceeded: [
      'الحجم الإجمالي للمرفقات يتجاوز الحد المسموح (18 ميجابايت).',
      'Total attachment size exceeds the allowed limit (18 MB).'
    ],
    too_many_files: [
      `يمكن إرفاق ${MAX_FILES} ملفات كحد أقصى في المرة الواحدة.`,
      `You can attach up to ${MAX_FILES} files at a time.`
    ],
    invalid_file_content: [
      `محتوى الملف لا يطابق صيغته أو قد يكون تالفاً${suffix}.`,
      `The file content does not match its format or may be corrupted${suffix}.`
    ],
    missing_uploaded_file: [
      `لم يكتمل رفع الملف${suffix}. يرجى إعادة المحاولة.`,
      `File upload did not finish${suffix}. Please try again.`
    ],
    upload_failed: [
      `تعذر رفع الملف${suffix}. تحقق من اتصال الإنترنت وحاول مجدداً.`,
      `Could not upload the file${suffix}. Check your connection and try again.`
    ],
    missing_name: ['يرجى إدخال الاسم واللقب.', 'Please enter your first and last name.'],
    invalid_name: ['الاسم المدخل غير صالح أو طويل جداً.', 'The entered name is invalid or too long.'],
    invalid_email: ['يرجى إدخال بريد إلكتروني صحيح.', 'Please enter a valid email address.'],
    content_required: ['يرجى إرفاق ملف أو لصق نص للمتابعة.', 'Please attach a file or paste text to continue.'],
    consent_required: ['يجب الموافقة على سياسة حذف البيانات خلال 48 ساعة.', 'You must accept the 48-hour deletion policy.'],
    text_too_long: ['النص الملصق يتجاوز الحد المسموح به (50,000 حرف).', 'Pasted text exceeds the 50,000-character limit.'],
    invalid_tracking_code: ['صيغة رقم المتابعة غير صحيحة (مثال: WIQ-AB23CD).', 'Invalid tracking code format (e.g. WIQ-AB23CD).'],
    not_found: [
      'لم نعثر على طلب نشط بهذا الرقم. تأكد من الرقم أو أن مدة الاحتفاظ (48 ساعة) لم تنتهِ.',
      'No active request was found with that number. Verify the code or note that 48-hour retention may have expired.'
    ],
    network_error: [
      'تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت ثم أعد المحاولة.',
      'Could not reach the server. Check your internet connection and try again.'
    ],
    body_too_large: [
      'حجم البيانات المرسلة أكبر من الحد المسموح.',
      'The submitted payload is larger than allowed.'
    ],
    unauthorized: [
      'انتهت الجلسة أو بيانات الدخول غير صحيحة.',
      'Session expired or sign-in credentials are invalid.'
    ],
    forbidden: [
      'هذا الحساب غير مخوّل للوصول إلى لوحة الإدارة.',
      'This account is not authorized to access the admin dashboard.'
    ],
    mail_not_configured: [
      'خدمة إرسال البريد غير مهيأة بعد على الخادم.',
      'Email delivery service is not configured on the server yet.'
    ],
    save_failed: [
      'تعذر حفظ الطلب حالياً. يرجى المحاولة مرة أخرى.',
      'Could not save the request right now. Please try again.'
    ]
  };

  const entry = messages[code];
  if (entry) return ar ? entry[0] : entry[1];
  return ar
    ? 'حدث خطأ أثناء الإرسال. يرجى المحاولة مجدداً أو التواصل عبر support@wi9ayah.pro.'
    : 'An error occurred while sending. Please try again or contact support@wi9ayah.pro.';
}

async function postJson<T>(url: string, body: Record<string, unknown>, extraHeaders?: Record<string, string>): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...extraHeaders
      },
      body: JSON.stringify(body)
    });
  } catch {
    throw new ApiError('network_error', 0);
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    if (!response.ok) throw new ApiError(response.status === 503 ? 'service_unavailable' : 'service_error', response.status);
  }

  if (!response.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : response.status === 503 ? 'service_unavailable' : 'service_error',
      response.status,
      typeof data.file === 'string' ? data.file : undefined
    );
  }

  return data as T;
}

async function uploadSignedFiles(uploads: SignedUploadItem[], files: File[]): Promise<void> {
  if (uploads.length !== files.length) {
    throw new ApiError('upload_failed', 500);
  }

  for (let i = 0; i < uploads.length; i++) {
    const upload = uploads[i];
    const file = files[i];

    if (supabase && upload.token) {
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .uploadToSignedUrl(upload.path, upload.token, file, {
          contentType: upload.contentType
        });
      if (!error) continue;
    }

    // Direct signed URL fallback if Supabase client isn't initialized or SDK call failed.
    let res: Response;
    try {
      res = await fetch(upload.signedUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': upload.contentType,
          'x-upsert': 'false'
        },
        body: file
      });
    } catch {
      throw new ApiError('network_error', 0, file.name);
    }
    if (!res.ok) {
      throw new ApiError('upload_failed', res.status, file.name);
    }
  }
}

export async function submitRequestFlow(
  payload: {
    first: string;
    last: string;
    email: string;
    text: string;
    service: ServiceType;
    consent: boolean;
    lang: Language;
    website: string;
    files: File[];
  },
  onPhase?: (phaseIndex: 0 | 1 | 2) => void
): Promise<SubmitResult> {
  onPhase?.(0);

  const prep = await postJson<{
    requestId?: string;
    code: string;
    expiresAt: string;
    uploadToken?: string;
    uploadRequired: boolean;
    notification?: SubmitResult['notification'];
    uploads?: SignedUploadItem[];
    filesCount?: number;
  }>('/api/requests', {
    action: 'prepare',
    first: payload.first,
    last: payload.last,
    email: payload.email,
    text: payload.text,
    service: payload.service,
    consent: payload.consent,
    lang: payload.lang,
    website: payload.website,
    files: payload.files.map(f => ({
      name: f.name,
      size: f.size,
      type: f.type
    }))
  });

  if (!prep.uploadRequired || !prep.uploads?.length || !prep.requestId || !prep.uploadToken) {
    onPhase?.(2);
    return {
      code: prep.code,
      expiresAt: prep.expiresAt,
      notification: prep.notification || 'pending',
      filesCount: prep.filesCount || 0
    };
  }

  onPhase?.(1);
  await uploadSignedFiles(prep.uploads, payload.files);

  onPhase?.(2);
  const done = await postJson<SubmitResult>('/api/requests', {
    action: 'complete',
    requestId: prep.requestId,
    uploadToken: prep.uploadToken
  });

  return done;
}

export async function lookupRequest(code: string): Promise<TrackLookupResult> {
  return postJson<TrackLookupResult>('/api/track', {
    action: 'lookup',
    code
  });
}

export async function submitAdditionFlow(
  payload: {
    code: string;
    text: string;
    website: string;
    files: File[];
  },
  onPhase?: (phaseIndex: 0 | 1 | 2) => void
): Promise<SubmitResult> {
  onPhase?.(0);

  const prep = await postJson<{
    code: string;
    additionId: string;
    waitUntil: string;
    expiresAt: string;
    uploadToken?: string;
    uploadRequired: boolean;
    notification?: SubmitResult['notification'];
    uploads?: SignedUploadItem[];
    filesCount?: number;
  }>('/api/track', {
    action: 'prepare_addition',
    code: payload.code,
    text: payload.text,
    website: payload.website,
    files: payload.files.map(f => ({
      name: f.name,
      size: f.size,
      type: f.type
    }))
  });

  if (!prep.uploadRequired || !prep.uploads?.length || !prep.uploadToken) {
    onPhase?.(2);
    return {
      code: prep.code,
      expiresAt: prep.expiresAt,
      waitUntil: prep.waitUntil,
      notification: prep.notification || 'pending',
      filesCount: prep.filesCount || 0
    };
  }

  onPhase?.(1);
  await uploadSignedFiles(prep.uploads, payload.files);

  onPhase?.(2);
  const done = await postJson<SubmitResult>('/api/track', {
    action: 'complete_addition',
    additionId: prep.additionId,
    uploadToken: prep.uploadToken
  });

  return done;
}

async function adminFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers
      }
    });
  } catch {
    throw new ApiError('network_error', 0);
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    if (!response.ok) throw new ApiError('service_error', response.status);
  }

  if (!response.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : response.status === 401 ? 'unauthorized' : 'service_error',
      response.status
    );
  }
  return data as T;
}

export function getAdminSession(token: string) {
  return adminFetch<{ authorized: boolean; email: string; role: string }>('/api/admin?action=session', token);
}

export function fetchAdminStudents(token: string, query = '', status = 'all') {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (status && status !== 'all') params.set('status', status);
  const qs = params.toString();
  return adminFetch<AdminListResponse>(`/api/admin${qs ? `?${qs}` : ''}`, token);
}

export function fetchSignedFileUrl(token: string, fileId: string, mode: 'download' | 'view' = 'download') {
  const qs = mode === 'view' ? '&mode=view' : '';
  return adminFetch<{ url: string; name: string; contentType: string; size: number; expiresIn: number }>(
    `/api/admin?action=file&id=${encodeURIComponent(fileId)}${qs}`,
    token
  );
}

export function updateRequestStatus(token: string, requestId: string, status: RequestStatus) {
  return adminFetch<{ id: string; status: RequestStatus }>('/api/admin', token, {
    method: 'PATCH',
    body: JSON.stringify({ requestId, status })
  });
}

export function retryNotification(token: string, kind: 'request' | 'addition', id: string) {
  return adminFetch<{ ok: boolean; notificationState: string; error: string | null }>('/api/admin', token, {
    method: 'PATCH',
    body: JSON.stringify({ action: 'retry_notification', kind, id })
  });
}

export function deleteRequestRecord(token: string, requestId: string) {
  return adminFetch<{ ok: boolean; deletedStorageObjects: number; deletedRequests: number }>(
    `/api/admin?requestId=${encodeURIComponent(requestId)}`,
    token,
    { method: 'DELETE' }
  );
}

export function runAdminCleanup(token: string, dryRun = false) {
  return adminFetch<CleanupSummary>('/api/admin', token, {
    method: 'POST',
    body: JSON.stringify({ action: 'run_cleanup', dryRun })
  });
}
