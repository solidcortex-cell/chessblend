import { LocaleSwitcher } from '@weglot/translate-react/react';
import { apiLocales, sourceLocale } from '@weglot/translate-react/virtual/config';

export function LanguageSwitcher() {
  const apiCodes = Object.keys(apiLocales);
  if (apiCodes.length === 0) return null;

  return (
    <LocaleSwitcher
      locales={[sourceLocale, ...apiCodes].map((code) => ({
        code,
        label: new Intl.DisplayNames([code], { type: 'language' }).of(code) || code,
      }))}
    />
  );
}
