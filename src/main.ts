import './style.css';
import { clearAccountPolling, renderAccount } from './account';
import { clearAdminPolling, renderAdmin } from './admin';
import { mountBottomNav, unmountBottomNav } from './nav';
import { renderStaticPage, type StaticPageId } from './pages';
import { renderToolsPage } from './tools';
import {
  ALLOWED_FILE_ACCEPT,
  ApiError,
  formatBytes,
  getApiErrorMessage,
  isImageFile,
  lookupRequest,
  submitAdditionFlow,
  submitRequestFlow,
  submitThesisInquiry,
  validateSelectedFiles,
  type CitationStyle,
  type DocType,
  type FontChoice,
  type FormattingPrefs,
  type Language,
  type LineSpacing,
  type SubmitResult,
  type ThesisDegree
} from './api';
import { supabase } from './supabase';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const INSTALL_DISMISSED_KEY = 'wi9ayah_pwa_banner_dismissed';

let language: Language = 'ar';
let step = 0;
let mode: 'request' | 'addition' = 'request';
let activeTrackingCode = '';
let draft = {
  text: '',
  website: '',
  files: [] as File[],
  prefs: {
    docType: 'university_research' as DocType,
    citationStyle: 'none' as CitationStyle,
    fontChoice: 'default' as FontChoice,
    lineSpacing: 'default' as LineSpacing,
    formattingNotes: ''
  }
};
let submitting = false;
let currentAccessToken = '';
let pendingAuthNotice = '';
let pendingAccountTab: 'requests' | 'support' | 'profile' = 'requests';
let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let installBannerDismissed = false;

try {
  installBannerDismissed = localStorage.getItem(INSTALL_DISMISSED_KEY) === '1';
} catch { /* ignore */ }

