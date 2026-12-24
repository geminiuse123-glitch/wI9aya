import { STORAGE_BUCKET, supabase } from './supabase';

export type Language = 'ar' | 'en';
export type ServiceType = 'free' | 'paid';
export type RequestStatus = 'in_progress' | 'waiting_merge' | 'completed' | 'cancelled';
export type DocType = 'university_research' | 'report' | 'thesis_plan' | 'graduation_thesis' | 'other';
export type CitationStyle = 'none' | 'apa' | 'mla' | 'chicago' | 'harvard';
export type FontChoice = 'default' | 'traditional_arabic' | 'amiri' | 'cairo' | 'times_new_roman' | 'arial';
export type LineSpacing = 'default' | '1.0' | '1.15' | '1.5' | '2.0';
export type ThesisDegree = 'bachelor' | 'master' | 'phd';
export type ThesisStatus = 'new' | 'contacted' | 'in_progress' | 'closed';

export interface FormattingPrefs {
  docType: DocType;
  citationStyle: CitationStyle;
  fontChoice: FontChoice;
  lineSpacing: LineSpacing;
  formattingNotes: string;
}

export const ALLOWED_EXTENSIONS = ['pdf', 'doc', 'docx', 'png', 'jpg', 'jpeg', 'webp'] as const;
export const ALLOWED_IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp'] as const;
export const ALLOWED_FILE_ACCEPT = '.pdf,.doc,.docx,.png,.jpg,.jpeg,.webp';

export function isImageFile(file: { contentType?: string; name?: string }): boolean {
  if (file.contentType?.startsWith('image/')) return true;
  const ext = (file.name || '').split('.').pop()?.toLowerCase() || '';
  return ALLOWED_IMAGE_EXTENSIONS.includes(ext as (typeof ALLOWED_IMAGE_EXTENSIONS)[number]);
}

export function getDocTypeLabel(v: string | undefined, lang: Language): string {
  const ar = lang === 'ar';
  const map: Record<string, [string, string]> = {
    university_research: ['بحث جامعي', 'University research'],
    report: ['تقرير أكاديمي', 'Academic report'],
    thesis_plan: ['خطة رسالة', 'Thesis proposal'],
    graduation_thesis: ['مذكرة تخرج', 'Graduation thesis'],
    other: ['مستند آخر', 'Other document']
  };
  const e = map[v || 'other'] || map.other;
  return ar ? e[0] : e[1];
}

export function getCitationLabel(v: string | undefined, lang: Language): string {
  const ar = lang === 'ar';
  const map: Record<string, [string, string]> = {
    none: ['بدون توثيق محدد', 'No specific style'],
    apa: ['APA 7', 'APA 7'],
    mla: ['MLA 9', 'MLA 9'],
    chicago: ['Chicago', 'Chicago'],
    harvard: ['Harvard', 'Harvard']
  };
  const e = map[v || 'none'] || map.none;
  return ar ? e[0] : e[1];
}

export function getFontLabel(v: string | undefined, lang: Language): string {
  const ar = lang === 'ar';
  const map: Record<string, [string, string]> = {
    default: ['خط قياسي مناسب', 'Standard default'],
    traditional_arabic: ['Traditional Arabic', 'Traditional Arabic'],
    amiri: ['Amiri (أميري)', 'Amiri'],
    cairo: ['Cairo (كايرو)', 'Cairo'],
    times_new_roman: ['Times New Roman', 'Times New Roman'],
    arial: ['Arial', 'Arial']
  };
  const e = map[v || 'default'] || map.default;
  return ar ? e[0] : e[1];
}

export function getSpacingLabel(v: string | undefined, lang: Language): string {
  const ar = lang === 'ar';
  if (!v || v === 'default') return ar ? 'تباعد قياسي' : 'Default spacing';
  return ar ? `تباعد ${v}` : `${v} spacing`;
}

