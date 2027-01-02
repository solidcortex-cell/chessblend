import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LANGUAGES, useLanguage, type Language } from '../i18n';

const FLAG_ART: Record<Language, ReactNode> = {
  en: (
    <>
      <rect width="22" height="16" rx="2" fill="#012169" />
      <path d="M0 0l22 16M22 0L0 16" stroke="#fff" strokeWidth="3" />
      <path d="M0 0l22 16M22 0L0 16" stroke="#c8102e" strokeWidth="1.2" />
      <path d="M11 0v16M0 8h22" stroke="#fff" strokeWidth="4.5" />
      <path d="M11 0v16M0 8h22" stroke="#c8102e" strokeWidth="2.5" />
    </>
  ),
  ar: (
    <>
      <rect width="22" height="16" rx="2" fill="#006c35" />
      <path d="M5 6.2h12M7 9h8" stroke="#fff" strokeWidth="1.25" strokeLinecap="round" />
      <path d="M4.5 12.2h11.5M14.5 12.2l2.2-1v2" stroke="#fff" strokeWidth="1.1" strokeLinecap="round" />
    </>
  ),
  es: (
    <>
      <rect width="22" height="16" rx="2" fill="#aa151b" />
      <rect y="4" width="22" height="8" fill="#f1bf00" />
    </>
  ),
  it: (
    <>
      <rect width="22" height="16" rx="2" fill="#fff" />
      <rect width="7.33" height="16" rx="2" fill="#009246" />
      <rect x="14.67" width="7.33" height="16" rx="2" fill="#ce2b37" />
    </>
  ),
  de: (
    <>
      <rect width="22" height="16" rx="2" fill="#000" />
      <rect y="5.33" width="22" height="5.33" fill="#dd0000" />
      <rect y="10.67" width="22" height="5.33" rx="2" fill="#ffce00" />
    </>
  ),
  fr: (
    <>
      <rect width="22" height="16" rx="2" fill="#fff" />
      <rect width="7.33" height="16" rx="2" fill="#0055a4" />
      <rect x="14.67" width="7.33" height="16" rx="2" fill="#ef4135" />
    </>
  ),
  hu: (
    <>
      <rect width="22" height="16" rx="2" fill="#fff" />
      <rect width="22" height="5.33" rx="2" fill="#ce2939" />
      <rect y="10.67" width="22" height="5.33" rx="2" fill="#477050" />
    </>
  ),
  id: (
    <>
      <rect width="22" height="16" rx="2" fill="#fff" />
      <rect width="22" height="8" rx="2" fill="#ce1126" />
    </>
  ),
  my: (
    <>
      <rect width="22" height="16" rx="2" fill="#fecb00" />
      <rect y="5.33" width="22" height="5.34" fill="#34b233" />
      <rect y="10.67" width="22" height="5.33" rx="2" fill="#ea2839" />
      <polygon points="11,3.8 12.03,6.58 14.99,6.7 12.66,8.54 13.47,11.4 11,9.75 8.53,11.4 9.34,8.54 7.01,6.7 9.97,6.58" fill="#fff" />
    </>
  ),
  hi: (
    <>
      <rect width="22" height="16" rx="2" fill="#fff" />
      <path d="M2 0H20Q22 0 22 2V5.34H0V2Q0 0 2 0Z" fill="#ff9933" />
      <path d="M0 10.66H22V14Q22 16 20 16H2Q0 16 0 14Z" fill="#138808" />
      <g stroke="#000080" strokeWidth="0.28">
        <circle cx="11" cy="8" r="2.1" fill="none" strokeWidth="0.38" />
        <circle cx="11" cy="8" r="0.3" fill="#000080" stroke="none" />
        {Array.from({ length: 24 }, (_, index) => (
          <line key={index} x1="11" y1="5.9" x2="11" y2="10.1" transform={`rotate(${index * 15} 11 8)`} />
        ))}
      </g>
    </>
  ),
};

function Flag({ code }: { code: Language }) {
  return (
    <svg viewBox="0 0 22 16" aria-hidden="true">
      {FLAG_ART[code]}
    </svg>
  );
}

export function LanguageSwitcher() {
  const { language, setLanguage } = useLanguage();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const current = LANGUAGES.find((item) => item.code === language);

  return (
    <div
      ref={rootRef}
      className={`language-switcher${open ? ' is-open' : ''}`}
      role="group"
      aria-label="Language"
      translate="no"
      dir="ltr"
      onMouseLeave={() => setOpen(false)}
    >
      <button
        ref={triggerRef}
        type="button"
        className="language-trigger"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Language: ${current?.label ?? language}`}
        title={current?.label ?? language}
        onClick={() => setOpen((value) => !value)}
      >
        <Flag code={language} />
      </button>
      <div className="language-menu">
        <div className="language-menu-panel">
          {LANGUAGES.map((item) => (
            <button
              key={item.code}
              type="button"
              className={`language-flag ${language === item.code ? 'is-active' : ''}`}
              onClick={() => {
                setLanguage(item.code);
                setOpen(false);
              }}
              title={item.label}
              aria-label={item.label}
              aria-pressed={language === item.code}
            >
              <Flag code={item.code} />
              <span>{item.code.toUpperCase()}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