const copy = {
  ar: {
    brand: 'وقاية لتنسيق الأبحاث وتجهيز المذكرات',
    home: 'الرئيسية',
    services: 'الخدمات',
    tools: 'الأدوات',
    process: 'كيف نعمل',
    track: 'تتبع ملفاتي',
    signIn: 'تسجيل الدخول',
    myAccount: 'حسابي',
    start: 'ابدأ طلبك مجاناً',
    startShort: 'ابدأ الآن',
    eyebrow: 'متاح الآن · تنسيق مجاني + تجهيز المذكرات',
    title1: 'عملك الأكاديمي،',
    title2: 'بصورة أكثر احترافية.',
    intro: 'نساعد الطلبة والباحثين في تنسيق الأبحاث والمستندات مجاناً خلال 24 ساعة مع خط زمني وتتبع مباشر، كما نقدم خدمة تجهيز مذكرات الليسانس والماستر والدكتوراه عبر فريق أكاديمي متخصص.',
    heroThesisBtn: 'تجهيز مذكرة (مدفوع)',
    trust1: 'تنسيق مجاني للطلبة',
    trust2: 'دعم الصور المرجعية PNG/JPG',
    trust3: 'حذف تلقائي للملفات بعد 48 ساعة',
    chip1Title: 'صيغ مدعومة',
    chip1Sub: 'PDF · DOC · DOCX · IMG',
    chip2Title: 'تسليم سريع',
    chip2Sub: 'حتى 24 ساعة',
    qaNew: 'تنسيق مجاني',
    qaThesis: 'تجهيز مذكرة',
    qaTools: 'أدوات مجانية',
    qaTrack: 'تتبع طلب',
    qaSupport: 'الدعم',
    free: 'التنسيق المجاني للطلبة',
    freeDesc: 'أرسل ملفاتك أو نصك واختر تفضيلات التنسيق والتوثيق لتستلم العمل المنجز داخل حسابك مع إمكانية التقييم وطلب تعديل بسيط.',
    freePoints: [
      'دعم PDF وDOC وDOCX وصور مرجعية PNG وJPG وWebP',
      'اختيار نوع المستند ونظام التوثيق والخط والتباعد',
      'خط زمني مرئي وعدّاد تنازلي للحذف (48 ساعة)',
      'تقييم بعد التسليم وإمكانية طلب تعديل بسيط واحد'
    ],
    paid: 'تجهيز المذكرات والرسائل',
    paidDesc: 'خدمة متقدمة مدفوعة لطلبة الليسانس والماستر والدكتوراه — أرسل موضوعك ورقم واتساب وسيتواصل معك فريقنا قريباً بالخطة والموعد.',
    paidPoints: [
      'ليسانس / بكالوريوس، ماستر / ماجستير، ودكتوراه',
      'مرافقة منهجية وفنية وإعداد خطة وفصول البحث',
      'تواصل سريع ومباشر عبر واتساب لتأكيد التفاصيل'
    ],
    paidCta: 'اطلب تجهيز مذكرتك الآن',
    paidTag: 'متاح للطلب',
    freeTag: 'مجاني بالكامل',
    time: 'خلال 24 ساعة',
    timeDesc: 'المدة المستهدفة للتسليم المجاني',
    privacyFact: 'حذف تلقائي 48 ساعة',
    privacyFactDesc: 'تخزين خاص مشفّر بعدّاد تنازلي مباشر',
    supportFact: 'دعم وإشعارات فورية',
    supportFactDesc: 'محادثة داخل حسابك + إشعارات التطبيق',
    toolsFact: 'أدوات أكاديمية مجانية',
    toolsFactDesc: 'حاسبة كلمات ومولّد مراجع APA/MLA/Chicago',
    servicesTitle: 'خدمات تناسب مرحلتك الدراسية',
    servicesIntro: 'ابدأ بالتنسيق المجاني فوراً، أو احجز استشارة تجهيز مذكرتك الجامعية مع فريقنا المتخصص.',
    requestFree: 'اطلب التنسيق المجاني الآن',
    baKicker: 'معاينة الفرق / BEFORE & AFTER',
    baTitle: 'كيف نحول مسودتك إلى مستند جامعي منسّق؟',
    baIntro: 'توحيد الخطوط والهوامش والعناوين والتوثيق العلمي يرفع وضوح بحثك ويترك انطباعاً أكاديمياً ممتازاً.',
    baBeforeLabel: 'قبل التنسيق',
    baAfterLabel: 'بعد تنسيق وقاية برو',
    baBeforeLines: [
      'عنوان البحث بخط غير موحد...',
      'فقرة متداخلة دون تباعد أسطر واضح أو هوامش منتظمة، ومصادر غير مرتبة في نهاية الصفحة.',
      'صورة تعليمات الأستاذ مرفقة يدوياً'
    ],
    baAfterTitle: 'الفصل الأول: الإطار المنهجي للدراسة',
    baAfterBody: 'فقرات متزنة بخط أكاديمي موحد وتباعد 1.5، مع ترقيم واضح للعناوين وتوثيق منظم للمراجع.',
    baAfterRef: '(الخطيب، 2025، ص. 14)',
    baAfterFooter: 'صفحة 1 · APA 7',
    processTitle: 'كيف نعمل في 3 خطوات',
    processIntro: 'من رفع ملفاتك وصور التعليمات حتى استلام المستند المنجز وتقييمه.',
    p1: 'أنشئ حسابك فوراً',
    p1d: 'ارفع صورة شخصية يظهر فيها الوجه ثم أدخل بياناتك للدخول الفوري بلا تفعيل بريد.',
    p2: 'ارفع الملفات وحدد التفضيلات',
    p2d: 'أرفق مستنداتك وصورك المرجعية واختر نوع المستند والتوثيق والخط والتباعد.',
    p3: 'تابع واستلم وقيّم',
    p3d: 'راقب الخط الزمني وعدّاد 48 ساعة، استلم ملفك، وقيّم الخدمة أو اطلب تعديلاً بسيطاً.',
    trackTitle: 'تتبع ملفاتي',
    trackDesc: 'أدخل رقم التتبع لعرض الحالة السريعة فوراً، أو افتح حسابك لإضافة ملفات واستلام العمل.',
    trackPlaceholder: 'WIQ-XXXXXX',
    lookup: 'عرض الحالة',
    lookingUp: 'جارٍ البحث...',
    openAccount: 'فتح حسابي لإدارة الطلب',
    toolsBandKicker: 'أدوات مجانية للطلبة / FREE TOOLS',
    toolsBandTitle: 'احسب صفحات بحثك وأنشئ مراجعك في ثوانٍ',
    toolsBandDesc: 'استخدم حاسبة الكلمات والصفحات ومولّد المراجع العلمية (APA 7 · MLA 9 · Chicago) مجاناً بدون تسجيل.',
    toolsBandBtn: 'افتح الأدوات المجانية',
    faqTitle: 'أسئلة شائعة سريعة',
    faqMore: 'عرض كل الأسئلة الشائعة',
    miniFaq: [
      {
        q: 'هل التنسيق المجاني يشمل الصور المرجعية؟',
        a: 'نعم، يمكنك إرفاق صور تعليمات الأستاذ أو الصفحات المرجعية بصيغ PNG وJPG وWebP بجانب PDF وDOC وDOCX.'
      },
      {
        q: 'كيف أطلب خدمة تجهيز المذكرات المدفوعة؟',
        a: 'اضغط «تجهيز مذكرة (مدفوع)»، أدخل الاسم واللقب ورقم واتساب والدرجة العلمية (ليسانس/ماستر/دكتوراه) وموضوع البحث، وسيتواصل معك فريقنا قريباً.'
      },
      {
        q: 'هل يمكنني طلب تعديل بعد استلام الملف؟',
        a: 'نعم، بعد التسليم يظهر لك خيار التقييم بالنجوم وطلب تعديل بسيط واحد مرتبط بنفس الطلب مباشرة داخل حسابك.'
      }
    ],
    pwaBannerTitle: 'ثبّت تطبيق وقاية برو على جهازك',
    pwaBannerDesc: 'وصول أسرع كالتطبيق مع إشعارات فورية عند تسليم ملفك أو رد الدعم.',
    pwaInstallBtn: 'تثبيت التطبيق',
    pwaDismissBtn: 'لاحقاً',
    pwaIosHint: 'على iPhone/Safari: اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».',
    ctaBandKicker: 'ابدأ في أقل من دقيقة',
    ctaBandTitle: 'كل طلباتك وملفاتك وأدواتك الأكاديمية في منصة واحدة',
    ctaBandDesc: 'تنسيق مجاني منظم، تجهيز مذكرات باحتراف، ودعم مباشر من الهاتف أو الحاسوب.',
    ctaBandBtn: 'أنشئ حسابك المجاني',
    ctaBandBtnLogged: 'افتح حسابي',
    footerTagline: 'منصة وقاية برو للخدمات الأكاديمية وتنسيق الأبحاث وتجهيز المذكرات للطلبة والباحثين.',
    footerServicesTitle: 'خدماتنا',
    footerLinksTitle: 'روابط مهمة',
    footerContactTitle: 'التواصل الرسمي',
    footerCopyEmail: 'نسخ البريد',
    footerEmailCopied: 'تم نسخ البريد!',
    footerTrust1: 'حذف تلقائي بعد 48 ساعة',
    footerTrust2: 'تخزين خاص مشفّر',
    footerTrust3: 'دعم مباشر داخل الحساب',
    footerInstall: 'تثبيت كتطبيق (PWA)',
    footerCredit: 'من تطوير وقاية | Developed by WI9AYAH',
    footerCopyright: '© 2026 WI9AYAH PRO · جميع الحقوق محفوظة',
    location: 'مصر · فريق أكاديمي',
    retentionNote: 'تُحذف ملفات الطلبات والملفات المسلّمة تلقائياً بعد 48 ساعة. حسابك يبقى محفوظاً.',
    step: 'الخطوة',
    of: 'من',
    upload: 'اختر ملفات أو صوراً مرجعية',
    formats: 'PDF · DOC · DOCX · PNG · JPG · WebP (حتى 10 ميجابايت للملف · 18 ميجابايت إجمالي)',
    paste: 'أو الصق النص هنا',
    prefsTitle: 'تفضيلات التنسيق (اختيارية)',
    prefsSub: 'اختيار تفضيلاتك يقلل الاستفسارات ويسرّع إنجاز ملفك بالصورة التي يطلبها أستاذك.',
    docTypeLabel: 'نوع المستند',
    citationLabel: 'نظام التوثيق',
    fontLabel: 'نوع الخط المفضل',
    spacingLabel: 'تباعد الأسطر',
    notesLabel: 'ملاحظات أو تعليمات إضافية للفريق',
    notesPlaceholder: 'مثال: حجم العناوين، إضافة غلاف جامعي، هوامش معينة...',
    docTypes: {
      university_research: 'بحث جامعي',
      report: 'تقرير أكاديمي',
      thesis_plan: 'خطة رسالة',
      graduation_thesis: 'مذكرة تخرج',
      other: 'مستند آخر'
    },
    citations: {
      none: 'بدون توثيق محدد',
      apa: 'APA 7',
      mla: 'MLA 9',
      chicago: 'Chicago',
      harvard: 'Harvard'
    },
    fonts: {
      default: 'خط قياسي مناسب',
      traditional_arabic: 'Traditional Arabic',
      amiri: 'Amiri (أميري)',
      cairo: 'Cairo (كايرو)',
      times_new_roman: 'Times New Roman',
      arial: 'Arial'
    },
    spacings: {
      default: 'قياسي',
      '1.0': 'مفرد (1.0)',
      '1.15': '1.15',
      '1.5': '1.5 (موصى به)',
      '2.0': 'مزدوج (2.0)'
    },
    service: 'الخدمة المختارة',
    freeOption: 'تنسيق مجاني للطلبة (مجاني 100%)',
    freeSummaryHint: 'سيُحفظ طلبك وتفضيلاتك داخل حسابك مع خط زمني وعدّاد حذف 48 ساعة.',
    consent: 'أفهم وأوافق على أن ملفات الطلبات والملفات المسلّمة تُحذف خلال 48 ساعة.',
    next: 'التالي',
    back: 'السابق',
    send: 'تأكيد وإرسال الطلب',
    close: 'إغلاق',
    success: 'تم استلام طلبك بنجاح',
    code: 'رقم التتبع',
    copy: 'نسخ الرقم',
    copied: 'تم النسخ',
    deliveryFree: 'يمكنك متابعة الخط الزمني واستلام الملف المنجز والتقييم أو طلب تعديل بسيط من داخل حسابك.',
    goToAccount: 'الانتقال إلى طلباتي',
    done: 'تم',
    needContent: 'أرفق ملفاً أو صورة أو ألصق نصاً للمتابعة.',
    notFound: 'لم نعثر على طلب نشط بهذا الرقم. تأكد من الرقم أو أن مدة الاحتفاظ (48 ساعة) لم تنتهِ.',
    inProgress: 'قيد التنفيذ',
    waitingMerge: 'في انتظار الدمج (حتى 24 ساعة)',
    completed: 'جاهز للتسليم',
    cancelled: 'ملغى',
    addTitle: 'إضافة ملفات أو صور أو نص للدمج',
    addNotice: 'تدخل الإضافة الجديدة فترة انتظار دمج تصل إلى 24 ساعة.',
    addSend: 'إرسال الإضافة',
    added: 'تم إرسال الإضافة بنجاح',
    trackCode: 'رقم التتبع',
    artLabel: 'مساحة عمل وقاية برو',
    artCaption: 'تنسيق • تتبع • دعم مباشر',
    remove: 'إزالة',
    processing: 'جارٍ إرسال طلبك',
    phases: ['تجهيز الطلب', 'رفع المرفقات بأمان', 'تأكيد الاستلام'],
    copyFail: 'تعذر النسخ. يمكنك تحديد الرقم ونسخه يدوياً.',
    additionsCount: 'الإضافات',
    deliverablesCount: 'الملفات الجاهزة',
    waitUntilLabel: 'فترة انتظار الدمج حتى',
    expiresLabel: 'الحذف التلقائي في',
    filesCount: 'الملفات المرسلة',
    about: 'من نحن',
    faq: 'الأسئلة الشائعة',
    privacy: 'سياسة الخصوصية',
    terms: 'الشروط والأحكام',
    authGateNotice: 'لإرسال طلب تنسيق مجاني أو إضافة ملفات، يرجى تسجيل الدخول أو إنشاء حسابك فوراً (بدون تفعيل البريد).',
    // Thesis Modal Copy
    thesisKicker: 'خدمة متقدمة مدفوعة',
    thesisTitle: 'طلب تجهيز مذكرة أو رسالة',
    thesisSub: 'أدخل بياناتك وموضوعك وسيتواصل معك فريقنا عبر واتساب لمناقشة الخطة والمدة والسعر المناسب.',
    thesisFirst: 'الاسم',
    thesisLast: 'اللقب',
    thesisWhatsapp: 'رقم واتساب (مع رمز الدولة)',
    thesisDegree: 'الدرجة العلمية',
    degBachelor: 'ليسانس',
    degMaster: 'ماستر',
    degPhd: 'دكتوراه',
    thesisTopic: 'موضوع المذكرة أو عنوان البحث',
    thesisTopicPlaceholder: 'مثال: أثر التحول الرقمي على جودة الخدمات الجامعية...',
    thesisNotes: 'ملاحظات إضافية (اختياري)',
    thesisNotesPlaceholder: 'التخصص، الجامعة، الموعد المقترح...',
    thesisSend: 'إرسال الطلب',
    thesisSending: 'جارٍ إرسال طلبك...',
    thesisSuccessTitle: 'سيتم التواصل معك قريباً من قبل فريقنا',
    thesisSuccessDesc: 'تم استلام طلب تجهيز المذكرة بنجاح. سيتواصل معك فريقنا عبر واتساب خلال أقرب وقت.',
    thesisRefLabel: 'رقم مرجع الطلب'
  },
  en: {
    brand: 'Academic Formatting & Thesis Services',
    home: 'Home',
    services: 'Services',
    tools: 'Tools',
    process: 'How it works',
    track: 'Track my files',
    signIn: 'Sign in',
    myAccount: 'My account',
    start: 'Start free request',
    startShort: 'Start now',
    eyebrow: 'Live now · Free formatting + Thesis prep',
    title1: 'Your academic work,',
    title2: 'professionally presented.',
    intro: 'We format research papers and student documents for free within 24 hours with visual tracking, and offer dedicated thesis preparation for Bachelor, Master, and PhD students.',
    heroThesisBtn: 'Thesis prep (paid)',
    trust1: 'Free formatting for students',
    trust2: 'Reference images PNG/JPG',
    trust3: 'Auto-deleted after 48h',
    chip1Title: 'Formats',
    chip1Sub: 'PDF · DOC · DOCX · IMG',
    chip2Title: 'Turnaround',
    chip2Sub: 'Up to 24h',
    qaNew: 'Free format',
    qaThesis: 'Thesis prep',
    qaTools: 'Free tools',
    qaTrack: 'Track',
    qaSupport: 'Support',
    free: 'Free student formatting',
    freeDesc: 'Upload files or text, pick formatting and citation preferences, receive finished work in your account, and rate or request one minor revision.',
    freePoints: [
      'PDF, DOC, DOCX plus reference images (PNG, JPG, WebP)',
      'Choose document type, citation style, font & spacing',
      'Visual timeline & live 48-hour deletion countdown',
      'Post-delivery star rating & 1 minor revision request'
    ],
    paid: 'Thesis & dissertation prep',
    paidDesc: 'Paid advanced service for Bachelor, Master, and PhD students — share your topic and WhatsApp number and our team will contact you soon.',
    paidPoints: [
      'Bachelor, Master, and PhD research support',
      'Structured outline, formatting & academic guidance',
      'Fast WhatsApp coordination to confirm scope & schedule'
    ],
    paidCta: 'Request thesis preparation',
    paidTag: 'Open for inquiry',
    freeTag: '100% Free',
    time: 'Within 24 hours',
    timeDesc: 'Target turnaround for free requests',
    privacyFact: '48h auto-deletion',
    privacyFactDesc: 'Private storage with live countdown timer',
    supportFact: 'Live support & push',
    supportFactDesc: 'Direct chat + installable app alerts',
    toolsFact: 'Free research tools',
    toolsFactDesc: 'Word counter & APA/MLA/Chicago generator',
    servicesTitle: 'Services for every academic stage',
    servicesIntro: 'Start with free formatting today or submit a thesis preparation inquiry with our team.',
    requestFree: 'Request free formatting',
    baKicker: 'BEFORE & AFTER',
    baTitle: 'From rough draft to submission-ready document',
    baIntro: 'Unified typography, spacing, headings, and citations make your research effortless to read and evaluate.',
    baBeforeLabel: 'Before formatting',
    baAfterLabel: 'After WI9AYAH PRO',
    baBeforeLines: [
      'Inconsistent heading fonts...',
      'Crowded paragraph without clear line spacing, misaligned margins, and unformatted references at the bottom.',
      'Professor instructions photo attached manually'
    ],
    baAfterTitle: 'Chapter 1: Research Methodology',
    baAfterBody: 'Balanced paragraphs with unified academic font, 1.5 line spacing, crisp hierarchy, and properly styled citations.',
    baAfterRef: '(Al-Khatib, 2025, p. 14)',
    baAfterFooter: 'Page 1 · APA 7',
    processTitle: 'How it works in 3 steps',
    processIntro: 'From uploading drafts and instruction photos to downloading and rating your finished work.',
    p1: 'Create your account',
    p1d: 'Upload a face-visible photo and enter your details for instant signup without email confirmation.',
    p2: 'Upload files & preferences',
    p2d: 'Attach documents and reference images, then choose doc type, citation style, font, and spacing.',
    p3: 'Track, receive & rate',
    p3d: 'Follow the visual timeline & 48h countdown, download work, and rate or request one minor edit.',
    trackTitle: 'Track my files',
    trackDesc: 'Enter your tracking number for an instant status check, or open your account to manage files.',
    trackPlaceholder: 'WIQ-XXXXXX',
    lookup: 'Check status',
    lookingUp: 'Checking...',
    openAccount: 'Open my account',
    toolsBandKicker: 'FREE STUDENT TOOLS',
    toolsBandTitle: 'Count pages & generate citations in seconds',
    toolsBandDesc: 'Use our word/page counter and APA 7 / MLA 9 / Chicago citation generator for free — zero login needed.',
    toolsBandBtn: 'Open free tools',
    faqTitle: 'Quick answers',
    faqMore: 'View all FAQ',
    miniFaq: [
      {
        q: 'Can I attach reference photos?',
        a: 'Yes. Upload PNG, JPG, or WebP photos of professor guidelines alongside PDF, DOC, and DOCX files.'
      },
      {
        q: 'How do I request paid thesis preparation?',
        a: 'Click "Thesis prep (paid)", fill in your name, WhatsApp number, degree (Bachelor/Master/PhD), and topic — our team will contact you soon.'
      },
      {
        q: 'Can I request a minor edit after delivery?',
        a: 'Yes. Delivered requests include a star rating and one minor revision request directly inside your account.'
      }
    ],
    pwaBannerTitle: 'Install WI9AYAH PRO as an app',
    pwaBannerDesc: 'Faster access on your phone plus push alerts when files arrive or support replies.',
    pwaInstallBtn: 'Install app',
    pwaDismissBtn: 'Later',
    pwaIosHint: 'On iPhone/Safari: tap Share, then "Add to Home Screen".',
    ctaBandKicker: 'Ready in under a minute',
    ctaBandTitle: 'Requests, thesis inquiries, and free tools in one place',
    ctaBandDesc: 'Free organized formatting, paid thesis support, and direct communication on phone or desktop.',
    ctaBandBtn: 'Create free account',
    ctaBandBtnLogged: 'Open my account',
    footerTagline: 'Academic formatting, research tools, and thesis preparation services for students and researchers.',
    footerServicesTitle: 'Services',
    footerLinksTitle: 'Quick links',
    footerContactTitle: 'Official contact',
    footerCopyEmail: 'Copy email',
    footerEmailCopied: 'Email copied!',
    footerTrust1: '48h auto-deletion',
    footerTrust2: 'Private encrypted storage',
    footerTrust3: 'Direct account support',
    footerInstall: 'Install app (PWA)',
    footerCredit: 'من تطوير وقاية | Developed by WI9AYAH',
    footerCopyright: '© 2026 WI9AYAH PRO · All rights reserved',
    location: 'Egypt · Academic team',
    retentionNote: 'Request and delivered files are auto-deleted after 48 hours. Your account stays active.',
    step: 'Step',
    of: 'of',
    upload: 'Choose files or reference images',
    formats: 'PDF · DOC · DOCX · PNG · JPG · WebP (up to 10 MB/file · 18 MB total)',
    paste: 'Or paste your text here',
    prefsTitle: 'Formatting preferences (optional)',
    prefsSub: 'Sharing preferences reduces back-and-forth and helps us format accurately on the first try.',
    docTypeLabel: 'Document type',
    citationLabel: 'Citation style',
    fontLabel: 'Preferred font',
    spacingLabel: 'Line spacing',
    notesLabel: 'Extra notes or instructions',
    notesPlaceholder: 'e.g. Heading sizes, cover page, custom margins...',
    docTypes: {
      university_research: 'University research',
      report: 'Academic report',
      thesis_plan: 'Thesis proposal',
      graduation_thesis: 'Graduation thesis',
      other: 'Other document'
    },
    citations: {
      none: 'No specific style',
      apa: 'APA 7',
      mla: 'MLA 9',
      chicago: 'Chicago',
      harvard: 'Harvard'
    },
    fonts: {
      default: 'Standard default',
      traditional_arabic: 'Traditional Arabic',
      amiri: 'Amiri',
      cairo: 'Cairo',
      times_new_roman: 'Times New Roman',
      arial: 'Arial'
    },
    spacings: {
      default: 'Default',
      '1.0': 'Single (1.0)',
      '1.15': '1.15',
      '1.5': '1.5 (Recommended)',
      '2.0': 'Double (2.0)'
    },
    service: 'Selected service',
    freeOption: 'Free student formatting (100% Free)',
    freeSummaryHint: 'Track progress with a live timeline and 48-hour deletion countdown inside your account.',
    consent: 'I understand and agree that request and delivered files are deleted within 48 hours.',
    next: 'Next',
    back: 'Previous',
    send: 'Confirm & submit',
    close: 'Close',
    success: 'Your request has been received',
    code: 'Tracking number',
    copy: 'Copy number',
    copied: 'Copied',
    deliveryFree: 'Follow the timeline, download finished work, and rate or request one minor edit inside your account.',
    goToAccount: 'Go to my requests',
    done: 'Done',
    needContent: 'Attach a file, reference image, or paste text to continue.',
    notFound: 'No active request was found with that number. Check the code or note that 48-hour retention may have expired.',
    inProgress: 'In progress',
    waitingMerge: 'Waiting to merge (up to 24h)',
    completed: 'Ready / Delivered',
    cancelled: 'Cancelled',
    addTitle: 'Add files, images, or text to merge',
    addNotice: 'A new addition enters a merge waiting period of up to 24 hours.',
    addSend: 'Submit addition',
    added: 'Addition submitted successfully',
    trackCode: 'Tracking number',
    artLabel: 'WI9AYAH PRO Workspace',
    artCaption: 'Format · Track · Support',
    remove: 'Remove',
    processing: 'Submitting your request',
    phases: ['Preparing request', 'Uploading files securely', 'Confirming receipt'],
    copyFail: 'Copy unavailable. Select and copy the number manually.',
    additionsCount: 'Additions',
    deliverablesCount: 'Ready files',
    waitUntilLabel: 'Merge wait until',
    expiresLabel: 'Auto-deletion target',
    filesCount: 'Submitted files',
    about: 'About us',
    faq: 'FAQ',
    privacy: 'Privacy policy',
    terms: 'Terms',
    authGateNotice: 'Please sign in or create an account (no email confirmation needed) before submitting a request.',
    thesisKicker: 'Paid advanced service',
    thesisTitle: 'Thesis & dissertation inquiry',
    thesisSub: 'Share your topic and WhatsApp number — our team will contact you to confirm the plan, schedule, and quote.',
    thesisFirst: 'First name',
    thesisLast: 'Last name',
    thesisWhatsapp: 'WhatsApp number (with country code)',
    thesisDegree: 'Degree level',
    degBachelor: 'Bachelor',
    degMaster: 'Master',
    degPhd: 'PhD',
    thesisTopic: 'Thesis topic / working title',
    thesisTopicPlaceholder: 'e.g. Impact of digital transformation on higher education...',
    thesisNotes: 'Extra notes (optional)',
    thesisNotesPlaceholder: 'Field, university, preferred timeline...',
    thesisSend: 'Submit inquiry',
    thesisSending: 'Submitting inquiry...',
    thesisSuccessTitle: 'Our team will contact you soon',
    thesisSuccessDesc: 'We received your thesis preparation inquiry. Expect a WhatsApp message from our team shortly.',
    thesisRefLabel: 'Reference code'
  }
};