export function getDegreeLabel(v: string | undefined, lang: Language): string {
  const ar = lang === 'ar';
  const map: Record<string, [string, string]> = {
    bachelor: ['ليسانس / بكالوريوس', 'Bachelor'],
    master: ['ماستر / ماجستير', 'Master'],
    phd: ['دكتوراه', 'PhD']
  };
  const e = map[v || 'master'] || map.master;
  return ar ? e[0] : e[1];
}

export function getThesisStatusLabel(v: ThesisStatus | string, lang: Language): string {
  const ar = lang === 'ar';
  const map: Record<string, [string, string]> = {
    new: ['جديد', 'New'],
    contacted: ['تم التواصل', 'Contacted'],
    in_progress: ['قيد التجهيز', 'In progress'],
    closed: ['مغلق', 'Closed']
  };
  const e = map[v] || map.new;
  return ar ? e[0] : e[1];
}

export function formatCountdown(expiresAt: string, lang: Language): { label: string; level: 'ok' | 'warn' | 'urgent' | 'expired' } {
  const diff = Date.parse(expiresAt) - Date.now();
  const ar = lang === 'ar';
  if (!Number.isFinite(diff) || diff <= 0) {
    return { label: ar ? 'انتهت مدة الحفظ (سنة)' : '1-year storage ended', level: 'expired' };
  }
  const days = Math.ceil(diff / (24 * 3_600_000));
  if (days >= 2) {
    const label = ar ? `محفوظ ${days} يوماً` : `Stored ${days}d`;
    return { label, level: days <= 14 ? 'warn' : 'ok' };
  }
  const hours = Math.max(1, Math.ceil(diff / 3_600_000));
  return {
    label: ar ? `متبقٍ ${hours} ساعة` : `${hours}h left`,
    level: hours <= 6 ? 'urgent' : 'warn'
  };
}

export interface PublicReviewDTO {
  name: string;
  rating: number;
  comment: string;
  docType: string;
  ratedAt: string | null;
}

export async function fetchPublicReviews(): Promise<PublicReviewDTO[]> {
  try {
    const res = await fetch('/api/thesis?action=reviews');
    if (!res.ok) return [];
    const data = (await res.json()) as { reviews?: PublicReviewDTO[] };
    return Array.isArray(data.reviews) ? data.reviews : [];
  } catch {
    return [];
  }
}
export const MAX_FILES = 10;
export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per file
export const MAX_TOTAL_BYTES = 18 * 1024 * 1024; // 18 MB total
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB max avatar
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
  deliverablesCount?: number;
  activeWaitUntil?: string | null;
}

export interface FileDTO {
  id: string;
  name: string;
  role?: 'submission' | 'addition' | 'deliverable';
  contentType: string;
  size: number;
  createdAt: string;
  expiresAt: string;
}

export type AdminFileDTO = FileDTO;

export interface AdditionDTO {
  id: string;
  text: string;
  createdAt: string;
  waitUntil: string;
  files: FileDTO[];
}

export interface AccountProfileDTO {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  termsAccepted: boolean;
  createdAt: string;
}

export interface AccountRequestDTO {
  id: string;
  code: string;
  service: ServiceType;
  status: RequestStatus;
  text: string;
  deliveryNote: string;
  deliveredAt: string | null;
  createdAt: string;
  expiresAt: string;
  activeWaitUntil: string | null;
  docType?: DocType;
  citationStyle?: CitationStyle;
  fontChoice?: FontChoice;
  lineSpacing?: LineSpacing;
  formattingNotes?: string;
  rating?: number | null;
  feedbackComment?: string;
  ratedAt?: string | null;
  revisionCount?: number;
  revisionNote?: string;
  revisionRequestedAt?: string | null;
  files: FileDTO[];
  additions: AdditionDTO[];
  deliverables: FileDTO[];
}

export interface AccountMeResponse {
  profile: AccountProfileDTO;
  requests: AccountRequestDTO[];
  unreadSupportCount: number;
}

export interface SupportMessageDTO {
  id: string;
  senderRole: 'student' | 'admin';
  body: string;
  readByStudent: boolean;
  readByAdmin: boolean;
  createdAt: string;
}

export interface AdminAdditionDTO extends AdditionDTO {
  expiresAt: string;
  notificationState: string;
  notificationError: string | null;
}

