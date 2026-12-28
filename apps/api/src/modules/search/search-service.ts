import { randomUUID } from 'node:crypto';
import type { Document } from 'mongodb';
import {publicSearchProduct} from './serialization.js';
import type { SearchInput,SearchResponse,SearchSynonym,SearchRule,SearchSuggestions } from '@almina/contracts/search';
import { normalizeSearch,exactIdentifier,wordsInsideCode } from './query-normalizer.js';
import { queryIntent,relaxationQueries } from './query-intent.js';
import { expandSynonyms } from './synonyms.js';
import { searchExpansions,compoundWords } from './query-variants.js';
import { correctSpelling,medicinesNamed } from './spelling.js';
import { translateArabic } from './arabic.js';
import { emptyVocabulary,type Vocabulary } from './vocabulary.js';
import { rankCandidates } from './ranking.js';
import { currentPrice,semanticAllowed } from './policy.js';
import { groupedSuggestions,emptySuggestions,productLink } from './atlas-provider.js';
import { semanticHash } from './enrichment.js';
import type { SearchProvider,Candidate,SearchExecution,SearchDiagnostic } from './search-types.js';
export type SearchConfiguration={synonyms:SearchSynonym[];rules:SearchRule[];brands:string[];navigation?:{name:string;match:string;locale:string;kind:string;href:string;categoryId?:string;sourceId?:string}[]};
export {publicSearchProduct} from './serialization.js';
export function facets(candidates:Candidate[]):SearchResponse['facets']{
 const products=candidates.map(c=>c.product),counts=(pick:(p:Document)=>unknown)=>{const values=new Map<string,number>();for(const p of products){const raw=pick(p);for(const value of new Set(Array.isArray(raw)?raw:[raw])){if(typeof value==='string'&&value)values.set(value,(values.get(value)??0)+1);}}return [...values].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,20).map(([value,count])=>({value,count}));};
 const prices=products.map(currentPrice).filter(Number.isFinite);
 return {scope:'bounded-relevant-candidates',categories:counts(p=>p.category?.name),brands:counts(p=>p.brand??p.familyBrand),forms:counts(p=>p.productForm),sizes:counts(p=>p.packLabel),
 audiences:counts(p=>p.searchDocument?.audience),bodyAreas:counts(p=>p.searchDocument?.bodyArea),concerns:counts(p=>p.searchDocument?.concerns),features:counts(p=>p.searchDocument?.features),inStock:products.filter(p=>p.stock>0).length,price:prices.length?{min:Math.min(...prices),max:Math.max(...prices)}:null};
}
const compounds=compoundWords.flatMap(([first,second])=>[first,second,first+second]);
/** `partial`: an Arabic word was not understood and is missing from `query`, so results are related at best, never a match. */
type Rewrite={query:string;unknown:string[];partial:boolean};
export class SearchService{
 constructor(private provider:SearchProvider,private configuration:()=>Promise<SearchConfiguration>,private observe:(measurement:SearchDiagnostic)=>void=()=>{},private vocabulary:()=>Promise<Vocabulary>=async()=>emptyVocabulary){}
 /** What the shopper most likely meant, in the shop's own words: Arabic translated, then spelling corrected. `query` equals the
 *  typed text when there is nothing better to offer. */
 private async rewrite(typed:string,config:SearchConfiguration,typing=false):Promise<Rewrite>{
 const translated=translateArabic(typed),start=translated?.text??typed;
 const vocabulary=await this.vocabulary().catch(()=>emptyVocabulary);
 const also=new Set([...compounds,...config.synonyms.filter(entry=>entry.enabled).flatMap(entry=>[...entry.inputs,...entry.outputs]).flatMap(phrase=>normalizeSearch(phrase).split(' '))]);
 const spelled=correctSpelling(start,vocabulary,{typing,also});
 return {query:spelled.text.slice(0,80),unknown:spelled.unknown,partial:Boolean(translated?.unknown.length)};
 }
 /** The text names a medicine the shop does not list. Typo matching would answer with a product whose name only looks similar
 *  (Betaserc, Betasept), so only the words as typed and their synonyms may match. */
 private async unlistedMedicine(text:string,typing=false):Promise<boolean>{
 const named=medicinesNamed(normalizeSearch(text),typing);if(!named.length)return false;
 const {words}=await this.vocabulary().catch(()=>emptyVocabulary);return named.some(name=>!words.has(name));
 }
 async search(input:SearchInput):Promise<SearchExecution>{
 const started=performance.now(),deadline=Date.now()+4500,searchId=randomUUID(),normalizedQuery=normalizeSearch(input.q),config=await this.configuration();
 const typed=queryIntent(input,config.brands),{text}=typed;let {intent}=typed;const expansions=input.literal?[]:[...new Set([...(text&&text!==normalizedQuery?searchExpansions(text,config.synonyms,input.locale):[]),...searchExpansions(input.q,config.synonyms,input.locale)])].slice(0,10);
 const expandedKinds=[...new Set(expansions.map(q=>queryIntent({q},config.brands).intent.productKind).filter((kind):kind is string=>Boolean(kind)))];
 if(!intent.productKind&&expandedKinds.length===1)intent.productKind=expandedKinds[0];
 const rules=config.rules.filter(rule=>rule.enabled&&normalizeSearch(rule.query)===normalizedQuery&&(!rule.startsAt||rule.startsAt<=new Date().toISOString())&&(!rule.endsAt||rule.endsAt>new Date().toISOString()));
 const categoryIntent=(config.navigation??[]).find(n=>n.kind==='category'&&n.categoryId&&n.match===normalizedQuery);if(categoryIntent){intent.category=categoryIntent.categoryId;intent.categoryName=categoryIntent.name;}
 const parseMs=performance.now()-started,lexicalStarted=performance.now();
 let lexical:Candidate[]=[],semantic:Candidate[]=[],relaxed=false,interpretedQuery=text,unavailable=false,corrected:string|null=null,related=expansions;
 try{
 const exactWords=await this.unlistedMedicine(input.q);
 lexical=await this.provider.search({input,text,intent,expansions,exactWords,deadline});
 // Nothing, or only loose spelling matches: work out what was meant and search that too. Runs after the typed words, so a query
 // that already works is never second-guessed.
 let wanted=input,wantedText=text,wantedIntent=intent,unknown:string[]=[];
 const typedWords=intent.identifier?lexical.length?undefined:wordsInsideCode(input.q):text;
 if(!input.literal&&typedWords&&lexical.every(c=>c.tier>=6)){
 const rewritten=await this.rewrite(typedWords,config);unknown=rewritten.unknown;
 if(rewritten.query&&rewritten.query!==text){
 wanted={...input,q:rewritten.query};const read=queryIntent(wanted,config.brands);
 // Prices, stock and offers are read from the typed words, which the rewritten text no longer contains.
 wantedText=read.text;wantedIntent={...intent,...read.intent,identifier:undefined,concerns:[...new Set([...intent.concerns,...read.intent.concerns])]};
 const meantExpansions=searchExpansions(wantedText,config.synonyms,input.locale);
 try{let found=await this.provider.search({input:wanted,text:wantedText,intent:wantedIntent,expansions:meantExpansions,relaxed:rewritten.partial,exactWords,deadline});
 // The word left out may be a medicine, so the same rule as relaxation applies.
 if(rewritten.partial)found=found.filter(c=>semanticAllowed(c.product));
 if(found.length){const seen=new Set(found.map(c=>String(c.product._id)));lexical=[...found,...lexical.filter(c=>!seen.has(String(c.product._id)))].map((c,index)=>({...c,lexicalRank:index+1}));
 interpretedQuery=wantedText;intent=wantedIntent;related=meantExpansions;if(rewritten.partial)relaxed=true;else corrected=wantedText;}
 }catch(error){/* Loose matches for the typed words are still worth showing. */if(!lexical.length)throw error;}
 }}
 if(!lexical.length&&!input.literal&&!wantedIntent.identifier){for(const relaxedQuery of relaxationQueries(wantedText,wantedIntent,unknown)){
 const candidates=await this.provider.search({input:wanted,text:relaxedQuery,intent:wantedIntent,expansions:searchExpansions(relaxedQuery,config.synonyms,input.locale),relaxed:true,exactWords,deadline});
 // Relaxation must not invent medication substitution. Only reviewed general-sale products qualify.
 lexical=candidates.filter(c=>semanticAllowed(c.product));if(lexical.length){relaxed=true;interpretedQuery=relaxedQuery;intent=wantedIntent;break;}}
 }
 }catch{unavailable=true;if(intent.identifier&&this.provider.exactFallback){try{lexical=(await this.provider.exactFallback(input)).map((product,index)=>({product,tier:0,lexicalRank:index+1,matchedFields:['identifier-fallback']}));}catch{/* No broad fallback scan. */}}}
 const lexicalMs=performance.now()-lexicalStarted,vectorStarted=performance.now();
 if(!unavailable&&!input.literal&&!intent.identifier&&(!intent.brand||!lexical.some(c=>c.tier<=2))&&(lexical.length<5||lexical.every(c=>c.tier>=5))){try{semantic=await this.provider.semanticSearch({input,text,intent,expansions,deadline});}catch{/* Lexical remains useful during vector outages. */}}
 const vectorMs=performance.now()-vectorStarted,fusionStarted=performance.now();
 const sort=input.sort==='relevance'&&intent.priceIntent==='low'?'relevance-cheap':input.sort;
 const ranked=rankCandidates(lexical,semantic,rules,sort,input.groupFamilies).filter(c=>publicSearchProduct(c.product)!==null),offset=input.offset??(input.page-1)*input.limit,page=ranked.slice(offset,offset+input.limit);
 const suggestions=groupedSuggestions(ranked.map(c=>c.product),corrected??normalizedQuery);
 const navigation=(config.navigation??[]).filter(n=>(n.locale==='both'||n.locale===input.locale)&&n.match.includes(normalizedQuery));
 for(const n of navigation){if(n.kind==='brand'||n.kind==='category'){const group=n.kind==='brand'?suggestions.brands:suggestions.categories;const found=group.find(b=>normalizeSearch(b.name)===n.match);if(found)found.href=n.href;else if(group.length<3)group.push({name:n.name,href:n.href});}}
 const brandCandidate=lexical[0]?.product.brand||lexical[0]?.product.familyBrand;
 const correction=corrected??(!input.literal&&normalizedQuery.split(' ').length===1&&lexical[0]?.tier===6&&lexical[0].matchedFields.some(field=>field==='brand'||field==='familyBrand')&&typeof brandCandidate==='string'?brandCandidate as string:null);
 const collections=[...navigation.filter(n=>n.kind!=='brand'&&n.kind!=='category').map(n=>({name:n.name,href:n.href})),...rules.filter(r=>r.type==='navigation'&&r.href&&r.name).map(r=>({name:r.name!,href:r.href!}))];
 if(intent.offers)collections.push({name:input.locale==='ar'?'العروض':'Offers',href:'/offers'});
 if(intent.maxPrice===50)collections.push({name:input.locale==='ar'?'٥٠ درهماً وأقل':'AED 50 & under',href:'/collections/under-50'});
 const exactUnavailable=ranked.find(c=>c.tier<=1&&c.product.stock<=0);
 let alternatives=exactUnavailable&&semanticAllowed(exactUnavailable.product)?ranked.filter(c=>c.product.stock>0&&semanticAllowed(c.product)&&String(c.product.category?._id)===String(exactUnavailable.product.category?._id)&&c.product.productForm===exactUnavailable.product.productForm).slice(0,6).map(c=>({name:String(c.product.name),href:productLink(c.product)})):[];
 if(exactUnavailable&&semanticAllowed(exactUnavailable.product)&&this.provider.alternatives){try{const hidden=new Set(rules.filter(r=>r.type==='hide').map(r=>r.productId));alternatives=(await this.provider.alternatives(exactUnavailable.product,input)).filter(p=>!hidden.has(String(p._id))).map(p=>({name:String(p.name),href:productLink(p)}));}catch{/* Alternatives never block exact results. */}}
 const response:SearchResponse={searchId,query:input.q,normalizedQuery,interpretedQuery,interpretation:intent,correction,relaxed,unavailable,
 products:page.flatMap(c=>{const p=publicSearchProduct(c.product);return p?[p]:[];}),categories:suggestions.categories,brands:suggestions.brands,collections:collections.slice(0,3),
 querySuggestions:related.slice(0,5).map(name=>({name,href:'/search?'+new URLSearchParams({q:name})})),alternatives,facets:facets(ranked),
 pagination:{page:Math.floor(offset/input.limit)+1,hasNext:ranked.length>offset+input.limit&&offset+input.limit<300,resultCount:ranked.length,bounded:lexical.length>=300}};
 const diagnostic:SearchDiagnostic={searchId,locale:input.locale,queryHash:semanticHash(normalizedQuery),operation:'search',lexical:lexical.length,semantic:semantic.length,resultCount:ranked.length,relaxed,corrected:Boolean(correction),unavailable,parseMs,lexicalMs,vectorMs,fusionMs:performance.now()-fusionStarted,durationMs:performance.now()-started};
 this.observe(diagnostic);return {response,candidates:ranked,diagnostic};
 }
 /** Suggestions for the corrected or translated words, then for products that carry every word anywhere in them. */
 private async suggestMeaning(input:SearchInput,config:SearchConfiguration,rules:SearchRule[]):Promise<{query:string;suggestions:SearchSuggestions}|null>{
 const typed=normalizeSearch(input.q),{query,partial}=await this.rewrite(typed,config,true);if(!query||partial)return null;
 const meant={...input,q:query};
 if(query!==typed){const suggestions=await this.provider.suggest(meant,rules,await this.unlistedMedicine(query,true));if(suggestions.products.length)return {query,suggestions};}
 if(!query.includes(' '))return null;
 const hidden=new Set(rules.filter(r=>r.type==='hide').map(r=>r.productId));
 const rows=await this.provider.search({input:{...meant,literal:true},text:query,intent:{concerns:[]},expansions:[],deadline:Date.now()+900});
 const products=rows.map(c=>c.product).filter(p=>!hidden.has(String(p._id))&&publicSearchProduct(p)!==null);
 return products.length?{query,suggestions:groupedSuggestions(products,query)}:null;
 }
 async suggest(input:SearchInput):Promise<SearchSuggestions>{const started=performance.now();let response:SearchSuggestions;
 let configurationUnavailable=false;
 const config:SearchConfiguration=await this.configuration().catch(()=>{configurationUnavailable=true;return {synonyms:[],rules:[],brands:[]};});
 const rules=config.rules.filter(r=>r.enabled&&normalizeSearch(r.query)===normalizeSearch(input.q)&&(!r.startsAt||r.startsAt<=new Date().toISOString())&&(!r.endsAt||r.endsAt>new Date().toISOString()));
 let meant:string|null=null;
 try{response=configurationUnavailable?{...emptySuggestions(),unavailable:true}:await this.provider.suggest(input,rules,!input.literal&&await this.unlistedMedicine(input.q,true));
 if(!response.products.length&&!response.unavailable&&!input.literal&&!exactIdentifier(input.q)){try{const found=await this.suggestMeaning(input,config,rules);if(found){meant=found.query;response=found.suggestions;}}catch{/* An empty list is still a valid answer. */}}
 }catch{response={...emptySuggestions(),unavailable:true};}
 for(const n of config.navigation??[]){if(n.locale!=='both'&&n.locale!==input.locale||!n.match.includes(meant??normalizeSearch(input.q)))continue;const group=n.kind==='brand'?response.brands:n.kind==='category'?response.categories:response.collections;const existing=group.find(b=>normalizeSearch(b.name)===n.match);if(existing)existing.href=n.href;else if(group.length<3)group.push({name:n.name,href:n.href});}
 response.related=[...new Set([...(meant?[meant]:[]),...expandSynonyms(input.q,config.synonyms,input.locale)])].slice(0,3).map(name=>({name,href:'/search?'+new URLSearchParams({q:name})}));
 const {intent}=queryIntent(input,config.brands);if(intent.offers)response.collections=[{name:input.locale==='ar'?'العروض':'Offers',href:'/offers'}];
 this.observe({searchId:randomUUID(),locale:input.locale,queryHash:semanticHash(normalizeSearch(input.q)),operation:'suggest',lexical:response.products.length,semantic:0,resultCount:response.products.length,relaxed:false,corrected:false,unavailable:response.unavailable,parseMs:0,lexicalMs:performance.now()-started,vectorMs:0,fusionMs:0,durationMs:performance.now()-started});return response;
 }
}