const iconPaths: Record<string, string> = {
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v6h5M9 13h7M9 17h7"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z"/><circle cx="12" cy="10" r="2"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  shield: '<path d="M12 3 4.5 6.5v5.3c0 5 3.2 8.7 7.5 10.2 4.3-1.5 7.5-5.2 7.5-10.2V6.5z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  chat: '<path d="M21 12a8 8 0 0 1-8 8H7l-4 3 1.2-5.1A8 8 0 1 1 21 12z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2 1-1.2 1.8"/><circle cx="12" cy="17" r=".6" fill="currentColor"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 5-6 8-6s6.5 2 8 6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18z"/>',
  cap: '<path d="m2 10 10-5 10 5-10 5z"/><path d="M6 12v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5"/>',
  tools: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-2-2z"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5"/><path d="M5 19h14"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  spark: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>'
};

function icon(name: string) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name]}</svg>`;
}

const logo = `<img class="logo-mark" src="${import.meta.env.BASE_URL}wi9ayah-mark.svg" alt="" width="44" height="44"/>`;

function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function buildFooterHtml(t: typeof copy.ar): string {
  const showInstall = !isStandalone();
  return `<footer class="site-footer-dark">
    <div class="wrap footer-dark-grid">
      <div class="footer-brand-col">
        <a class="brand footer-brand-link" href="/" data-nav="/">${logo}<span><strong class="brand-name">${language === 'ar' ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small class="brand-caption">WI9AYAH PRO</small></span></a>
        <p class="footer-tagline-dark">${t.footerTagline}</p>
        <div class="footer-badges-row">
          <span class="footer-pill">${icon('pin')} ${t.location}</span>
          ${showInstall ? `<button type="button" class="footer-install-btn" id="footer-install">${icon('download')} ${t.footerInstall}</button>` : ''}
        </div>
        <p class="footer-ios-note hidden" id="footer-ios-note">${t.pwaIosHint}</p>
      </div>

      <div class="footer-dark-col">
        <h3>${t.footerServicesTitle}</h3>
        <div class="footer-dark-links">
          <button type="button" class="footer-link-btn" data-footer-free>${t.free}</button>
          <button type="button" class="footer-link-btn" data-footer-thesis>${t.paid}</button>
          <a href="/tools" data-nav="/tools">${t.toolsBandBtn}</a>
          <a href="/account" data-nav="/account">${t.myAccount}</a>
        </div>
      </div>

      <div class="footer-dark-col">
        <h3>${t.footerLinksTitle}</h3>
        <div class="footer-dark-links">
          <a href="/about" data-nav="/about">${t.about}</a>
          <a href="/faq" data-nav="/faq">${t.faq}</a>
          <a href="/privacy" data-nav="/privacy">${t.privacy}</a>
          <a href="/terms" data-nav="/terms">${t.terms}</a>
        </div>
      </div>

      <div class="footer-dark-col">
        <h3>${t.footerContactTitle}</h3>
        <div class="footer-contact-box">
          <a class="footer-mail-dark" href="mailto:support@wi9ayah.pro" dir="ltr">support@wi9ayah.pro</a>
          <button type="button" class="footer-copy-mail" id="footer-copy-mail">${icon('copy')} <span>${t.footerCopyEmail}</span></button>
        </div>
        <ul class="footer-trust-list">
          <li>${icon('shield')} <span>${t.footerTrust1}</span></li>
          <li>${icon('check')} <span>${t.footerTrust2}</span></li>
          <li>${icon('chat')} <span>${t.footerTrust3}</span></li>
        </ul>
      </div>
    </div>
    <div class="footer-dark-bottom">
      <div class="wrap footer-bottom-inner">
        <span>${t.footerCopyright}</span>
        <span class="footer-credit-dark">${t.footerCredit}</span>
        <button type="button" class="footer-lang-pill" id="footer-lang">${icon('globe')} ${language === 'ar' ? 'English' : 'العربية'}</button>
      </div>
    </div>
  </footer>`;
}

function bindFooterEvents(scope: ParentNode) {
  const t = copy[language];
  scope.querySelectorAll<HTMLAnchorElement>('[data-nav]').forEach(a => {
    if ((a as HTMLElement).dataset.boundNav) return;
    (a as HTMLElement).dataset.boundNav = '1';
    a.addEventListener('click', e => {
      e.preventDefault();
      navigatePath(a.dataset.nav || '/');
    });
  });
  scope.querySelector('[data-footer-free]')?.addEventListener('click', () => void beginRequestFlow());
  scope.querySelector('[data-footer-thesis]')?.addEventListener('click', () => openThesisModal());
  scope.querySelector('#footer-lang')?.addEventListener('click', () => {
    language = language === 'ar' ? 'en' : 'ar';
    render();
  });
  const copyMailBtn = scope.querySelector<HTMLButtonElement>('#footer-copy-mail');
  copyMailBtn?.addEventListener('click', async () => {
    const labelSpan = copyMailBtn.querySelector('span');
    try {
      await navigator.clipboard.writeText('support@wi9ayah.pro');
      if (labelSpan) labelSpan.textContent = t.footerEmailCopied;
    } catch {
      if (labelSpan) labelSpan.textContent = 'support@wi9ayah.pro';
    }
    window.setTimeout(() => {
      if (labelSpan) labelSpan.textContent = t.footerCopyEmail;
    }, 2000);
  });
  const installBtn = scope.querySelector<HTMLButtonElement>('#footer-install');
  const iosNote = scope.querySelector<HTMLElement>('#footer-ios-note');
  installBtn?.addEventListener('click', async () => {
    if (deferredInstallPrompt) {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') deferredInstallPrompt = null;
      render();
    } else if (iosNote) {
      iosNote.classList.remove('hidden');
    }
  });
}

function renderHeroArt(t: typeof copy.ar) {
  return `<div class="hero-visual" aria-hidden="true">
    <div class="art">
      <div class="art-grid"></div>
      <div class="art-ring ring-one"></div>
      <div class="art-ring ring-two"></div>
      <svg class="paper-art" viewBox="0 0 420 330" fill="none">
        <g transform="rotate(-11 205 165)"><rect x="91" y="47" width="211" height="251" rx="16" fill="#6aa395" opacity="0.72"/><rect x="102" y="38" width="211" height="251" rx="16" fill="#b8d5c2"/></g>
        <g transform="rotate(6 215 160)"><path d="M128 32h133l42 42v201a14 14 0 0 1-14 14H128a14 14 0 0 1-14-14V46a14 14 0 0 1 14-14z" fill="#fffdf5"/>
        <path d="M261 32v30a12 12 0 0 0 12 12h30" fill="#d0e2ce"/>
        <rect x="139" y="66" width="76" height="9" rx="4.5" fill="#17665c"/>
        <rect x="139" y="92" width="110" height="5" rx="2.5" fill="#8fb3a2"/>
        <path d="M141 120h137M141 135h137M141 150h112M141 178h137M141 193h137M141 208h91" stroke="#b5cabb" stroke-width="5.5" stroke-linecap="round"/>
        <rect x="139" y="232" width="72" height="26" rx="8" fill="#dbe9d5"/><path d="m153 245 5 5 11-12" stroke="#17665c" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>
        <circle cx="315" cy="246" r="29" fill="#e5b86d"/><path d="m303 246 8 8 15-17" stroke="#154e46" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M62 80v18M53 89h18M352 120v12M346 126h12" stroke="#d2e3c7" stroke-width="2" stroke-linecap="round"/>
      </svg>
      <div class="art-chip art-chip-top">
        <span class="art-chip-icon">${icon('file')}</span>
        <span><strong>${t.chip1Title}</strong><small dir="ltr">${t.chip1Sub}</small></span>
      </div>
      <div class="art-chip art-chip-side">
        <span class="art-chip-icon gold">${icon('clock')}</span>
        <span><strong>${t.chip2Title}</strong><small>${t.chip2Sub}</small></span>
      </div>
      <div class="art-label"><span class="art-dot"></span><span id="art-label"></span></div>
    </div>
  </div>`;
}

type AppRoute = 'home' | 'account' | 'admin' | 'tools' | StaticPageId;

function getRoute(): AppRoute {
  const path = location.pathname.replace(/\/+$/, '');
  if (path === '/admin' || location.hash === '#admin') return 'admin';
  if (path === '/account' || location.hash === '#account') return 'account';
  if (path === '/tools' || location.hash === '#tools') return 'tools';
  if (path === '/about' || location.hash === '#about') return 'about';
  if (path === '/privacy' || location.hash === '#privacy') return 'privacy';
  if (path === '/terms' || location.hash === '#terms') return 'terms';
  if (path === '/faq' || location.hash === '#faq') return 'faq';
  return 'home';
}

function navigatePath(target: string) {
  clearAccountPolling();
  clearAdminPolling();
  const normalized = target.startsWith('/') ? target : `/${target}`;
  if (location.pathname !== normalized || location.hash) {
    history.pushState(null, '', normalized);
  }
  render();
  window.scrollTo(0, 0);
}

function navigate(route: 'home' | 'account' | 'admin' | 'tools') {
  navigatePath(route === 'home' ? '/' : `/${route}`);
}

function scrollToSection(sectionId: string) {
  if (getRoute() !== 'home') {
    history.pushState(null, '', '/');
    render();
  }
  window.requestAnimationFrame(() => {
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
}

function updateSeoMeta(route: AppRoute) {
  const ar = language === 'ar';
  const isPrivate = route === 'admin' || route === 'account';
  let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
  if (isPrivate) {
    if (!robots) {
      robots = document.createElement('meta');
      robots.name = 'robots';
      document.head.append(robots);
    }
    robots.content = 'noindex, nofollow';
  } else if (robots) {
    robots.remove();
  }

  const routeMeta: Record<AppRoute, { title: string; desc: string; path: string }> = {
    home: {
      title: ar ? 'WI9AYAH PRO | وقاية برو لتنسيق الأبحاث وتجهيز المذكرات' : 'WI9AYAH PRO | Academic Formatting & Thesis Prep',
      desc: ar
        ? 'خدمة تنسيق مجاني للأبحاث والملفات الأكاديمية مع صور مرجعية، أدوات توثيق مجانية APA/MLA/Chicago، وتجهيز مذكرات الليسانس والماستر والدكتوراه.'
        : 'Free student document formatting with reference images, free APA/MLA/Chicago citation tools, and Bachelor/Master/PhD thesis preparation.',
      path: '/'
    },
    tools: {
      title: ar ? 'الأدوات الأكاديمية المجانية | WI9AYAH PRO' : 'Free Academic Tools | WI9AYAH PRO',
      desc: ar
        ? 'حاسبة الكلمات والصفحات ومولّد المراجع العلمية APA 7 وMLA 9 وChicago مجاناً للطلبة والباحثين.'
        : 'Free word and page counter plus APA 7, MLA 9, and Chicago citation generator for students and researchers.',
      path: '/tools'
    },
    about: {
      title: ar ? 'من نحن | WI9AYAH PRO' : 'About Us | WI9AYAH PRO',
      desc: ar ? 'تعرّف على فريق وقاية برو الأكاديمي في مصر ورسالتنا في دعم الطلبة والبحث العلمي.' : 'Meet the WI9AYAH PRO academic team supporting students and scientific research.',
      path: '/about'
    },
    faq: {
      title: ar ? 'الأسئلة الشائعة | WI9AYAH PRO' : 'FAQ | WI9AYAH PRO',
      desc: ar ? 'إجابات سريعة عن التنسيق المجاني، الصور المرجعية، تجهيز المذكرات، والحذف التلقائي بعد 48 ساعة.' : 'Quick answers on free formatting, reference images, thesis preparation, and 48-hour deletion.',
      path: '/faq'
    },
    privacy: {
      title: ar ? 'سياسة الخصوصية | WI9AYAH PRO' : 'Privacy Policy | WI9AYAH PRO',
      desc: ar ? 'كيف نحمي بيانات الطلبة والملفات وسياسة الحذف التلقائي خلال 48 ساعة.' : 'How student files and data are protected under our 48-hour retention policy.',
      path: '/privacy'
    },
    terms: {
      title: ar ? 'الشروط والأحكام | WI9AYAH PRO' : 'Terms of Service | WI9AYAH PRO',
      desc: ar ? 'شروط استخدام منصة وقاية برو للخدمات الأكاديمية.' : 'Terms for using WI9AYAH PRO academic services.',
      path: '/terms'
    },
    account: {
      title: ar ? 'حسابي وطلباتي | WI9AYAH PRO' : 'My Account | WI9AYAH PRO',
      desc: ar ? 'إدارة طلبات التنسيق واستلام الملفات والتواصل المباشر مع الدعم.' : 'Manage formatting requests, deliverables, and support chat.',
      path: '/account'
    },
    admin: {
      title: ar ? 'WI9AYAH PRO | إدارة طلبات الطلاب' : 'WI9AYAH PRO | Admin Dashboard',
      desc: '',
      path: '/admin'
    }
  };

  const info = routeMeta[route];
  document.title = info.title;
  const descEl = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (descEl && info.desc) descEl.content = info.desc;
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical) canonical.href = `https://www.wi9ayah.pro${info.path}`;
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(language === 'ar' ? 'ar-EG' : 'en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  } catch {
    return iso;
  }
}