export interface AdminRequestDTO {
  id: string;
  code: string;
  service: ServiceType;
  status: RequestStatus;
  text: string;
  deliveryNote: string;
  deliveredAt: string | null;
  createdAt: string;
  expiresAt: string;
  isExpired: boolean;
  notificationState: string;
  notificationError: string | null;
  notificationAttempts: number;
  clientLanguage: Language;
  docType?: DocType;
  citationStyle?: CitationStyle;
  fontChoice?: FontChoice;
  lineSpacing?: LineSpacing;
  formattingNotes?: string;
  rating?: number | null;
  feedbackComment?: string;
  ratedAt?: string | null;
  revisionCount?: number;
  revisionNote?: string;
  revisionRequestedAt?: string | null;
  files: FileDTO[];
  additions: AdminAdditionDTO[];
  deliverables: FileDTO[];
}

export interface ThesisInquiryDTO {
  id: string;
  studentId: string | null;
  code: string;
  firstName: string;
  lastName: string;
  name: string;
  whatsapp: string;
  degree: ThesisDegree;
  topic: string;
  notes: string;
  status: ThesisStatus;
  clientLanguage: Language;
  createdAt: string;
  updatedAt: string;
}

export interface AdminStudentDTO {
  id: string;
  userId: string | null;
  hasAccount: boolean;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  termsAccepted: boolean;
  createdAt: string;
  expiresAt: string;
  unreadSupport: number;
  supportCount: number;
  lastMessageAt: string | null;
  requests: AdminRequestDTO[];
}

export interface AdminStatsDTO {
  students: number;
  requests: number;
  files: number;
  additions: number;
  unreadSupport: number;
  overdueExpired: number;
  thesisNew?: number;
}

export interface AdminNotificationDTO {
  id: string;
  kind: 'new_request' | 'new_addition' | 'support_message' | 'revision_requested' | 'thesis_inquiry';
  studentId: string;
  studentName: string;
  requestId: string | null;
  trackingCode: string | null;
  filesCount: number;
  createdAt: string;
}

export interface AdminListResponse {
  students: AdminStudentDTO[];
  thesisInquiries?: ThesisInquiryDTO[];
  notifications?: AdminNotificationDTO[];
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

export function formatDateTimeLatn(iso: string, lang: Language): string {
  try {
    return new Date(iso).toLocaleString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  } catch {
    return iso;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('read_failed'));
    reader.readAsDataURL(file);
  });
}

