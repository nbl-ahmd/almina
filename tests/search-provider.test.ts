import test from 'node:test';
import assert from 'node:assert/strict';
import type { Db, Document } from 'mongodb';
import {searchQuerySchema,searchResponseSchema,searchRuleSchema} from '@almina/contracts/search';
import {SearchService} from '../apps/api/src/modules/search/search-service';
import {emptySuggestions} from '../apps/api/src/modules/search/atlas-provider';
import {AtlasSearchProvider,lexicalStage} from '../apps/api/src/modules/search/atlas-provider';
import {readSearchEnvironment} from '../apps/api/src/modules/search/config';
import {seedSynonyms} from '../apps/api/src/modules/search/synonyms';
import {knownBrands} from '../apps/api/src/modules/search/query-intent';
import {searchProducts,withCategory} from './fixtures/search/catalog';
import type {SearchProvider,Candidate} from '../apps/api/src/modules/search/search-types';
const candidate=(index:number,tier=4):Candidate=>({product:withCategory(searchProducts[index]!),tier,lexicalRank:index+1,matchedFields:['fixture']});
function provider(overrides:Partial<SearchProvider>={}):SearchProvider{return {search:async()=>[candidate(0)],semanticSearch:async()=>[],suggest:async()=>emptySuggestions(),hydrate:async()=>[] as Document[],...overrides};}
const configuration=async()=>({synonyms:seedSynonyms,rules:[],brands:knownBrands});
test('the service returns the public contract and strips embeddings, metadata and private supplier data',async()=>{
 const p=candidate(0);p.product.searchEmbedding={vector:[1,2]};p.product.supplierSecret='private';
 const {response}=await new SearchService(provider({search:async()=>[p]}),configuration).search(searchQuerySchema.parse({q:'cerave'}));
 assert.ok(searchResponseSchema.safeParse(response).success);assert.equal(Object.hasOwn(response.products[0]!,'supplierSecret'),false);assert.equal(Object.hasOwn(response.products[0]!,'searchEmbedding'),false);assert.equal(Object.hasOwn(response.products[0]!,'searchDocument'),false);
 assert.equal(response.brands[0]!.name,'CeraVe');assert.equal(response.pagination.resultCount,1);
});
test('correction is advisory, preserves useful fuzzy results and supports literal opt-out',async()=>{
 const service=new SearchService(provider({search:async()=>[{...candidate(2,6),matchedFields:['brand']}]}),configuration);
 assert.equal((await service.search(searchQuerySchema.parse({q:'cetaphill'}))).response.correction,'Cetaphil');
 assert.equal((await service.search(searchQuerySchema.parse({q:'cetaphill',literal:'true'}))).response.correction,null);
});
test('controlled relaxation excludes clinical products, retains original query and never relaxes identifiers',async()=>{
 const calls:string[]=[];
 const service=new SearchService(provider({search:async request=>{calls.push(request.text);return request.text==='baby shampoo'?[candidate(6)]:[];}}),configuration);
 const result=await service.search(searchQuerySchema.parse({q:'baby shampoo 900ml'}));assert.equal(result.response.relaxed,true);assert.equal(result.response.interpretedQuery,'baby shampoo');assert.equal(result.response.query,'baby shampoo 900ml');
 calls.length=0;await service.search(searchQuerySchema.parse({q:'PD1945'}));assert.deepEqual(calls,['PD1945']);
 const clinical=candidate(0);clinical.product.productType='otc';const restricted=new SearchService(provider({search:async r=>r.text==='baby shampoo'? [clinical]:[]}),configuration);assert.equal((await restricted.search(searchQuerySchema.parse({q:'baby shampoo 900ml'}))).response.products.length,0);
});
test('autocomplete never invokes vector retrieval; failures return an explicit unavailable response',async()=>{
 let vectors=0;const service=new SearchService(provider({suggest:async()=>{throw Error('offline');},semanticSearch:async()=>{vectors++;return [];}}),configuration);
 assert.equal((await service.suggest(searchQuerySchema.parse({q:'cer'}))).unavailable,true);assert.equal(vectors,0);
});
test('Atlas failures use only the exact-identifier fallback and no regex recovery',async()=>{
 let fallback=0;const service=new SearchService(provider({search:async()=>{throw Error('Atlas offline');},exactFallback:async()=>{fallback++;return [withCategory(searchProducts[0]!)];}}),configuration);
 assert.equal((await service.search(searchQuerySchema.parse({q:'PD1945'}))).response.products.length,1);assert.equal(fallback,1);
 assert.equal((await service.search(searchQuerySchema.parse({q:'unknown'}))).response.products.length,0);assert.equal(fallback,1);
});
test('curation hides only eligible candidates and cannot insert a foreign product or outrank exact matches',async()=>{
 const hidden=searchRuleSchema.parse({key:'hide-first',query:'cream',type:'hide',productId:String(searchProducts[0]!._id),enabled:true});
 const service=new SearchService(provider({search:async()=>[candidate(0),candidate(2)]}),async()=>({...await configuration(),rules:[hidden]}));
 assert.deepEqual((await service.search(searchQuerySchema.parse({q:'cream'}))).response.products.map(p=>p.product_id),[searchProducts[2]!.product_id]);
});
test('Atlas query separates fuzzy and synonym operators and keeps identifier matching exact',()=>{
 const env=readSearchEnvironment({SEARCH_PROVIDER:'atlas'}),request={input:searchQuerySchema.parse({q:'cetaphill'}),text:'cetaphill',intent:{concerns:[]},expansions:[]};
 assert.ok(JSON.stringify(lexicalStage(env,request,'fuzzy')).includes('fuzzy'));
 assert.ok(!JSON.stringify(lexicalStage(env,request,'synonym')).includes('fuzzy'));
 const id=lexicalStage(env,{...request,intent:{concerns:[],identifier:'PD1945'}});assert.ok(!JSON.stringify(id).includes('fuzzy'));assert.ok(!JSON.stringify(id).includes('$regex'));
});

