import '../../app/(storefront)/styles/content.css';
import type { ReactNode } from 'react';
import type { Locale } from '../../lib/i18n';
import { businessContact } from '../../lib/policies';

export type PolicySection = { id: string; title: string; body: ReactNode };
/** One policy in one language. Both languages of a policy use the same section ids and links (tests/policy-pages.test.ts). */
export type PolicyContent = { title: string; intro: ReactNode; sections: PolicySection[]; actions: ReactNode };

/** A phone number and an email address keep their own left-to-right order inside an Arabic sentence. */
export function PhoneLink() { return <a href={`tel:${businessContact.telephone}`} dir="ltr" className="policy-code">{businessContact.telephone}</a>; }
export function EmailLink() { return <a href={`mailto:${businessContact.email}`} dir="ltr" className="policy-code">{businessContact.email}</a>; }

export function policyDate(locale: Locale, iso: string) {
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
}

/** The layout every store policy shares: title, date, a contents list, then the numbered-by-anchor sections. No client code. */
export function PolicyDocument({ locale, updated, content }: { locale: Locale; updated: string; content: PolicyContent }) {
  const ar = locale === 'ar';
  return <article className="policy-page">
    <header className="policy-head">
      <h1>{content.title}</h1>
      <p className="policy-updated">{ar ? 'آخر تحديث' : 'Last updated'} <time dateTime={updated}>{policyDate(locale, updated)}</time></p>
      <p className="policy-lead">{content.intro}</p>
    </header>
    <details className="policy-contents">
      <summary>{ar ? 'في هذه الصفحة' : 'On this page'}</summary>
      <nav aria-label={ar ? 'محتويات السياسة' : 'Policy contents'}><ol>{content.sections.map(section => <li key={section.id}><a href={`#${section.id}`}>{section.title}</a></li>)}</ol></nav>
    </details>
    <div className="policy-body">
      {content.sections.map(section => <section key={section.id} aria-labelledby={section.id}><h2 id={section.id}>{section.title}</h2>{section.body}</section>)}
      <div className="policy-actions">{content.actions}</div>
    </div>
  </article>;
}