export function validateAvatarFile(file: File, lang: Language): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!ALLOWED_IMAGE_EXTENSIONS.includes(ext as (typeof ALLOWED_IMAGE_EXTENSIONS)[number])) {
    return getApiErrorMessage('unsupported_avatar_type', lang);
  }
  if (file.size <= 0) return getApiErrorMessage('invalid_avatar', lang);
  if (file.size > MAX_AVATAR_BYTES) return getApiErrorMessage('avatar_too_large', lang);
  return null;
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
    service_coming_soon: [
      'الخدمات المتقدمة المدفوعة ستتوفر قريباً. المتاح حالياً هو التنسيق المجاني للطلبة فقط.',
      'Paid advanced services are coming soon. Only free student formatting is available right now.'
    ],
    rate_limited: [
      'تم تجاوز الحد المسموح من المحاولات حالياً. يرجى الانتظار قليلاً ثم إعادة المحاولة.',
      'Too many attempts right now. Please wait a moment and try again.'
    ],
    unsupported_file_type: [
      `نوع الملف غير مدعوم${suffix}. الصيغ المقبولة فقط: PDF وDOC وDOCX وصور PNG وJPG وWebP.`,
      `Unsupported file format${suffix}. Only PDF, DOC, DOCX, PNG, JPG, and WebP files are accepted.`
    ],
    avatar_required: [
      'يرجى رفع صورة شخصية يظهر فيها وجهك بوضوح قبل إنشاء الحساب.',
      'Please upload a profile photo showing your face clearly before creating your account.'
    ],
    unsupported_avatar_type: [
      'صيغة الصورة غير مدعومة. استخدم PNG أو JPG أو WebP.',
      'Unsupported image format. Please use PNG, JPG, or WebP.'
    ],
    invalid_avatar: [
      'الصورة المختارة غير صالحة أو تالفة.',
      'The selected image is invalid or corrupted.'
    ],
    avatar_too_large: [
      'حجم الصورة يتجاوز الحد الأقصى (2 ميجابايت).',
      'Image size exceeds the 2 MB limit.'
    ],
    avatar_upload_failed: [
      'تعذر رفع الصورة الشخصية. حاول مجدداً.',
      'Could not upload profile picture. Please try again.'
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
    email_exists: [
      'هذا البريد مسجّل بالفعل. يمكنك تسجيل الدخول مباشرة.',
      'This email is already registered. Please sign in.'
    ],
    weak_password: [
      'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.',
      'Password must be at least 8 characters long.'
    ],
    terms_required: [
      'يجب الموافقة على الشروط وسياسة حفظ الملفات لمدة سنة كاملة.',
      'You must agree to the terms and 1-year file storage policy.'
    ],
    signup_failed: [
      'تعذر إنشاء الحساب حالياً. حاول مجدداً.',
      'Could not create the account right now. Please try again.'
    ],
    message_required: ['يرجى كتابة نص الرسالة.', 'Please enter a message.'],
    message_too_long: ['الرسالة أطول من الحد المسموح (5,000 حرف).', 'Message exceeds the 5,000-character limit.'],
    content_required: ['يرجى إرفاق ملف أو لصق نص للمتابعة.', 'Please attach a file or paste text to continue.'],
    consent_required: ['يجب الموافقة على شروط وسياسة التخزين لمدة سنة.', 'You must accept the terms and 1-year storage policy.'],
    text_too_long: ['النص الملصق يتجاوز الحد المسموح به (50,000 حرف).', 'Pasted text exceeds the 50,000-character limit.'],
    invalid_tracking_code: ['صيغة رقم المتابعة غير صحيحة (مثال: WIQ-AB23CD).', 'Invalid tracking code format (e.g. WIQ-AB23CD).'],
    not_found: [
      'لم نعثر على طلب نشط بهذا الرقم. تأكد من الرقم أو أن مدة الحفظ (سنة كاملة) لم تنتهِ.',
      'No active request was found with that number. Verify the code or note that 1-year storage may have ended.'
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
      'يجب تسجيل الدخول أولاً أو أن الجلسة انتهت.',
      'Please sign in first or your session has expired.'
    ],
    forbidden: [
      'هذا الحساب غير مخوّل لتنفيذ هذا الإجراء.',
      'This account is not authorized for this action.'
    ],
    mail_not_configured: [
      'خدمة إرسال البريد غير مهيأة بعد على الخادم.',
      'Email delivery service is not configured on the server yet.'
    ],
    save_failed: [
      'تعذر حفظ البيانات حالياً. يرجى المحاولة مرة أخرى.',
      'Could not save data right now. Please try again.'
    ],
    invalid_whatsapp: [
      'يرجى إدخال رقم واتساب صحيح (مثال: 201001234567+).',
      'Please enter a valid WhatsApp number (e.g. +201001234567).'
    ],
    invalid_degree: [
      'يرجى اختيار الدرجة العلمية (ليسانس، ماستر، أو دكتوراه).',
      'Please choose your degree level (Bachelor, Master, or PhD).'
    ],
    invalid_topic: [
      'يرجى كتابة موضوع المذكرة (3 أحرف على الأقل).',
      'Please enter your thesis topic (at least 3 characters).'
    ],
    invalid_rating: [
      'يرجى اختيار تقييم من 1 إلى 5 نجوم.',
      'Please choose a rating between 1 and 5 stars.'
    ],
    revision_note_required: [
      'يرجى كتابة وصف مختصر للتعديل المطلوب.',
      'Please write a short description of the requested minor edit.'
    ],
    revision_limit_reached: [
      'تم استخدام طلب التعديل البسيط المسموح لهذا الطلب مسبقاً.',
      'The single minor revision allowed for this request has already been used.'
    ],
    not_delivered: [
      'يتاح التقييم وطلب التعديل بعد تسليم العمل المنجز فقط.',
      'Rating and minor revision are only available after the request is delivered.'
    ]
  };

  const entry = messages[code];
  if (entry) return ar ? entry[0] : entry[1];
  return ar
    ? 'حدث خطأ أثناء العملية. يرجى المحاولة مجدداً أو التواصل عبر support@wi9ayah.pro.'
    : 'An error occurred. Please try again or contact support@wi9ayah.pro.';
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