test('customer-language expansion uses the original phrase and carries an unambiguous product kind',async()=>{
 let observed=false;
 const p=provider({search:async request=>{if(!observed){observed=true;assert.ok(request.expansions.includes('glucose monitor'));assert.equal(request.intent.productKind,'glucose monitor');}return [];}});
 await new SearchService(p,configuration).search(searchQuerySchema.parse({q:'machine to check sugar at home'}));assert.equal(observed,true);
});
test('"tooth paste" reaches the provider with the one-word spelling, and "toothpaste" with the two-word one',async()=>{
 for(const [typed,expected] of [['tooth paste','toothpaste'],['toothpaste','tooth paste'],['tooth pastes','toothpaste']] as const){
  const seen:string[][]=[];
  await new SearchService(provider({search:async request=>{seen.push(request.expansions);return [candidate(0)];}}),configuration).search(searchQuerySchema.parse({q:typed}));
  assert.ok(seen[0]!.includes(expected),`${typed} should also search ${expected}`);
 }
});
test('literal search stays literal: no spelling variants are added',async()=>{
 let seen:string[]=['unset'];
 await new SearchService(provider({search:async request=>{seen=request.expansions;return [candidate(0)];}}),configuration).search(searchQuerySchema.parse({q:'tooth paste',literal:'true'}));
 assert.deepEqual(seen,[]);
});
test('every word may be found in a different field in the plain query only',()=>{
 const env=readSearchEnvironment({SEARCH_PROVIDER:'atlas',ATLAS_SEARCH_PRODUCT_INDEX:'products_search'} as unknown as NodeJS.ProcessEnv);
 const request={input:searchQuerySchema.parse({q:'3 diaper'}),text:'3 diaper',intent:{concerns:[]},expansions:['3 diaper']};
 {const stage=JSON.stringify(lexicalStage(env,request,'strict'));assert.ok(stage.includes('"must"'));assert.ok(stage.includes('"query":"3"'));assert.ok(stage.includes('"query":"diaper"'));}
 for(const mode of ['synonym','fuzzy'] as const)assert.ok(!JSON.stringify(lexicalStage(env,request,mode)).includes('"must"'),mode+' stays small');
 const many=lexicalStage(env,{...request,expansions:Array.from({length:10},(_,i)=>'tooth paste kids '+i)},'synonym');assert.ok(JSON.stringify(many).length<9000,'synonym stage stays bounded');
 assert.ok(!JSON.stringify(lexicalStage(env,{...request,text:'diaper',expansions:[]},'strict')).includes('"must"'));
});
test('a step that finds only one or two products does not hide the next step, and finding enough stops the search',async()=>{
 const {AtlasSearchProvider}=await import('../apps/api/src/modules/search/atlas-provider');
 const env=readSearchEnvironment({SEARCH_PROVIDER:'atlas',ATLAS_SEARCH_PRODUCT_INDEX:'products_search'} as unknown as NodeJS.ProcessEnv);
 const docs=searchProducts.slice(0,5).map(p=>withCategory(p));
 const run=async(script:number[][])=>{let call=0;const stages:string[]=[];
  const db={collection:()=>({aggregate:(pipeline:Document[])=>({toArray:async()=>{
   if(pipeline[0]&&'$search' in pipeline[0]){stages.push('search');const ids=script[call++]??[];return ids.map(i=>({_id:docs[i]!._id,score:1}));}
   const wanted=new Set(((pipeline[0] as {$match:{$and:[{_id:{$in:unknown[]}}]}}).$match.$and[0]._id.$in).map(String));return docs.filter(d=>wanted.has(String(d._id)));
  }})})};
  const request={input:searchQuerySchema.parse({q:'tooth paste'}),text:'tooth paste',intent:{concerns:[]},expansions:['toothpaste']};
  const found=await new AtlasSearchProvider(db as never,env).search(request);return {ids:found.map(c=>String(c.product._id)),tiers:found.map(c=>c.tier),stages:stages.length};};
 const thin=await run([[0],[1,2,3]]);assert.equal(thin.stages,2);assert.equal(thin.ids.length,4);
 const enough=await run([[0,1,2],[3]]);assert.equal(enough.stages,1);assert.equal(enough.ids.length,3);
 const empty=await run([[],[],[4]]);assert.equal(empty.stages,3);assert.equal(empty.ids.length,1);
});
test('a sentence query is expanded from its cleaned words, not only from what was typed',async()=>{
 let seen:string[]=[];
 await new SearchService(provider({search:async request=>{seen=request.expansions;return [candidate(0)];}}),configuration).search(searchQuerySchema.parse({q:'best toothpaste for kids in dubai'}));
 assert.ok(seen.includes('tooth paste kids'),'expansions: '+seen.join(' | '));
 assert.ok(!seen[0]!.includes('best'),'cleaned-text expansions come first');
});

test('exact words leave typo matching out of results and suggestions',async()=>{
 const stages=async(exactWords:boolean)=>{const seen:string[]=[];const db={collection:()=>({aggregate:(pipeline:unknown[])=>{seen.push(JSON.stringify(pipeline));return {toArray:async()=>[]};}})} as unknown as Db;
 const provider=new AtlasSearchProvider(db,readSearchEnvironment({})),input=searchQuerySchema.parse({q:'betaserc'});
 await provider.search({input,text:'betaserc',intent:{concerns:[]},expansions:[],exactWords});await provider.suggest(input,[],exactWords);return {count:seen.length,typo:seen.filter(stage=>stage.includes('"fuzzy"')).length};};
 assert.deepEqual(await stages(true),{count:3,typo:0});assert.deepEqual(await stages(false),{count:4,typo:2});
});