async function syncSessionToken() {
  if (!supabase) {
    currentAccessToken = '';
    return;
  }
  const { data } = await supabase.auth.getSession();
  currentAccessToken = data?.session?.access_token || '';
}

function ensureDialogMounted(id = 'wizard', label = ''): HTMLDialogElement {
  let dialog = document.querySelector<HTMLDialogElement>(`#${id}`);
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = id;
    if (label) dialog.setAttribute('aria-label', label);
    document.body.append(dialog);
  }
  return dialog;
}

async function beginRequestFlow() {
  await syncSessionToken();
  if (!currentAccessToken) {
    pendingAuthNotice = copy[language].authGateNotice;
    pendingAccountTab = 'requests';
    navigate('account');
    return;
  }
  mode = 'request';
  step = 0;
  draft = {
    text: '',
    website: '',
    files: [],
    prefs: {
      docType: 'university_research',
      citationStyle: 'none',
      fontChoice: 'default',
      lineSpacing: 'default',
      formattingNotes: ''
    }
  };
  openWizard();
}

async function beginAdditionFlow(code: string) {
  await syncSessionToken();
  if (!currentAccessToken) {
    pendingAuthNotice = copy[language].authGateNotice;
    navigate('account');
    return;
  }
  activeTrackingCode = code;
  mode = 'addition';
  step = 0;
  draft = {
    text: '',
    website: '',
    files: [],
    prefs: draft.prefs
  };
  openWizard();
}

