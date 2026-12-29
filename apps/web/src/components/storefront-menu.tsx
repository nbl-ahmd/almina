'use client';
import Link from './app-link';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Dialog, Popover } from 'radix-ui';
import { Bars3Icon, Squares2X2Icon, ChevronDownIcon, ChevronRightIcon, XMarkIcon } from './storefront-icons';
import { Button } from './ui/button';
import { LanguageSwitcher } from './language-switcher';
import { CategoryMegaMenu, type MegaMenu } from './category-mega-menu';
import { ServiceIcon, type ServiceIconName } from './service-icon';
import { t, type Locale } from '../lib/i18n';
export type MenuCategory={name:string;href:string};
export function StorefrontMenu({categories,locale='en',mobile=false,mega}:{categories:MenuCategory[];locale?:Locale;mobile?:boolean;/** Present once main categories exist: the desktop button opens the three-column category menu. */mega?:MegaMenu}) {
 const [open,setOpen]=useState(false),[value,setValue]=useState('');
 const [container,setContainer]=useState<HTMLElement|null>(null);
 const pathname=usePathname();
 useEffect(()=>{
  const media=window.matchMedia('(min-width:900px)');
  const change=()=>{setOpen(false);setValue('');};
  media.addEventListener('change',change);
  return()=>media.removeEventListener('change',change);
 },[]);
 const ar=locale==='ar';
 const collections=[{name:ar?'العناية بالبشرة':'Skincare essentials',href:'/collections/skin-essentials'}, {name:ar?'العناية بالأطفال':'Baby & family care',href:'/collections/baby-care'}, {name:ar?'العناية اليومية':'Everyday personal care',href:'/collections/daily-care'}, {name:ar?'٥٠ درهماً وأقل':'AED 50 & under',href:'/collections/under-50'}];
 function menuLink(name:string,href:string){return <Link key={href} href={href} aria-current={pathname===href?'page':undefined} onClick={()=>{setOpen(false);setValue('');}} className="flex min-h-11 items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"><span>{name}</span><ChevronRightIcon className="size-3.5 shrink-0 text-muted rtl:rotate-180" /></Link>;}
 const content=<div className="grid gap-6 md:grid-cols-2 lg:grid-cols-[1.3fr_1fr_0.9fr] md:gap-8">
  <div><h2 className="mb-2 px-3 text-base font-semibold">{ar?'تسوق حسب الفئة':'Shop by category'}</h2><div className="grid grid-cols-2 gap-x-2">{categories.slice(0,12).map(category=>menuLink(category.name,category.href))}</div>{menuLink(t(locale,'linkCategories'),'/categories')}</div>
  <div><h2 className="mb-2 px-3 text-base font-semibold">{ar?'العناية لكل يوم':'Care for every day'}</h2>{collections.map(item=>menuLink(item.name,item.href))}{menuLink(t(locale,'linkShopBrands'),'/brands')}</div>
  <div className="rounded-xl p-4 md:hidden lg:block"><h2 className="mb-2 text-lg font-semibold">{ar?'قريبون منك':'Your local care team'}</h2><p className="mb-3 text-sm leading-6">{ar?'تواصل معنا للاستفسار عن المنتجات والتوصيل والطلبات.':'Questions about a product or your order? We’re here to help.'}</p>{menuLink(t(locale,'linkContact'),'/contact')}{menuLink(t(locale,'linkGuides'),'/health-guides')}{menuLink(t(locale,'linkOffers'),'/offers')}</div>
 </div>;
 const tile=(icon:ServiceIconName,name:string,href:string)=><Link key={href} href={href} aria-current={pathname===href?'page':undefined} onClick={()=>setOpen(false)}><ServiceIcon name={icon} /><span>{name}</span></Link>;
 // The phone drawer: four places as small vectors, then the departments, then the shorter collections as chips.
 const drawer=<>
  <div className="menu-tiles">{tile('offer',t(locale,'linkOffers'),'/offers')}{tile('saved',ar?'المحفوظات':'Saved','/saved')}{tile('orders',ar?'طلباتي':'My orders','/account/orders')}{tile('help',t(locale,'linkContact'),'/contact')}</div>
  <h2>{ar?'تسوق حسب الفئة':'Shop by category'}</h2>
  <div className="menu-rows">{categories.slice(0,12).map(category=>menuLink(category.name,category.href))}{menuLink(ar?'جميع الفئات':'All categories','/categories')}{menuLink(t(locale,'linkAllProducts'),'/products')}</div>
  <h2>{ar?'العناية لكل يوم':'Care for every day'}</h2>
  <div className="menu-chips">{[...collections,{name:t(locale,'linkShopBrands'),href:'/brands'},{name:t(locale,'linkGuides'),href:'/health-guides'}].map(item=><Link key={item.href} className="qc-chip" href={item.href} onClick={()=>setOpen(false)}>{item.name}</Link>)}</div>
 </>;
 if(mobile)return <div className="contents" ref={setContainer}><Dialog.Root open={open} onOpenChange={setOpen}><Dialog.Trigger asChild><Button variant="ghost" size="icon" aria-label={ar?'افتح قائمة التسوق':'Open shopping menu'} className="min-[900px]:hidden"><Bars3Icon className="size-5" /></Button></Dialog.Trigger><Dialog.Portal container={container}><Dialog.Overlay className="menu-scrim fixed inset-0 z-50" /><Dialog.Content dir={ar?'rtl':'ltr'} className="storefront-menu-sheet fixed inset-y-0 start-0 z-[60] flex w-[min(92vw,420px)] flex-col bg-white  outline-none"><div className="flex items-center justify-between p-4"><Dialog.Title className="m-0 text-xl font-semibold">{ar?'تسوق من صيدلية الميناء':'Explore Al Mina'}</Dialog.Title><Dialog.Close asChild><Button variant="outline" size="icon" aria-label={ar?'أغلق قائمة التسوق':'Close shopping menu'}><XMarkIcon /></Button></Dialog.Close></div><Dialog.Description className="sr-only">{ar?'الفئات والمجموعات وخدمات الصيدلية':'Browse departments, care collections and pharmacy services.'}</Dialog.Description><nav aria-label={ar?'قائمة التسوق':'Shopping menu'} className="flex-1 overflow-y-auto overscroll-contain p-4">{drawer}</nav><div className="flex items-center justify-between gap-3 p-4">{menuLink(t(locale,'linkAccount'),'/account')}<LanguageSwitcher locale={locale} label={t(locale,'language')} /></div></Dialog.Content></Dialog.Portal></Dialog.Root></div>;
 return <nav ref={setContainer} className="relative z-40 min-w-0 flex-1" aria-label={t(locale,'shopNavigationAria')} dir={ar?'rtl':'ltr'}><div className="flex items-center gap-1">{mega?<CategoryMegaMenu menu={mega} locale={locale} container={container}/>:<Popover.Root open={value==='categories'} onOpenChange={next=>setValue(next?'categories':'')}><Popover.Trigger asChild><Button variant="ghost" className="min-h-12 px-4"><Squares2X2Icon />{ar?'جميع الفئات':'All categories'}<ChevronDownIcon className="transition-transform duration-150 motion-reduce:transition-none [[data-state=open]>&]:rotate-180" /></Button></Popover.Trigger><Popover.Portal container={container}><Popover.Content side="bottom" align="start" sideOffset={1} collisionPadding={16} aria-label={ar?'تصفح الفئات والمجموعات':'Browse categories and collections'} className="storefront-mega-panel z-40 w-[min(1000px,calc(100vw-48px))] rounded-b-2xl border bg-white p-6  outline-none lg:p-7">{content}</Popover.Content></Popover.Portal></Popover.Root>}{[{name:ar?'العناية اليومية':'Everyday care',href:'/collections/daily-care'},{name:t(locale,'navOffers'),href:'/offers'},{name:t(locale,'linkShopBrands'),href:'/brands'},{name:t(locale,'linkGuides'),href:'/health-guides'}].map(item=><Link key={item.href} href={item.href} aria-current={pathname===item.href?'page':undefined} onClick={()=>setValue('')} className="nav-link group inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium aria-[current=page]:font-semibold">{item.name}</Link>)}</div></nav>;
}