async function authFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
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

// --- Student Account API ---
export async function signupAccount(payload: {
  first: string;
  last: string;
  email: string;
  password: string;
  terms: boolean;
  avatarFile?: File | null;
}) {
  const avatar = payload.avatarFile
    ? { name: payload.avatarFile.name, content: await fileToBase64(payload.avatarFile) }
    : null;

  return postJson<{ ok: boolean; email: string }>('/api/account', {
    action: 'signup',
    first: payload.first,
    last: payload.last,
    email: payload.email,
    password: payload.password,
    terms: payload.terms,
    avatar
  });
}

export function fetchAccountMe(token: string) {
  return authFetch<AccountMeResponse>('/api/account?action=me', token);
}

export async function updateAccountProfile(
  token: string,
  payload: { first: string; last: string; avatarFile?: File | null; removeAvatar?: boolean }
) {
  const avatar = payload.avatarFile
    ? { name: payload.avatarFile.name, content: await fileToBase64(payload.avatarFile) }
    : null;
  return authFetch<{ profile: AccountProfileDTO }>('/api/account', token, {
    method: 'POST',
    body: JSON.stringify({
      action: 'update_profile',
      first: payload.first,
      last: payload.last,
      avatar,
      removeAvatar: payload.removeAvatar === true
    })
  });
}

export function fetchAccountMessages(token: string) {
  return authFetch<{ messages: SupportMessageDTO[] }>('/api/account?action=messages', token);
}

export function sendAccountMessage(token: string, body: string) {
  return authFetch<{ message: SupportMessageDTO }>('/api/account', token, {
    method: 'POST',
    body: JSON.stringify({ action: 'send_message', body })
  });
}

export function fetchAccountFileUrl(token: string, fileId: string, mode: 'download' | 'view' = 'download') {
  const qs = mode === 'view' ? '&mode=view' : '';
  return authFetch<{ url: string; name: string; contentType: string; size: number; expiresIn: number }>(
    `/api/account?action=file&id=${encodeURIComponent(fileId)}${qs}`,
    token
  );
}

export function rateRequest(token: string, requestId: string, rating: number, comment: string) {
  return authFetch<{ ok: boolean; rating: number; feedbackComment: string; ratedAt: string }>('/api/account', token, {
    method: 'POST',
    body: JSON.stringify({ action: 'rate_request', requestId, rating, comment })
  });
}

export function requestRevision(token: string, requestId: string, note: string) {
  return authFetch<{ ok: boolean; revisionCount: number; revisionNote: string; revisionRequestedAt: string; status: RequestStatus }>(
    '/api/account',
    token,
    {
      method: 'POST',
      body: JSON.stringify({ action: 'request_revision', requestId, note })
    }
  );
}

export async function getPushPublicKey(): Promise<{ enabled: boolean; publicKey: string | null }> {
  try {
    const res = await fetch('/api/account?action=push_key');
    if (!res.ok) return { enabled: false, publicKey: null };
    return (await res.json()) as { enabled: boolean; publicKey: string | null };
  } catch {
    return { enabled: false, publicKey: null };
  }
}

export function savePushSubscription(token: string, subscription: PushSubscriptionJSON) {
  return authFetch<{ ok: boolean }>('/api/account', token, {
    method: 'POST',
    body: JSON.stringify({ action: 'save_push_subscription', subscription })
  });
}