function mountAppBottomNav(active: 'home' | 'services' | 'track' | 'account' | 'none') {
  mountBottomNav({
    lang: language,
    active,
    isLoggedIn: Boolean(currentAccessToken),
    onHome: () => navigate('home'),
    onServices: () => scrollToSection('services'),
    onNewRequest: () => void beginRequestFlow(),
    onTrack: () => scrollToSection('track'),
    onAccount: () => navigate('account')
  });
}

function render() {
  const t = copy[language];
  const route = getRoute();
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  updateSeoMeta(route);

  if (route === 'admin') {
    clearAccountPolling();
    unmountBottomNav();
    void renderAdmin(
      document.querySelector<HTMLElement>('#app')!,
      language,
      logo,
      () => {
        language = language === 'ar' ? 'en' : 'ar';
        render();
      },
      () => navigate('home')
    );
    return;
  }

  if (route === 'account') {
    clearAdminPolling();
    const notice = pendingAuthNotice;
    pendingAuthNotice = '';
    const tab = pendingAccountTab;
    pendingAccountTab = 'requests';
    mountAppBottomNav('account');
    void renderAccount({
      root: document.querySelector<HTMLElement>('#app')!,
      lang: language,
      logo,
      authNotice: notice,
      initialTab: tab,
      onToggleLanguage: () => {
        language = language === 'ar' ? 'en' : 'ar';
        render();
      },
      onGoHome: () => navigate('home'),
      onOpenNewRequest: () => void beginRequestFlow(),
      onOpenAddition: (code) => void beginAdditionFlow(code),
      onOpenThesis: () => openThesisModal(),
      onAuthChanged: () => void syncSessionToken()
    });
    return;
  }

  if (route === 'tools') {
    clearAccountPolling();
    clearAdminPolling();
    mountAppBottomNav('none');
    renderToolsPage({
      root: document.querySelector<HTMLElement>('#app')!,
      lang: language,
      logo,
      footerHtml: buildFooterHtml(t),
      isLoggedIn: Boolean(currentAccessToken),
      onToggleLanguage: () => {
        language = language === 'ar' ? 'en' : 'ar';
        render();
      },
      onNavigate: (p) => navigatePath(p),
      onStartFree: () => void beginRequestFlow(),
      onOpenThesis: () => openThesisModal(),
      onBindFooter: (scope) => bindFooterEvents(scope)
    });
    return;
  }

  if (route === 'about' || route === 'privacy' || route === 'terms' || route === 'faq') {
    clearAccountPolling();
    clearAdminPolling();
    mountAppBottomNav('none');
    renderStaticPage({
      root: document.querySelector<HTMLElement>('#app')!,
      page: route,
      lang: language,
      logo,
      isLoggedIn: Boolean(currentAccessToken),
      onToggleLanguage: () => {
        language = language === 'ar' ? 'en' : 'ar';
        render();
      },
      onNavigate: (p) => navigatePath(p)
    });
    return;
  }

  clearAccountPolling();
  clearAdminPolling();
  mountAppBottomNav('home');

  // Public interface contains ZERO links to /admin.
  const isLoggedIn = Boolean(currentAccessToken);
  const langToggleLabel = language === 'ar' ? 'EN' : 'AR';
  const langToggleDesktop = language === 'ar' ? 'English' : 'العربية';
  const showInstallBanner = !installBannerDismissed && !isStandalone() && (Boolean(deferredInstallPrompt) || isIos());

  document.querySelector('#app')!.innerHTML = `
    <header class="header"><div class="header-inner wrap">
      <a class="brand" href="#home" aria-label="WI9AYAH PRO">${logo}<span><strong class="brand-name">${language === 'ar' ? 'وقاية <b>برو</b>' : 'WI9AYAH <b>PRO</b>'}</strong><small class="brand-caption">${language === 'ar' ? 'WI9AYAH PRO' : 'Academic Services'}</small></span></a>
      <nav class="desktop-nav" aria-label="${t.home}">
        <a class="nav-home" href="#home">${t.home}</a>
        <a href="#services">${t.services}</a>
        <a href="/tools" data-nav="/tools">${t.tools}</a>
        <a href="#process">${t.process}</a>
        <a href="#track">${t.track}</a>
        <a href="/about" data-nav="/about">${t.about}</a>
      </nav>
      <div class="header-actions">
        <button class="language" id="language" type="button" aria-label="${langToggleDesktop}">${icon('globe')} <span class="lang-desktop">${langToggleDesktop}</span><span class="lang-mobile">${langToggleLabel}</span></button>
        <button class="secondary header-account" id="header-account" type="button">${icon('user')} ${isLoggedIn ? t.myAccount : t.signIn}</button>
        <button class="primary header-start" type="button" data-start="free">${t.startShort}</button>
      </div>
    </div></header>

    <main id="home" class="landing-main">
      ${showInstallBanner ? `<div class="wrap pwa-banner-wrap">
        <div class="pwa-install-banner" role="region" aria-label="${t.pwaBannerTitle}">
          <div class="pwa-banner-info">
            <span class="pwa-banner-icon">${icon('download')}</span>
            <div>
              <strong>${t.pwaBannerTitle}</strong>
              <p>${deferredInstallPrompt ? t.pwaBannerDesc : t.pwaIosHint}</p>
            </div>
          </div>
          <div class="pwa-banner-actions">
            ${deferredInstallPrompt ? `<button type="button" class="primary small" id="pwa-install-now">${t.pwaInstallBtn}</button>` : ''}
            <button type="button" class="secondary small" id="pwa-dismiss">${t.pwaDismissBtn}</button>
          </div>
        </div>
      </div>` : ''}

      <div class="hero-backdrop">
        <section class="hero wrap">
          <div class="hero-copy">
            <div class="eyebrow"><span class="live-dot"></span>${t.eyebrow}</div>
            <h1>${t.title1}<br/><em>${t.title2}</em></h1>
            <p class="intro">${t.intro}</p>
            <div class="hero-actions">
              <button class="primary large" type="button" data-start="free">${t.start} ${icon('arrow')}</button>
              <button class="secondary large hero-thesis-btn" type="button" id="hero-thesis-btn">${icon('cap')} ${t.heroThesisBtn}</button>
            </div>
            <ul class="trust-strip">
              <li>${icon('check')}<span>${t.trust1}</span></li>
              <li>${icon('check')}<span>${t.trust2}</span></li>
              <li>${icon('shield')}<span>${t.trust3}</span></li>
            </ul>
          </div>
          ${renderHeroArt(t)}
        </section>
      </div>

      <section class="quick-actions wrap quick-actions-5" aria-label="${t.home}">
        <button class="qa-tile qa-primary" type="button" data-start="free">
          <span class="qa-icon">${icon('plus')}</span>
          <span>${t.qaNew}</span>
        </button>
        <button class="qa-tile qa-warm" type="button" id="qa-thesis">
          <span class="qa-icon">${icon('cap')}</span>
          <span>${t.qaThesis}</span>
        </button>
        <button class="qa-tile" type="button" id="qa-tools">
          <span class="qa-icon">${icon('tools')}</span>
          <span>${t.qaTools}</span>
        </button>
        <button class="qa-tile" type="button" id="qa-track">
          <span class="qa-icon">${icon('search')}</span>
          <span>${t.qaTrack}</span>
        </button>
        <button class="qa-tile" type="button" id="qa-support">
          <span class="qa-icon">${icon('chat')}</span>
          <span>${t.qaSupport}</span>
        </button>
      </section>

      <section class="wrap facts-wrap" aria-label="${t.services}">
        <div class="facts facts-4">
          <div class="fact"><span class="fact-icon">${icon('clock')}</span><span><strong>${t.time}</strong><small>${t.timeDesc}</small></span></div>
          <div class="fact"><span class="fact-icon">${icon('shield')}</span><span><strong>${t.privacyFact}</strong><small>${t.privacyFactDesc}</small></span></div>
          <div class="fact"><span class="fact-icon">${icon('chat')}</span><span><strong>${t.supportFact}</strong><small>${t.supportFactDesc}</small></span></div>
          <div class="fact"><span class="fact-icon">${icon('tools')}</span><span><strong>${t.toolsFact}</strong><small>${t.toolsFactDesc}</small></span></div>
        </div>
      </section>

      <section id="services" class="section wrap">
        <div class="section-head">
          <span class="kicker">01 / WI9AYAH SERVICES</span>
          <h2>${t.servicesTitle}</h2>
          <p>${t.servicesIntro}</p>
        </div>
        <div class="service-grid">
          <article class="service-card service-card-featured">
            <div class="card-top"><span class="card-icon">${icon('file')}</span><span class="tag success">${t.freeTag}</span></div>
            <h3>${t.free}</h3>
            <p>${t.freeDesc}</p>
            <ul class="feature-list">
              ${t.freePoints.map(pt => `<li>${icon('check')}<span>${pt}</span></li>`).join('')}
            </ul>
            <button class="primary full-btn" type="button" data-start="free">${t.requestFree} ${icon('arrow')}</button>
          </article>
          <article class="service-card service-card-thesis">
            <div class="card-top"><span class="card-icon warm">${icon('cap')}</span><span class="tag warning">${t.paidTag}</span></div>
            <h3>${t.paid}</h3>
            <p>${t.paidDesc}</p>
            <ul class="feature-list">
              ${t.paidPoints.map(pt => `<li>${icon('spark')}<span>${pt}</span></li>`).join('')}
            </ul>
            <button class="thesis-cta-btn full-btn" type="button" id="card-thesis-btn">${icon('cap')} ${t.paidCta} ${icon('arrow')}</button>
          </article>
        </div>
      </section>

      <section class="section wrap ba-section">
        <div class="section-head">
          <span class="kicker">${t.baKicker}</span>
          <h2>${t.baTitle}</h2>
          <p>${t.baIntro}</p>
        </div>
        <div class="ba-grid">
          <article class="ba-card ba-before">
            <span class="ba-badge muted">${t.baBeforeLabel}</span>
            <div class="ba-sheet-messy" aria-hidden="true">
              <p class="messy-h">${t.baBeforeLines[0]}</p>
              <p class="messy-p">${t.baBeforeLines[1]}</p>
              <span class="messy-tag">⚠ ${t.baBeforeLines[2]}</span>
            </div>
          </article>
          <div class="ba-arrow-sep" aria-hidden="true">${icon('arrow')}</div>
          <article class="ba-card ba-after">
            <span class="ba-badge good">${icon('check')} ${t.baAfterLabel}</span>
            <div class="ba-sheet-clean">
              <div class="clean-rule"></div>
              <h4>${t.baAfterTitle}</h4>
              <p>${t.baAfterBody} <em>${t.baAfterRef}</em></p>
              <div class="clean-foot"><span>${t.baAfterFooter}</span><span class="clean-check">${icon('check')}</span></div>
            </div>
          </article>
        </div>
      </section>

      <section id="process" class="process-section">
        <div class="wrap section">
          <div class="section-head">
            <span class="kicker">02 / PROCESS</span>
            <h2>${t.processTitle}</h2>
            <p>${t.processIntro}</p>
          </div>
          <div class="process-grid">
            ${[
              [t.p1, t.p1d, 'user'],
              [t.p2, t.p2d, 'file'],
              [t.p3, t.p3d, 'check']
            ]
              .map(
                ([a, b, ic], i) => `
              <article class="step-card">
                <div class="step-head">
                  <span class="step-num">0${i + 1}</span>
                  <span class="step-ico">${icon(ic)}</span>
                </div>
                <h3>${a}</h3>
                <p>${b}</p>
              </article>`
              )
              .join('')}
          </div>
        </div>
      </section>

      <section id="track" class="section wrap">
        <div class="track-panel">
          <div class="track-copy">
            <span class="kicker kicker-light">03 / TRACKING</span>
            <h2>${t.trackTitle}</h2>
            <p>${t.trackDesc}</p>
          </div>
          <form id="track-form" class="track-form-box">
            <div class="track-input">
              <input id="track-id" placeholder="${t.trackPlaceholder}" aria-label="${t.trackCode}" dir="ltr" maxlength="12" autocapitalize="characters" autocomplete="off" required/>
              <button class="primary track-btn" id="track-submit" type="submit">${icon('search')} ${t.lookup}</button>
            </div>
            <div id="track-result" aria-live="polite"></div>
          </form>
        </div>
      </section>

      <section class="wrap tools-highlight-wrap">
        <div class="tools-highlight-band">
          <div>
            <span class="kicker">${t.toolsBandKicker}</span>
            <h2>${t.toolsBandTitle}</h2>
            <p>${t.toolsBandDesc}</p>
          </div>
          <button type="button" class="primary large" id="home-tools-btn">${icon('tools')} ${t.toolsBandBtn} ${icon('arrow')}</button>
        </div>
      </section>

      <section class="section wrap mini-faq-section">
        <div class="section-head">
          <span class="kicker">04 / FAQ</span>
          <h2>${t.faqTitle}</h2>
        </div>
        <div class="faq-list mini-faq-list">
          ${t.miniFaq
            .map(
              (item, idx) => `<details class="faq-item"${idx === 0 ? ' open' : ''}>
                <summary>${item.q}</summary>
                <p>${item.a}</p>
              </details>`
            )
            .join('')}
        </div>
        <div class="mini-faq-more">
          <a href="/faq" data-nav="/faq" class="secondary">${t.faqMore} ${icon('arrow')}</a>
        </div>
      </section>

      <section class="wrap cta-band-wrap">
        <div class="cta-band">
          <div>
            <span class="kicker">${t.ctaBandKicker}</span>
            <h2>${t.ctaBandTitle}</h2>
            <p>${t.ctaBandDesc}</p>
          </div>
          <div class="cta-band-btns">
            <button class="primary large" id="cta-band-btn" type="button">${icon('user')} ${isLoggedIn ? t.ctaBandBtnLogged : t.ctaBandBtn}</button>
            <button class="secondary large" id="cta-thesis-btn" type="button">${icon('cap')} ${t.heroThesisBtn}</button>
          </div>
        </div>
      </section>
    </main>

    ${buildFooterHtml(t)}`;

  document.querySelector('#art-label')!.textContent = `${t.artLabel} · ${t.artCaption}`;
  bindFooterEvents(document);
  document.querySelector('#language')!.addEventListener('click', () => {
    language = language === 'ar' ? 'en' : 'ar';
    render();
  });
  document.querySelector('#header-account')!.addEventListener('click', () => navigate('account'));
  document.querySelector('#hero-thesis-btn')!.addEventListener('click', () => openThesisModal());
  document.querySelector('#card-thesis-btn')!.addEventListener('click', () => openThesisModal());
  document.querySelector('#cta-thesis-btn')!.addEventListener('click', () => openThesisModal());
  document.querySelector('#cta-band-btn')!.addEventListener('click', () => navigate('account'));
  document.querySelector('#home-tools-btn')!.addEventListener('click', () => navigate('tools'));
  document.querySelector('#qa-thesis')!.addEventListener('click', () => openThesisModal());
  document.querySelector('#qa-tools')!.addEventListener('click', () => navigate('tools'));
  document.querySelector('#qa-track')!.addEventListener('click', () => scrollToSection('track'));
  document.querySelector('#qa-support')!.addEventListener('click', () => {
    pendingAccountTab = 'support';
    navigate('account');
  });
  document.querySelectorAll<HTMLButtonElement>('[data-start]').forEach(b =>
    b.addEventListener('click', () => void beginRequestFlow())
  );

  document.querySelector('#pwa-install-now')?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    await deferredInstallPrompt.prompt();
    const res = await deferredInstallPrompt.userChoice;
    if (res.outcome === 'accepted') deferredInstallPrompt = null;
    render();
  });
  document.querySelector('#pwa-dismiss')?.addEventListener('click', () => {
    installBannerDismissed = true;
    try { localStorage.setItem(INSTALL_DISMISSED_KEY, '1'); } catch { /* ignore */ }
    document.querySelector('.pwa-banner-wrap')?.remove();
  });

  const trackForm = document.querySelector<HTMLFormElement>('#track-form')!;
  const trackBtn = document.querySelector<HTMLButtonElement>('#track-submit')!;
  const trackResult = document.querySelector<HTMLElement>('#track-result')!;

  trackForm.addEventListener('submit', async e => {
    e.preventDefault();
    const rawCode = document.querySelector<HTMLInputElement>('#track-id')!.value.trim().toUpperCase();
    trackResult.replaceChildren();
    if (!/^WIQ-[A-Z0-9]{6}$/.test(rawCode)) {
      const p = document.createElement('p');
      p.className = 'notice track-notice';
      p.textContent = getApiErrorMessage('invalid_tracking_code', language);
      trackResult.append(p);
      return;
    }

    trackBtn.disabled = true;
    trackBtn.textContent = t.lookingUp;
    try {
      const res = await lookupRequest(rawCode);
      if (!res.found || !res.code) {
        const p = document.createElement('p');
        p.className = 'notice track-notice';
        p.textContent = t.notFound;
        trackResult.append(p);
        return;
      }

      const box = document.createElement('div');
      box.className = 'result-box';

      const top = document.createElement('div');
      top.className = 'result-head';
      const statusBadge = document.createElement('strong');
      statusBadge.className =
        res.status === 'completed' ? 'tag success' : res.status === 'waiting_merge' ? 'tag warning' : res.status === 'cancelled' ? 'tag danger' : 'tag info';
      statusBadge.textContent =
        res.status === 'completed'
          ? t.completed
          : res.status === 'waiting_merge'
            ? t.waitingMerge
            : res.status === 'cancelled'
              ? t.cancelled
              : t.inProgress;
      const codeSpan = document.createElement('span');
      codeSpan.dir = 'ltr';
      codeSpan.className = 'req-code-sm';
      codeSpan.textContent = res.code;
      top.append(statusBadge, codeSpan);

      const meta = document.createElement('div');
      meta.className = 'result-meta';
      const counts = document.createElement('small');
      counts.textContent = `${t.filesCount}: ${res.filesCount ?? 0} · ${t.additionsCount}: ${res.additionsCount ?? 0} · ${t.deliverablesCount}: ${res.deliverablesCount ?? 0}`;
      meta.append(counts);
      if (res.activeWaitUntil) {
        const waitEl = document.createElement('small');
        waitEl.textContent = `${t.waitUntilLabel}: ${formatDateTime(res.activeWaitUntil)}`;
        meta.append(waitEl);
      }
      if (res.expiresAt) {
        const expEl = document.createElement('small');
        expEl.textContent = `${t.expiresLabel}: ${formatDateTime(res.expiresAt)}`;
        meta.append(expEl);
      }

      const openBtn = document.createElement('button');
      openBtn.className = 'secondary';
      openBtn.type = 'button';
      openBtn.textContent = t.openAccount;
      openBtn.addEventListener('click', () => navigate('account'));

      box.append(top, meta, openBtn);
      trackResult.append(box);
    } catch (err) {
      const p = document.createElement('p');
      p.className = 'error track-notice';
      const code = err instanceof ApiError ? err.code : 'service_error';
      p.textContent = getApiErrorMessage(code, language);
      trackResult.append(p);
    } finally {
      trackBtn.disabled = false;
      trackBtn.innerHTML = `${icon('search')} ${t.lookup}`;
    }
  });
}

