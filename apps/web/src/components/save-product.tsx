'use client';

import { useEffect, useState } from 'react';
import { track } from '../lib/analytics/client';
import { shopText as u } from '../lib/i18n-storefront';
import type { Locale } from '../lib/i18n';
import { currentSaved, loadSavedAccount, changeSaved } from '../lib/catalog/saved-account';
import { HeartIcon } from './storefront-icons';
import { notify } from '../lib/ui/notify';

export function SaveProduct({ id, name, locale = 'en', iconOnly = false }: {
  id: string;
  name: string;
  locale?: Locale;
  iconOnly?: boolean;
}) {
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    function update() {
      try { setSaved(currentSaved().includes(id)); } catch { /* Optional storage. */ }
    }
    update();
    void loadSavedAccount().then(update);
    window.addEventListener('almina-saved-change', update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener('almina-saved-change', update);
      window.removeEventListener('storage', update);
    };
  }, [id]);

  async function toggle() {
    try {
      await changeSaved(id, saved);
      if (!saved) track('product_saved');
    } catch {
      void notify(u(locale, 'Unable to update your saved list. Please try again.'));
    }
  }

  const label = locale === 'ar'
    ? saved ? `إزالة ${name} من المنتجات المحفوظة` : `حفظ ${name}`
    : saved ? `Remove ${name} from saved products` : `Save ${name}`;

  return <>
    <button
      type="button"
      aria-pressed={saved}
      aria-label={label}
      onClick={() => void toggle()}
      className={iconOnly
        ? 'save-heart grid size-11 place-items-center rounded-full border-0 bg-card p-0 text-ink hover:bg-action-soft'
        : 'save-heart flex min-h-11 items-center justify-center gap-2 rounded-xl border-0 bg-well px-3 py-2 text-sm font-medium'}
    >
      <HeartIcon aria-hidden="true" weight={saved ? 'fill' : 'regular'} className={iconOnly ? 'size-5' : 'size-4'} />
      {!iconOnly && u(locale, saved ? 'Saved' : 'Save for later')}
    </button>
  </>;
}
