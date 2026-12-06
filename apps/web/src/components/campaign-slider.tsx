"use client";
import { shopText as u } from '../lib/i18n-storefront';
import type { Locale } from '../lib/i18n';
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/** Scroll-snap carousel. With `autoplayMs` it advances on its own and loops, and it stands still while the shopper is
 *  hovering, focused or touching it, while the tab or the slider is out of view, and for people who ask for reduced motion.
 *  A visible pause button covers WCAG 2.2.2. */
export function CampaignSlider({children,locale='en',label="Product highlights",controlLabel="highlight",autoplayMs=0}:{children:ReactNode[];locale?:Locale;label?:string;controlLabel?:string;autoplayMs?:number}) {
  const count=children.length;
  const [active,setActive]=useState(0);
  const [playing,setPlaying]=useState(true);
  const [tick,setTick]=useState(0);
  const root=useRef<HTMLDivElement>(null);
  const track=useRef<HTMLDivElement>(null);
  const activeRef=useRef(0);
  const hold=useRef({pointer:false,focus:false,touch:false,visible:true});
  const frame=useRef(0);
  const auto=autoplayMs>0&&count>1;

  const move=useCallback((index:number,smooth=true)=>{
    const node=track.current;
    const target=node?.children[Math.max(0,Math.min(count-1,index))];
    if(!node||!target)return;
    // scrollTo on the track only: scrollIntoView would also drag the page when the slider is part-way off screen.
    const left=node.scrollLeft+target.getBoundingClientRect().left-node.getBoundingClientRect().left;
    node.scrollTo({left,behavior:smooth&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'instant'});
  },[count]);

  // One layout read per animation frame, not one per scroll event.
  function sync(){
    if(frame.current)return;
    frame.current=requestAnimationFrame(()=>{
      frame.current=0;
      const node=track.current;if(!node)return;
      const edge=node.getBoundingClientRect();
      let best=0,bestDistance=Infinity;
      for(let i=0;i<node.children.length;i++){
        const rect=node.children[i]!.getBoundingClientRect();
        const distance=Math.abs(locale==='ar'?rect.right-edge.right:rect.left-edge.left);
        if(distance<bestDistance){bestDistance=distance;best=i;}
      }
      activeRef.current=best;setActive(best);
    });
  }
  useEffect(()=>()=>{if(frame.current)cancelAnimationFrame(frame.current);},[]);

  useEffect(()=>{
    const node=root.current;
    if(!auto||!node||typeof IntersectionObserver==='undefined')return;
    const observer=new IntersectionObserver(([entry])=>{hold.current.visible=entry?.isIntersecting??true;},{threshold:.4});
    observer.observe(node);
    return()=>observer.disconnect();
  },[auto]);

  // `tick` re-arms the wait after a held tick; `active` re-arms it after any slide change, manual or automatic.
  useEffect(()=>{
    if(!auto||!playing||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const timer=setTimeout(()=>{
      const h=hold.current;
      if(document.hidden||h.pointer||h.focus||h.touch||!h.visible){setTick(value=>value+1);return;}
      move((activeRef.current+1)%count);
    },autoplayMs);
    return()=>clearTimeout(timer);
  },[auto,playing,autoplayMs,count,active,tick,move]);

  useEffect(()=>{
    if(!auto||!playing)return;
    const resume=()=>setTick(value=>value+1);
    document.addEventListener('visibilitychange',resume);
    return()=>document.removeEventListener('visibilitychange',resume);
  },[auto,playing]);

  const release=(key:'pointer'|'focus'|'touch')=>{hold.current[key]=false;setTick(value=>value+1);};
  return <div ref={root} className="campaign-carousel" role="region" aria-roledescription={u(locale,'carousel')} aria-label={label}
    onPointerEnter={event=>{if(event.pointerType==='mouse')hold.current.pointer=true;}} onPointerLeave={event=>{if(event.pointerType==='mouse')release('pointer');}}
    onTouchStart={()=>{hold.current.touch=true;}} onTouchEnd={()=>release('touch')} onTouchCancel={()=>release('touch')}
    onFocus={()=>{hold.current.focus=true;}} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))release('focus');}}>
    <div ref={track} className="campaign-track" tabIndex={count>1?0:undefined} aria-label={label} aria-live={auto&&playing?'off':'polite'} onScroll={sync} onKeyDown={event=>{
      if(event.target!==event.currentTarget)return;
      if(event.key==='ArrowRight'||event.key==='ArrowLeft'){event.preventDefault();move(active+(event.key==='ArrowRight'?(locale==='ar'?-1:1):(locale==='ar'?1:-1)));}
      if(event.key==='Home'){event.preventDefault();move(0);}if(event.key==='End'){event.preventDefault();move(count-1);}
    }}>
      {children.map((child,index)=><div key={index} className="campaign-frame" role="group" aria-roledescription={u(locale,'slide')} aria-label={locale==='en'?`${index+1} of ${count}`:`${index+1} من ${count}`}>{child}</div>)}
    </div>
    {count > 1 && (
      <div className="campaign-pagination flex flex-wrap items-center justify-center">
        {auto ? <button type="button" className="grid size-11 min-h-11 shrink-0 place-items-center rounded-lg border-0 bg-transparent p-0 text-ink" aria-label={u(locale,playing?'Pause slideshow':'Play slideshow')} aria-pressed={!playing} onClick={()=>setPlaying(value=>!value)}>
          <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5 fill-current">{playing?<path d="M4 2h3v12H4zM9 2h3v12H9z"/>:<path d="M4 2l10 6-10 6z"/>}</svg>
        </button> : null}
        <div role="group" aria-label={u(locale, 'Choose highlight')} className="flex flex-wrap justify-center">
        {children.map((_, index) => (
          <button
            key={index}
            data-slot="carousel-indicator"
            type="button"
            className="group grid size-11 min-h-11 shrink-0 place-items-center rounded-lg border-0 bg-transparent p-0"
            aria-label={locale === 'en' ? `Show ${controlLabel} ${index + 1}` : `عرض ${u(locale, controlLabel)} ${index + 1}`}
            aria-pressed={active === index}
            onClick={() => move(index)}
          >
            <span aria-hidden="true" className="h-1 w-2 rounded-full bg-control-border group-hover:bg-teal group-aria-pressed:w-5 group-aria-pressed:bg-teal" />
          </button>
        ))}
        </div>
      </div>
    )}
  </div>;
}
