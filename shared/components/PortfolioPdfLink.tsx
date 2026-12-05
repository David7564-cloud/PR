import { useI18n } from '@shared/i18n/I18nProvider';

export function PortfolioPdfLink({ compact=false }: { compact?:boolean }) {
  const { lang,t }=useI18n();
  const file=lang==='en'?'portfolio-en.pdf':'portfolio-ko.pdf';
  return <a className={compact?'chip portfolio-pdf-link':'btn btn-ghost portfolio-pdf-link'} data-testid={compact?'portfolio-pdf-header':'portfolio-pdf-home'}
    href={'./'+file} download={'David-Portfolio-'+lang.toUpperCase()+'.pdf'} aria-label={t('common.pdfDownload')}>
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>
    <span>{compact?'PDF':t('common.pdfDownload')}</span>
  </a>;
}
