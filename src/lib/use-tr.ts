import { useI18n } from '@/lib/i18n';

/** Inline English/Bangla text: Bangla shows only when the app language is Bangla; every other language shows English. */
export function useTr() {
  const { lang } = useI18n();
  return (en: string, bn: string) => (lang === 'bn' ? bn : en);
}
export const useIsBn = () => useI18n().lang === 'bn';
