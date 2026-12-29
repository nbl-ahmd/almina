import type { ReactNode } from 'react';
import { ReadMore } from './read-more';
import type { Locale } from '../lib/i18n';

/** A page's title and opening text. With a `locale`, a long text is cut to two lines on phones so products start higher. */
export function StorefrontIntro({ title, description, children, locale }: {
  title: string;
  description: string;
  children?: ReactNode;
  locale?: Locale;
}) {
  const text = <p>{description}</p>;
  return <header className="storefront-intro"><h1>{title}</h1>{locale && description.length > 150 ? <ReadMore intro locale={locale} about={title}>{text}</ReadMore> : text}{children}</header>;
}