export function removePushSubscription(token: string, endpoint: string) {
  return authFetch<{ ok: boolean }>('/api/account', token, {
    method: 'POST',
    body: JSON.stringify({ action: 'remove_push_subscription', endpoint })
  });
}

export function submitThesisInquiry(
  payload: {
    first: string;
    last: string;
    whatsapp: string;
    degree: ThesisDegree;
    topic: string;
    notes: string;
    lang: Language;
    website: string;
  },
  accessToken?: string | null
) {
  const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;
  return postJson<{ ok: boolean; code: string; degree: ThesisDegree; createdAt: string }>(
    '/api/thesis',
    payload,
    headers
  );
}

// --- Request Submission & Additions (Auth required) ---
export async function submitRequestFlow(
  accessToken: string,
  payload: {
    text: string;
    consent: boolean;
    lang: Language;
    website: string;
    files: File[];
    prefs?: Partial<FormattingPrefs>;
  },
  onPhase?: (phaseIndex: 0 | 1 | 2) => void
): Promise<SubmitResult> {
  onPhase?.(0);
  const headers = { Authorization: `Bearer ${accessToken}` };

  const prep = await postJson<{
    requestId?: string;
    code: string;
    expiresAt: string;
    uploadToken?: string;
    uploadRequired: boolean;
    notification?: SubmitResult['notification'];
    uploads?: SignedUploadItem[];
    filesCount?: number;
  }>(
    '/api/requests',
    {
      action: 'prepare',
      text: payload.text,
      service: 'free',
      consent: payload.consent,
      lang: payload.lang,
      website: payload.website,
      docType: payload.prefs?.docType || 'other',
      citationStyle: payload.prefs?.citationStyle || 'none',
      fontChoice: payload.prefs?.fontChoice || 'default',
      lineSpacing: payload.prefs?.lineSpacing || 'default',
      formattingNotes: payload.prefs?.formattingNotes || '',
      files: payload.files.map(f => ({
        name: f.name,
        size: f.size,
        type: f.type
      }))
    },
    headers
  );

  if (!prep.uploadRequired || !prep.uploads?.length || !prep.requestId || !prep.uploadToken) {
    onPhase?.(2);
    return {
      code: prep.code,
      expiresAt: prep.expiresAt,
      notification: prep.notification || 'skipped',
      filesCount: prep.filesCount || 0
    };
  }

  onPhase?.(1);
  await uploadSignedFiles(prep.uploads, payload.files);

  onPhase?.(2);
  return postJson<SubmitResult>(
    '/api/requests',
    {
      action: 'complete',
      requestId: prep.requestId,
      uploadToken: prep.uploadToken
    },
    headers
  );
}

export function lookupRequest(code: string) {
  return postJson<TrackLookupResult>('/api/track', {
    action: 'lookup',
    code
  });
}

export async function submitAdditionFlow(
  accessToken: string,
  payload: {
    code: string;
    text: string;
    website: string;
    files: File[];
  },
  onPhase?: (phaseIndex: 0 | 1 | 2) => void
): Promise<SubmitResult> {
  onPhase?.(0);
  const headers = { Authorization: `Bearer ${accessToken}` };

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
  }>(
    '/api/track',
    {
      action: 'prepare_addition',
      code: payload.code,
      text: payload.text,
      website: payload.website,
      files: payload.files.map(f => ({
        name: f.name,
        size: f.size,
        type: f.type
      }))
    },
    headers
  );

  if (!prep.uploadRequired || !prep.uploads?.length || !prep.uploadToken) {
    onPhase?.(2);
    return {
      code: prep.code,
      expiresAt: prep.expiresAt,
      waitUntil: prep.waitUntil,
      notification: prep.notification || 'skipped',
      filesCount: prep.filesCount || 0
    };
  }

  onPhase?.(1);
  await uploadSignedFiles(prep.uploads, payload.files);

  onPhase?.(2);
  return postJson<SubmitResult>(
    '/api/track',
    {
      action: 'complete_addition',
      additionId: prep.additionId,
      uploadToken: prep.uploadToken
    },
    headers
  );
}