// --- Paid Thesis Preparation Modal ---
function openThesisModal() {
  const t = copy[language];
  const dialog = ensureDialogMounted('thesis-dialog', t.thesisTitle);
  const selectedDegree: { value: ThesisDegree } = { value: 'master' };
  let busy = false;

  const drawForm = (initialErr = '') => {
    dialog.innerHTML = `<div class="sheet-handle" aria-hidden="true"></div>
      <div class="dialog-inner thesis-dialog-inner">
        <div class="dialog-top">
          <span class="kicker">${t.thesisKicker}</span>
          <button class="icon-button" id="th-close" type="button" aria-label="${t.close}">${icon('close')}</button>
        </div>
        <h2>${t.thesisTitle}</h2>
        <p class="dialog-subtitle">${t.thesisSub}</p>
        <form id="thesis-form" class="thesis-form" novalidate>
          <div class="form-two-col">
            <label>${t.thesisFirst}<input id="th-first" type="text" required maxlength="100" autocomplete="given-name" /></label>
            <label>${t.thesisLast}<input id="th-last" type="text" required maxlength="100" autocomplete="family-name" /></label>
          </div>
          <label>${t.thesisWhatsapp}
            <input id="th-wa" type="tel" required dir="ltr" maxlength="32" placeholder="+20 100 123 4567" autocomplete="tel" />
          </label>
          <fieldset class="degree-fieldset">
            <legend>${t.thesisDegree}</legend>
            <div class="degree-pills">
              <button type="button" class="degree-pill" data-deg="bachelor">${t.degBachelor}</button>
              <button type="button" class="degree-pill is-active" data-deg="master">${t.degMaster}</button>
              <button type="button" class="degree-pill" data-deg="phd">${t.degPhd}</button>
            </div>
          </fieldset>
          <label>${t.thesisTopic}
            <input id="th-topic" type="text" required minlength="3" maxlength="500" placeholder="${t.thesisTopicPlaceholder}" />
          </label>
          <label>${t.thesisNotes}
            <textarea id="th-notes" rows="3" maxlength="2000" placeholder="${t.thesisNotesPlaceholder}"></textarea>
          </label>
          <input class="hp-field" id="th-web" name="website" type="text" tabindex="-1" autocomplete="off" aria-hidden="true" />
          <p id="th-error" class="error" role="alert"></p>
          <div class="dialog-actions">
            <button type="button" class="secondary" id="th-cancel">${t.close}</button>
            <button type="submit" class="thesis-cta-btn" id="th-submit">${t.thesisSend} ${icon('arrow')}</button>
          </div>
        </form>
      </div>`;

    const errEl = dialog.querySelector<HTMLElement>('#th-error')!;
    if (initialErr) errEl.textContent = initialErr;

    dialog.querySelector('#th-close')!.addEventListener('click', () => { if (!busy) dialog.close(); });
    dialog.querySelector('#th-cancel')!.addEventListener('click', () => { if (!busy) dialog.close(); });

    dialog.querySelectorAll<HTMLButtonElement>('[data-deg]').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedDegree.value = (btn.dataset.deg as ThesisDegree) || 'master';
        dialog.querySelectorAll('[data-deg]').forEach(b => b.classList.toggle('is-active', b === btn));
      });
    });

    dialog.querySelector('#thesis-form')!.addEventListener('submit', async e => {
      e.preventDefault();
      if (busy) return;
      errEl.textContent = '';

      const first = dialog.querySelector<HTMLInputElement>('#th-first')!.value.trim();
      const last = dialog.querySelector<HTMLInputElement>('#th-last')!.value.trim();
      const whatsapp = dialog.querySelector<HTMLInputElement>('#th-wa')!.value.trim();
      const topic = dialog.querySelector<HTMLInputElement>('#th-topic')!.value.trim();
      const notes = dialog.querySelector<HTMLTextAreaElement>('#th-notes')!.value.trim();
      const website = dialog.querySelector<HTMLInputElement>('#th-web')!.value;

      if (!first || !last) {
        errEl.textContent = getApiErrorMessage('missing_name', language);
        return;
      }
      if (whatsapp.replace(/\D/g, '').length < 7) {
        errEl.textContent = getApiErrorMessage('invalid_whatsapp', language);
        return;
      }
      if (topic.length < 3) {
        errEl.textContent = getApiErrorMessage('invalid_topic', language);
        return;
      }

      const submitBtn = dialog.querySelector<HTMLButtonElement>('#th-submit')!;
      busy = true;
      submitBtn.disabled = true;
      submitBtn.textContent = t.thesisSending;

      try {
        await syncSessionToken();
        const res = await submitThesisInquiry(
          { first, last, whatsapp, degree: selectedDegree.value, topic, notes, lang: language, website },
          currentAccessToken || null
        );
        drawThesisSuccess(res.code);
      } catch (err) {
        const code = err instanceof ApiError ? err.code : 'service_error';
        errEl.textContent = getApiErrorMessage(code, language);
      } finally {
        busy = false;
        submitBtn.disabled = false;
        submitBtn.innerHTML = `${t.thesisSend} ${icon('arrow')}`;
      }
    });
  };

  const drawThesisSuccess = (refCode: string) => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    dialog.innerHTML = `<div class="sheet-handle" aria-hidden="true"></div>
      <div class="dialog-inner thesis-success${reduced ? ' reduced' : ''}">
        <div class="thesis-check-stage" aria-hidden="true">
          <span class="thesis-pulse-ring"></span>
          <svg class="thesis-check-svg" viewBox="0 0 80 80" fill="none">
            <circle class="thesis-circle" cx="40" cy="40" r="35" stroke="#17665c" stroke-width="4" stroke-linecap="round"/>
            <path class="thesis-tick" d="M24 41.5 34.5 52 57 29" stroke="#17665c" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        <h2>${t.thesisSuccessTitle}</h2>
        <p class="thesis-success-desc">${t.thesisSuccessDesc}</p>
        <div class="thesis-ref-box">
          <small>${t.thesisRefLabel}</small>
          <div class="code-box">
            <strong id="th-ref-code" dir="ltr"></strong>
            <button type="button" class="secondary small" id="th-copy">${t.copy}</button>
          </div>
          <span id="th-copy-status" class="copy-status" aria-live="polite"></span>
        </div>
        <button type="button" class="primary full-btn" id="th-done">${t.done}</button>
      </div>`;
    dialog.querySelector('#th-ref-code')!.textContent = refCode;
    dialog.querySelector('#th-done')!.addEventListener('click', () => dialog.close());
    dialog.querySelector('#th-copy')!.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(refCode);
        dialog.querySelector('#th-copy-status')!.textContent = t.copied;
      } catch {
        dialog.querySelector('#th-copy-status')!.textContent = t.copyFail;
      }
    });
  };

  drawForm();
  if (!dialog.open) dialog.showModal();
}

