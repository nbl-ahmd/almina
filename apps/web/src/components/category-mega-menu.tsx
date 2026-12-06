'use client';
import { useEffect, useRef, useState } from 'react';
import { Popover } from 'radix-ui';
import Link from './app-link';
import { Button } from './ui/button';
import { ProductImage } from './product-image';
import { ChevronDownIcon, ChevronRightIcon, Squares2X2Icon } from './storefront-icons';
import { categoryMenuPath, type CategoryMenuData, type MenuEntry } from '../lib/catalog/category-menu';
import type { Locale } from '../lib/i18n';

export type MegaMenu = { mains: { id: string; name: string; href: string }[]; cloudName?: string | undefined };

/** Desktop "Shop by category": main categories, the sections of the one pointed at, and that section's subcategories.
 *  Every entry is a link, so pointer, keyboard and touch all reach the same places. */
export function CategoryMegaMenu({ menu, locale, container }: { menu: MegaMenu; locale: Locale; container: HTMLElement | null }) {
  const ar = locale === 'ar', text = (en: string, arabic: string) => ar ? arabic : en;
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<{ locale: Locale; data: CategoryMenuData } | null>(null);
  const [failed, setFailed] = useState(false);
  const [pointed, setPointed] = useState({ main: '', section: '' });
  const request = useRef(false);
  const intent = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(intent.current), []);
  const data = loaded?.locale === locale ? loaded.data : null;
  function load() {
    if (data || request.current) return;
    request.current = true; setFailed(false);
    fetch(categoryMenuPath(locale), { headers: { Accept: 'application/json' } })
      .then(async response => { if (!response.ok) throw new Error('unavailable'); setLoaded({ locale, data: await response.json() as CategoryMenuData }); })
      .catch(() => setFailed(true))
      .finally(() => { request.current = false; });
  }
  // A short pause, so crossing the list on the way to the next column does not switch it.
  function point(next: { main: string; section: string }, now = false) {
    window.clearTimeout(intent.current);
    if (now) setPointed(next); else intent.current = window.setTimeout(() => setPointed(next), 90);
  }
  const mainId = menu.mains.some(item => item.id === pointed.main) ? pointed.main : menu.mains[0]?.id ?? '';
  const main = menu.mains.find(item => item.id === mainId);
  const sections = data?.mains.find(item => item.id === mainId)?.sections ?? [];
  const section = sections.find(item => item.id === pointed.section) ?? sections[0];
  const close = () => setOpen(false);
  const tile = (entry: MenuEntry, label = entry.name) => <li key={entry.href + label}>
    <Link href={entry.href} onClick={close} className="mega-tile">
      <span className="mega-tile-media" aria-hidden="true">{entry.picture ? <ProductImage src={entry.picture} cloudName={menu.cloudName} alt="" width={48} height={48} sizes="48px" /> : <Squares2X2Icon />}</span>
      <span>{label}</span>
    </Link>
  </li>;
  return <Popover.Root open={open} onOpenChange={next => { setOpen(next); if (next) load(); else window.clearTimeout(intent.current); }}>
    <Popover.Trigger asChild><Button variant="ghost" className="min-h-12 rounded-full px-4" onPointerEnter={load} onFocus={load}><Squares2X2Icon />{text('Shop by category', 'تسوق حسب الفئة')}<ChevronDownIcon className="transition-transform duration-150 motion-reduce:transition-none [[data-state=open]>&]:rotate-180" /></Button></Popover.Trigger>
    <Popover.Portal container={container}>
      <Popover.Content side="bottom" align="start" sideOffset={1} collisionPadding={16} dir={ar ? 'rtl' : 'ltr'} aria-label={text('Shop by category', 'تسوق حسب الفئة')} className="storefront-mega-panel mega-menu z-40">
        <ul className="mega-column mega-mains" aria-label={text('Main categories', 'الفئات الرئيسية')}>
          {menu.mains.map(item => <li key={item.id}><Link href={item.href} onClick={close} className="mega-link" data-active={item.id === mainId || undefined}
            onPointerEnter={() => point({ main: item.id, section: '' })} onPointerLeave={() => window.clearTimeout(intent.current)} onFocus={() => point({ main: item.id, section: '' }, true)}>
            <span>{item.name}</span><ChevronRightIcon aria-hidden="true" className="rtl:rotate-180" /></Link></li>)}
          <li><Link href="/categories" onClick={close} className="mega-link mega-link-all">{text('All categories', 'كل الفئات')}</Link></li>
        </ul>
        {sections.length ? <ul className="mega-column mega-sections" aria-label={text(`Sections in ${main?.name}`, `الأقسام في ${main?.name}`)}>
          {sections.map(item => <li key={item.id}><Link href={item.href} onClick={close} className="mega-link" data-active={item.id === section?.id || undefined}
            onPointerEnter={() => point({ main: mainId, section: item.id })} onPointerLeave={() => window.clearTimeout(intent.current)} onFocus={() => point({ main: mainId, section: item.id }, true)}>
            <span>{item.name}</span><ChevronRightIcon aria-hidden="true" className="rtl:rotate-180" /></Link></li>)}
        </ul> : <div className="mega-column mega-sections" />}
        <div className="mega-column mega-detail">
          {main ? <Link href={main.href} onClick={close} className="mega-view-all">{text(`View all ${main.name} products`, `عرض كل منتجات ${main.name}`)}<ChevronRightIcon aria-hidden="true" className="rtl:rotate-180" /></Link> : null}
          {section ? <ul className="mega-tiles" aria-label={section.name}>
            {tile(section, text(`All ${section.name}`, `كل ${section.name}`))}
            {section.subcategories.map(item => tile(item))}
          </ul> : <p role="status" className="mega-note">{failed ? text('Categories could not be loaded. Choose a category on the left or open all categories.', 'تعذر تحميل الفئات. اختر فئة من القائمة أو افتح كل الفئات.')
            : data ? text('Products are being added to this category.', 'تتم إضافة المنتجات إلى هذه الفئة.') : text('Loading categories…', 'جارٍ تحميل الفئات…')}</p>}
        </div>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