// --- Admin API ---
export function getAdminSession(token: string) {
  return authFetch<{ authorized: boolean; email: string; role: string; mailConfigured?: boolean }>(
    '/api/admin?action=session',
    token
  );
}

export function fetchAdminStudents(token: string, query = '', status = 'all') {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (status && status !== 'all') params.set('status', status);
  const qs = params.toString();
  return authFetch<AdminListResponse>(`/api/admin${qs ? `?${qs}` : ''}`, token);
}

export function fetchSignedFileUrl(token: string, fileId: string, mode: 'download' | 'view' = 'download') {
  const qs = mode === 'view' ? '&mode=view' : '';
  return authFetch<{ url: string; name: string; contentType: string; size: number; expiresIn: number }>(
    `/api/admin?action=file&id=${encodeURIComponent(fileId)}${qs}`,
    token
  );
}

export function fetchAdminSupportMessages(token: string, studentId: string) {
  return authFetch<{ messages: SupportMessageDTO[] }>(
    `/api/admin?action=messages&studentId=${encodeURIComponent(studentId)}`,
    token
  );
}

export function replyAdminSupport(token: string, studentId: string, body: string) {
  return authFetch<{ message: SupportMessageDTO }>('/api/admin', token, {
    method: 'POST',
    body: JSON.stringify({ action: 'reply_support', studentId, body })
  });
}

export async function uploadDeliverableFlow(
  token: string,
  requestId: string,
  deliveryNote: string,
  files: File[]
) {
  const prep = await authFetch<{
    ok: boolean;
    uploadRequired: boolean;
    requestId?: string;
    uploadToken?: string;
    uploads?: SignedUploadItem[];
    expiresAt: string;
  }>('/api/admin', token, {
    method: 'POST',
    body: JSON.stringify({
      action: 'prepare_deliverable',
      requestId,
      deliveryNote,
      files: files.map(f => ({ name: f.name, size: f.size, type: f.type }))
    })
  });

  if (!prep.uploadRequired || !prep.uploads?.length || !prep.uploadToken) {
    return prep;
  }

  await uploadSignedFiles(prep.uploads, files);

  return authFetch<{ ok: boolean; filesCount: number; expiresAt: string; deliveredAt: string }>('/api/admin', token, {
    method: 'POST',
    body: JSON.stringify({
      action: 'complete_deliverable',
      requestId,
      uploadToken: prep.uploadToken,
      deliveryNote
    })
  });
}

export function updateRequestStatus(token: string, requestId: string, status: RequestStatus) {
  return authFetch<{ id: string; status: RequestStatus }>('/api/admin', token, {
    method: 'PATCH',
    body: JSON.stringify({ requestId, status })
  });
}

export function retryNotification(token: string, kind: 'request' | 'addition', id: string) {
  return authFetch<{ ok: boolean; notificationState: string; error: string | null }>('/api/admin', token, {
    method: 'PATCH',
    body: JSON.stringify({ action: 'retry_notification', kind, id })
  });
}

export function deleteRequestRecord(token: string, requestId: string) {
  return authFetch<{ ok: boolean; deletedStorageObjects: number; deletedRequests: number }>(
    `/api/admin?requestId=${encodeURIComponent(requestId)}`,
    token,
    { method: 'DELETE' }
  );
}

export function updateThesisStatus(token: string, thesisId: string, status: ThesisStatus) {
  return authFetch<{ ok: boolean; id: string; status: ThesisStatus; updatedAt: string }>('/api/admin', token, {
    method: 'POST',
    body: JSON.stringify({ action: 'update_thesis_status', thesisId, status })
  });
}

export function deleteThesisInquiry(token: string, thesisId: string) {
  return authFetch<{ ok: boolean; id: string }>('/api/admin', token, {
    method: 'POST',
    body: JSON.stringify({ action: 'delete_thesis', thesisId })
  });
}

export function runAdminCleanup(token: string, dryRun = false) {
  return authFetch<CleanupSummary>('/api/admin', token, {
    method: 'POST',
    body: JSON.stringify({ action: 'run_cleanup', dryRun })
  });
}