// --- Free Request / Addition Wizard ---
function openWizard() {
  const dialog = ensureDialogMounted('wizard', copy[language].start);
  drawWizard();
  if (!dialog.open) dialog.showModal();
}

function drawWizard(initialError = '') {
  const t = copy[language];
  const dialog = ensureDialogMounted('wizard', t.start);
  const total = mode === 'addition' ? 1 : 3;
  let body = '';

  if (mode === 'addition' || step === 0) {
    body = `<label class="upload">${icon('file')} <strong>${t.upload}</strong><small>${t.formats}</small><input id="files" type="file" multiple accept="${ALLOWED_FILE_ACCEPT}"/></label>
      <div id="file-list" class="file-list"></div>
      <label>${t.paste}<textarea id="text" rows="5" maxlength="50000"></textarea></label>`;
  } else if (step === 1) {
    body = `<div class="prefs-head"><strong>${t.prefsTitle}</strong><small>${t.prefsSub}</small></div>
      <div class="prefs-grid">
        <label>${t.docTypeLabel}
          <select id="pref-doc-type">
            ${(Object.entries(t.docTypes) as [DocType, string][])
              .map(([v, l]) => `<option value="${v}"${draft.prefs.docType === v ? ' selected' : ''}>${l}</option>`)
              .join('')}
          </select>
        </label>
        <label>${t.citationLabel}
          <select id="pref-citation">
            ${(Object.entries(t.citations) as [CitationStyle, string][])
              .map(([v, l]) => `<option value="${v}"${draft.prefs.citationStyle === v ? ' selected' : ''}>${l}</option>`)
              .join('')}
          </select>
        </label>
        <label>${t.fontLabel}
          <select id="pref-font">
            ${(Object.entries(t.fonts) as [FontChoice, string][])
              .map(([v, l]) => `<option value="${v}"${draft.prefs.fontChoice === v ? ' selected' : ''}>${l}</option>`)
              .join('')}
          </select>
        </label>
        <label>${t.spacingLabel}
          <select id="pref-spacing">
            ${(Object.entries(t.spacings) as [LineSpacing, string][])
              .map(([v, l]) => `<option value="${v}"${draft.prefs.lineSpacing === v ? ' selected' : ''}>${l}</option>`)
              .join('')}
          </select>
        </label>
      </div>
      <label>${t.notesLabel}<textarea id="pref-notes" rows="3" maxlength="2000" placeholder="${t.notesPlaceholder}"></textarea></label>`;
  } else {
    body = `<div class="service-fixed-note">
        <strong>${t.freeOption}</strong>
        <small>${t.freeSummaryHint}</small>
        <div class="pref-chips-summary">
          <span class="pref-chip">${t.docTypes[draft.prefs.docType]}</span>
          ${draft.prefs.citationStyle !== 'none' ? `<span class="pref-chip">${t.citations[draft.prefs.citationStyle]}</span>` : ''}
          ${draft.prefs.fontChoice !== 'default' ? `<span class="pref-chip">${t.fonts[draft.prefs.fontChoice]}</span>` : ''}
          ${draft.prefs.lineSpacing !== 'default' ? `<span class="pref-chip">${t.spacings[draft.prefs.lineSpacing]}</span>` : ''}
        </div>
      </div>
      <label class="check"><input id="consent" type="checkbox" required/><span>${t.consent}</span></label>
      <input class="hp-field" id="website" name="website" type="text" tabindex="-1" autocomplete="off" aria-hidden="true" />`;
  }

  dialog.innerHTML = `<div class="sheet-handle" aria-hidden="true"></div><div class="dialog-inner"><div class="dialog-top"><span class="kicker">WI9AYAH PRO</span><button class="icon-button" id="close" type="button" aria-label="${t.close}">${icon('close')}</button></div>
    <h2>${mode === 'addition' ? t.addTitle : t.start}</h2>
    ${mode === 'request'
      ? `<div class="progress-label">${t.step} ${step + 1} ${t.of} ${total}</div><div class="progress">${Array.from({ length: total }, (_, i) => `<span class="${i <= step ? 'filled' : ''}"></span>`).join('')}</div>`
      : `<p class="dialog-subtitle">${t.addNotice}</p>`}
    <form id="wizard-form" novalidate>${body}<p id="error" class="error" role="alert"></p><div class="dialog-actions">
    ${step > 0 && mode === 'request' ? `<button type="button" class="secondary" id="back">${t.back}</button>` : ''}
    <button class="primary" type="submit">${mode === 'addition' ? t.addSend : step === total - 1 ? t.send : t.next} ${icon('arrow')}</button></div></form>
    <p class="demo-note">${t.retentionNote}</p></div>`;

  const errorEl = dialog.querySelector<HTMLElement>('#error')!;
  if (initialError) errorEl.textContent = initialError;

  for (const field of ['text', 'website'] as const) {
    const input = dialog.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${field}`);
    if (input) {
      input.value = draft[field];
      input.addEventListener('input', () => {
        draft[field] = input.value;
      });
    }
  }

  // Bind formatting preference inputs on step 1
  const docTypeEl = dialog.querySelector<HTMLSelectElement>('#pref-doc-type');
  const citEl = dialog.querySelector<HTMLSelectElement>('#pref-citation');
  const fontEl = dialog.querySelector<HTMLSelectElement>('#pref-font');
  const spaceEl = dialog.querySelector<HTMLSelectElement>('#pref-spacing');
  const notesEl = dialog.querySelector<HTMLTextAreaElement>('#pref-notes');
  if (docTypeEl) docTypeEl.addEventListener('change', () => { draft.prefs.docType = docTypeEl.value as DocType; });
  if (citEl) citEl.addEventListener('change', () => { draft.prefs.citationStyle = citEl.value as CitationStyle; });
  if (fontEl) fontEl.addEventListener('change', () => { draft.prefs.fontChoice = fontEl.value as FontChoice; });
  if (spaceEl) spaceEl.addEventListener('change', () => { draft.prefs.lineSpacing = spaceEl.value as LineSpacing; });
  if (notesEl) {
    notesEl.value = draft.prefs.formattingNotes;
    notesEl.addEventListener('input', () => { draft.prefs.formattingNotes = notesEl.value; });
  }

  const filesInput = dialog.querySelector<HTMLInputElement>('#files');
  function showFiles() {
    const list = dialog.querySelector<HTMLElement>('#file-list');
    if (!list) return;
    list.replaceChildren();
    draft.files.forEach((file, idx) => {
      const chip = document.createElement('div');
      chip.className = 'file-chip';
      const label = document.createElement('span');
      const kind = isImageFile({ name: file.name, contentType: file.type }) ? 'IMG · ' : '';
      label.textContent = `${kind}${file.name} (${formatBytes(file.size)})`;
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'chip-remove';
      removeBtn.setAttribute('aria-label', `${t.remove} ${file.name}`);
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', () => {
        draft.files.splice(idx, 1);
        errorEl.textContent = '';
        showFiles();
      });
      chip.append(label, removeBtn);
      list.append(chip);
    });
  }

  if (filesInput) {
    showFiles();
    filesInput.addEventListener('change', () => {
      const picked = Array.from(filesInput.files || []);
      const combined = [...draft.files, ...picked];
      const fileError = validateSelectedFiles(combined, language);
      if (fileError) errorEl.textContent = fileError;
      else {
        errorEl.textContent = '';
        draft.files = combined;
      }
      filesInput.value = '';
      showFiles();
    });
  }

  dialog.querySelector('#close')!.addEventListener('click', () => {
    if (!submitting) dialog.close();
  });
  dialog.querySelector('#back')?.addEventListener('click', () => {
    if (!submitting) {
      step--;
      drawWizard();
    }
  });

  dialog.querySelector('#wizard-form')!.addEventListener('submit', async e => {
    e.preventDefault();
    if (submitting) return;
    errorEl.textContent = '';

    if (mode === 'addition' || step === 0) {
      if (!draft.files.length && !draft.text.trim()) {
        errorEl.textContent = t.needContent;
        return;
      }
      const fileError = validateSelectedFiles(draft.files, language);
      if (fileError) {
        errorEl.textContent = fileError;
        return;
      }
      if (mode === 'request') {
        step++;
        drawWizard();
        return;
      }
    }

    if (mode === 'request' && step === 1) {
      step++;
      drawWizard();
      return;
    }

    if (mode === 'request' && step === 2) {
      const consentEl = dialog.querySelector<HTMLInputElement>('#consent');
      if (!consentEl?.checked) {
        errorEl.textContent = getApiErrorMessage('consent_required', language);
        return;
      }
    }

    await syncSessionToken();
    if (!currentAccessToken) {
      dialog.close();
      pendingAuthNotice = t.authGateNotice;
      navigate('account');
      return;
    }

    submitting = true;
    const setPhase = renderProcessing();

    try {
      if (mode === 'addition') {
        const res = await submitAdditionFlow(
          currentAccessToken,
          { code: activeTrackingCode, text: draft.text.trim(), website: draft.website, files: draft.files },
          setPhase
        );
        showAdditionSuccess(res);
      } else {
        const res = await submitRequestFlow(
          currentAccessToken,
          {
            text: draft.text.trim(),
            consent: true,
            lang: language,
            website: draft.website,
            files: draft.files,
            prefs: draft.prefs as FormattingPrefs
          },
          setPhase
        );
        showSuccess(res);
      }
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'service_error';
      const file = err instanceof ApiError ? err.file : undefined;
      drawWizard(getApiErrorMessage(code, language, file));
    } finally {
      submitting = false;
    }
  });
}

function renderProcessing(): (phaseIndex: 0 | 1 | 2) => void {
  const t = copy[language];
  const dialog = ensureDialogMounted('wizard', t.start);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  dialog.innerHTML = `<div class="sheet-handle" aria-hidden="true"></div><div class="dialog-inner processing${reduced ? ' reduced' : ''}">
    <div class="processing-art" aria-hidden="true"><span class="processing-orbit"></span>
      <span class="processing-paper">${icon('file')}</span><span class="processing-spark">✦</span></div>
    <div role="status" aria-live="polite"><h2>${t.processing}</h2><p id="processing-phase">${t.phases[0]}</p></div>
    <div class="processing-track" aria-hidden="true"><span id="processing-bar"></span></div>
    <div class="processing-dots" aria-hidden="true"><i class="current"></i><i></i><i></i></div>
  </div>`;

  return (phaseIndex: 0 | 1 | 2) => {
    const label = dialog.querySelector('#processing-phase');
    if (label) label.textContent = t.phases[phaseIndex];
    dialog.querySelectorAll('.processing-dots i').forEach((dot, i) => dot.classList.toggle('current', i <= phaseIndex));
    const bar = dialog.querySelector<HTMLElement>('#processing-bar');
    if (bar) bar.style.width = `${phaseIndex === 0 ? 30 : phaseIndex === 1 ? 68 : 96}%`;
  };
}

function showSuccess(res: SubmitResult) {
  const t = copy[language];
  const dialog = ensureDialogMounted('wizard', t.start);
  dialog.innerHTML = `<div class="sheet-handle" aria-hidden="true"></div><div class="dialog-inner">
    <span class="success-icon">${icon('check')}</span>
    <h2>${t.success}</h2>
    <p>${t.code}</p>
    <div class="code-box"><strong id="success-code" dir="ltr"></strong><button class="secondary" id="copy" type="button">${t.copy}</button></div>
    <p>${t.deliveryFree}</p>
    <p class="demo-note">${t.expiresLabel}: <span id="success-expiry"></span></p>
    <p id="copy-status" aria-live="polite"></p>
    <div class="dialog-actions">
      <button class="secondary" id="done" type="button">${t.done}</button>
      <button class="primary" id="go-account" type="button">${t.goToAccount}</button>
    </div>
  </div>`;
  dialog.querySelector('#success-code')!.textContent = res.code;
  dialog.querySelector('#success-expiry')!.textContent = formatDateTime(res.expiresAt);
  dialog.querySelector('#done')!.addEventListener('click', () => {
    dialog.close();
    if (getRoute() === 'account') render();
  });
  dialog.querySelector('#go-account')!.addEventListener('click', () => {
    dialog.close();
    pendingAccountTab = 'requests';
    navigate('account');
  });
  dialog.querySelector('#copy')!.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(res.code);
      dialog.querySelector('#copy-status')!.textContent = t.copied;
    } catch {
      dialog.querySelector('#copy-status')!.textContent = t.copyFail;
    }
  });
}

function showAdditionSuccess(res: SubmitResult) {
  const t = copy[language];
  const dialog = ensureDialogMounted('wizard', t.start);
  dialog.innerHTML = `<div class="sheet-handle" aria-hidden="true"></div><div class="dialog-inner">
    <span class="success-icon">${icon('check')}</span>
    <h2>${t.added}</h2>
    <p>${t.addNotice}</p>
    <p class="demo-note" id="add-wait"></p>
    <button class="primary" id="done" type="button">${t.done}</button>
  </div>`;
  if (res.waitUntil) {
    dialog.querySelector('#add-wait')!.textContent = `${t.waitUntilLabel}: ${formatDateTime(res.waitUntil)}`;
  }
  dialog.querySelector('#done')!.addEventListener('click', () => {
    dialog.close();
    if (getRoute() === 'account') render();
  });
}

// Register Service Worker for full PWA & Web Push
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  });
}

// Capture PWA install prompt
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredInstallPrompt = event as BeforeInstallPromptEvent;
  if (getRoute() === 'home') render();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  if (getRoute() === 'home') render();
});

window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
window.addEventListener('popstate', () => { render(); window.scrollTo(0, 0); });

// Initialize session first so header accurately displays Sign in vs My account
void syncSessionToken().finally(() => render());
