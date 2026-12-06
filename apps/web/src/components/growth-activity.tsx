'use client';
import {useEffect,useRef,type ReactNode} from 'react';
import {recordCommerceEvent} from '../lib/telemetry/browser';
import type {ProductSignal} from '../lib/analytics/policy';
export function GrowthActivity({kind,term,matched=false,campaign,product,children}:{kind:'search'|'product'|'campaign';term?:string|undefined;matched?:boolean;campaign?:string|undefined;product?:ProductSignal|undefined;children?:ReactNode}){
 const sent=useRef(false);
 useEffect(()=>{const timer=setTimeout(()=>{if(sent.current)return;sent.current=true;if(kind==='search'){recordCommerceEvent('search_performed',undefined,{search_term:term});if(matched)recordCommerceEvent('search_matched');}else if(kind==='product')recordCommerceEvent('product_viewed',undefined,product);else if(campaign)recordCommerceEvent('campaign_viewed',campaign);},0);return()=>clearTimeout(timer);},[kind,term,matched,campaign,product]);
 return children?<div onClick={event=>{if(kind==='campaign'&&campaign&&event.target instanceof Element&&event.target.closest('a,button'))recordCommerceEvent('campaign_clicked',campaign);}}>{children}</div>:null;
}
