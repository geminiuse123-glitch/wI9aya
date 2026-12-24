import { formatBytes, isImageFile, type FileDTO, type Language } from './api';

let activeOverlay: HTMLElement | null = null;
let keyHandler: ((e: KeyboardEvent) => void) | null = null;

export function closeFileViewer() {
  if (keyHandler) {
    window.removeEventListener('keydown', keyHandler);
    keyHandler = null;
  }
  if (activeOverlay) {
    activeOverlay.remove();
    activeOverlay = null;
  }
  document.body.style.overflow = '';
}

export function openFileViewer(opts: {
  file: Pick<FileDTO, 'name' | 'contentType' | 'size'>;
  signedViewUrl: string;
  lang: Language;
  onDownload?: () => void;
}) {
  closeFileViewer();
  const { file, signedViewUrl, lang, onDownload } = opts;
  const ar = lang === 'ar';
  const isImg = isImageFile(file);

  const labels = ar
    ? {
        close: 'إغلاق',
        download: 'تنزيل',
        openTab: 'فتح في تبويب',
        zoomIn: 'تكبير',
        zoomOut: 'تصغير',
        reset: 'إعادة',
        loading: 'جارٍ تجهيز الملف...',
        pdfHint: 'إذا لم يظهر ملف PDF على متصفح هاتفك، استخدم زر التنزيل أو الفتح في تبويب.'
      }
    : {
        close: 'Close',
        download: 'Download',
        openTab: 'Open tab',
        zoomIn: 'Zoom in',
        zoomOut: 'Zoom out',
        reset: 'Reset',
        loading: 'Loading preview...',
        pdfHint: 'If your mobile browser cannot display inline PDFs, tap Download or Open tab.'
      };

  const overlay = document.createElement('div');
  overlay.className = 'fv-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', file.name);

  const shell = document.createElement('div');
  shell.className = 'fv-shell';

  // Toolbar
  const bar = document.createElement('div');
  bar.className = 'fv-toolbar';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'fv-title-wrap';
  const badge = document.createElement('span');
  badge.className = `fv-badge${isImg ? ' is-img' : ' is-pdf'}`;
  badge.textContent = (file.name.split('.').pop() || (isImg ? 'IMG' : 'PDF')).toUpperCase().slice(0, 4);
  const titleText = document.createElement('div');
  titleText.className = 'fv-title-text';
  const strong = document.createElement('strong');
  strong.textContent = file.name;
  strong.dir = 'auto';
  const size = document.createElement('small');
  size.className = 'num-latn';
  size.textContent = formatBytes(file.size);
  titleText.append(strong, size);
  titleWrap.append(badge, titleText);

  const controls = document.createElement('div');
  controls.className = 'fv-controls';

  let zoom = 1;
  const zoomReadout = document.createElement('span');
  zoomReadout.className = 'fv-zoom-val num-latn';
  zoomReadout.textContent = '100%';

  let mediaTarget: HTMLElement | null = null;
  const applyZoom = () => {
    zoomReadout.textContent = `${Math.round(zoom * 100)}%`;
    if (mediaTarget && isImg) {
      mediaTarget.style.transform = `scale(${zoom})`;
    }
  };

  if (isImg) {
    const outBtn = document.createElement('button');
    outBtn.type = 'button';
    outBtn.className = 'fv-btn';
    outBtn.title = labels.zoomOut;
    outBtn.textContent = '−';
    outBtn.addEventListener('click', () => {
      zoom = Math.max(0.5, Number((zoom - 0.25).toFixed(2)));
      applyZoom();
    });

    const inBtn = document.createElement('button');
    inBtn.type = 'button';
    inBtn.className = 'fv-btn';
    inBtn.title = labels.zoomIn;
    inBtn.textContent = '+';
    inBtn.addEventListener('click', () => {
      zoom = Math.min(3, Number((zoom + 0.25).toFixed(2)));
      applyZoom();
    });

    const rstBtn = document.createElement('button');
    rstBtn.type = 'button';
    rstBtn.className = 'fv-btn';
    rstBtn.textContent = labels.reset;
    rstBtn.addEventListener('click', () => {
      zoom = 1;
      applyZoom();
    });

    controls.append(outBtn, zoomReadout, inBtn, rstBtn);
  }

  const openA = document.createElement('a');
  openA.href = signedViewUrl;
  openA.target = '_blank';
  openA.rel = 'noopener noreferrer';
  openA.className = 'fv-btn';
  openA.textContent = labels.openTab;
  controls.append(openA);

  if (onDownload) {
    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'fv-btn is-accent';
    dlBtn.textContent = labels.download;
    dlBtn.addEventListener('click', onDownload);
    controls.append(dlBtn);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'fv-btn fv-close';
  closeBtn.setAttribute('aria-label', labels.close);
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', closeFileViewer);
  controls.append(closeBtn);

  bar.append(titleWrap, controls);

  // Stage
  const stage = document.createElement('div');
  stage.className = `fv-stage${isImg ? ' is-img-stage' : ' is-pdf-stage'}`;

  const loader = document.createElement('div');
  loader.className = 'fv-loader';
  loader.innerHTML = `<span class="fv-spinner"></span><small>${labels.loading}</small>`;
  stage.append(loader);

  if (isImg) {
    const imgWrap = document.createElement('div');
    imgWrap.className = 'fv-img-wrap';
    const img = document.createElement('img');
    img.src = signedViewUrl;
    img.alt = file.name;
    img.className = 'fv-img';
    img.addEventListener('load', () => loader.remove());
    img.addEventListener('error', () => {
      loader.textContent = labels.pdfHint;
    });
    mediaTarget = img;
    imgWrap.append(img);
    stage.append(imgWrap);
  } else {
    const iframe = document.createElement('iframe');
    iframe.className = 'fv-pdf-frame';
    iframe.title = file.name;
    iframe.src = `${signedViewUrl}#view=FitH`;
    iframe.addEventListener('load', () => loader.remove());
    stage.append(iframe);

    const hint = document.createElement('div');
    hint.className = 'fv-pdf-hint';
    hint.textContent = labels.pdfHint;
    shell.append(bar, stage, hint);
  }

  if (isImg) shell.append(bar, stage);
  overlay.append(shell);
  overlay.addEventListener('click', e => {
    if (e.target === overlay) closeFileViewer();
  });

  keyHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') closeFileViewer();
  };
  window.addEventListener('keydown', keyHandler);
  document.body.style.overflow = 'hidden';
  document.body.append(overlay);
  activeOverlay = overlay;
  closeBtn.focus();
}
