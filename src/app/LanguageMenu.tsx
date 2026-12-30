import type { ReactNode } from 'react';
import { Menu } from '../components/ui';
import { LANGUAGES, useLanguage } from '../i18n';

export function LanguageMenu({ up, trigger }: { up?: boolean; trigger: (props: { 'aria-expanded': boolean; onClick: () => void }) => ReactNode }) {
  const { language, setLanguage } = useLanguage();
  const items = LANGUAGES.map((item) => ({ label: item.label, checked: item.code === language, onSelect: () => setLanguage(item.code) }));
  return <Menu up={up} label="Language" items={items} trigger={trigger} />;
}
