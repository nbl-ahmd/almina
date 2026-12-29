import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID,createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { MongoClient,ObjectId,type Db,type Document } from 'mongodb';
import {searchQuerySchema,searchEventSchema} from '@almina/contracts/search';
import {AtlasSearchProvider} from '../apps/api/src/modules/search/atlas-provider';
import {readSearchEnvironment} from '../apps/api/src/modules/search/config';
import {semanticHash,semanticText} from '../apps/api/src/modules/search/enrichment';
import {queryHashInput} from '../apps/api/src/modules/search/query-normalizer';
import {saveSearchContext,recordSearchEvent,verifiedSearchAttribution,searchAnalytics} from '../apps/api/src/modules/search/analytics';
import {createCommerceService} from '../apps/api/src/modules/orders/commerce';
import {SearchService} from '../apps/api/src/modules/search/search-service';
import {searchConfiguration,invalidateSearchConfiguration} from '../apps/api/src/modules/search/runtime';
import {warmStorefront} from '../apps/api/src/modules/operations/warm-up';
import {seedSynonyms} from '../apps/api/src/modules/search/synonyms';
import {createApp} from '../apps/api/src/app';
import {createLogger} from '@almina/config/logger';
import {categoryId,searchProducts} from './fixtures/search/catalog';
const uri=process.env.COMMERCE_TEST_URI;
assert.ok(uri||process.env.REQUIRE_DATABASE_TESTS!=='1','Disposable database required');
/** Simulate only mongot retrieval; current-document policy and commerce use a real disposable MongoDB replica set. */
function mongotFixture(db:Db,ids:ObjectId[],vector=false):Db{return new Proxy(db,{get(target,key){if(key==='collection')return (name:string)=>{const collection=target.collection(name);if(name!=='products')return collection;return new Proxy(collection,{get(c,method){if(method==='aggregate')return (pipeline:Document[],options:Document)=>pipeline[0]?.$search||pipeline[0]?.$vectorSearch?{toArray:async()=>ids.map(_id=>({_id,score:vector?0.95:10}))}:c.aggregate(pipeline,options);const member=Reflect.get(c,method);return typeof member==='function'?member.bind(c):member;}});};const member=Reflect.get(target,key);return typeof member==='function'?member.bind(target):member;}});}
test('search current-document policy, attribution, commerce and RBAC on disposable MongoDB',{skip:!uri},async t=>{
 assert.match(uri!,/^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
 const client=await new MongoClient(uri!).connect(),db=client.db('search_test_'+randomUUID().replaceAll('-',''));
 const priorAnalytics=process.env.SEARCH_ANALYTICS_ENABLED;process.env.SEARCH_ANALYTICS_ENABLED='true';
 const env=readSearchEnvironment({SEARCH_PROVIDER:'atlas',SEARCH_SEMANTIC_ENABLED:'true',SEARCH_EMBEDDING_DIMENSIONS:'128'});
 try{
 await db.collection('categories').insertOne({_id:categoryId,name:'Personal Care'});await db.collection('products').insertMany(searchProducts);
 const id=searchProducts[0]!._id as ObjectId;
 const provider=()=>new AtlasSearchProvider(mongotFixture(db,searchProducts.map(p=>p._id)),env);
 const input=searchQuerySchema.parse({q:'cream'}),request={input,text:'cream',intent:{concerns:[]},expansions:[]};
 await t.test('all retrievals recheck stale publication/audience/category state',async()=>{
 for(const patch of [{published:false},{disabled:true},{active:false},{archivedAt:new Date()},{audience:'wholesale'},{audience:'invalid'}]){
 await db.collection('products').updateOne({_id:id},{$set:patch});const results=await provider().search(request);assert.ok(!results.some(c=>String(c.product._id)===String(id)));
 await db.collection('products').replaceOne({_id:id},searchProducts[0]!);
 }
 await db.collection('categories').updateOne({_id:categoryId},{$set:{disabled:true}});assert.deepEqual(await provider().search(request),[]);assert.deepEqual((await provider().suggest(input)).products,[]);await db.collection('categories').updateOne({_id:categoryId},{$unset:{disabled:1}});
 });
 await t.test('spelling vocabulary comes only from products and categories shoppers can see',async()=>{
 const {catalogueVocabulary}=await import('../apps/api/src/modules/search/vocabulary');
 await db.collection('products').insertOne({_id:new ObjectId(),name:'Hiddenword Tablets',brand:'Secretbrand',disabled:true,price:1,stock:1,category:categoryId});
 await db.collection('categories').insertOne({_id:new ObjectId(),name:'Retiredsection',disabled:true});
 const words=(await catalogueVocabulary(db)).words;assert.ok(words.has('cerave')&&words.has('personal'));
 for(const word of ['hiddenword','secretbrand','retiredsection'])assert.ok(!words.has(word),word);
 await db.collection('products').deleteOne({name:'Hiddenword Tablets'});await db.collection('categories').deleteOne({name:'Retiredsection'});
 });
 await t.test('cached navigation metadata cannot expose a newly disabled category',async()=>{
 const first=await searchConfiguration(db);assert.ok(first.navigation?.some(n=>n.categoryId===String(categoryId)));
 await db.collection('categories').updateOne({_id:categoryId},{$set:{disabled:true}});assert.ok(!(await searchConfiguration(db)).navigation?.some(n=>n.categoryId===String(categoryId)));
 await db.collection('categories').updateOne({_id:categoryId},{$unset:{disabled:1}});
 });
 await t.test('effective current sale price and availability override stale index results',async()=>{
 await db.collection('products').updateOne({_id:id},{$set:{price:100,sale:true,salePrice:20,stock:0}});
 const filtered=await provider().hydrate([String(id)],{...input,maxPrice:25},{concerns:[]});assert.equal(filtered.length,1);assert.equal(filtered[0]!.salePrice,20);
 assert.equal((await provider().hydrate([String(id)],{...input,inStock:true},{concerns:[]})).length,0);
 await db.collection('products').updateOne({_id:id},{$set:{salePrice:40}});assert.equal((await provider().hydrate([String(id)],{...input,maxPrice:25},{concerns:[]})).length,0);
 await db.collection('products').replaceOne({_id:id},searchProducts[0]!);
 });
 await t.test('semantic retrieval rejects clinical, stale model/text, hidden and wrong-audience candidates',async()=>{
 const q='something for dry skin',queryHash=semanticHash(queryHashInput(q,'en'));await db.collection('search_query_vectors').insertOne({queryHash,vector:Array(128).fill(0.1),model:env.EMBEDDING_MODEL,version:1,expiresAt:new Date(Date.now()+100000)});
 for(const row of searchProducts)await db.collection('products').updateOne({_id:row._id},{$set:{searchEmbedding:{model:env.EMBEDDING_MODEL,version:1,semanticTextHash:semanticHash(semanticText(row,'Personal Care'))}}});
 const current=(intent={concerns:[] as string[]})=>new AtlasSearchProvider(mongotFixture(db,[id],true),env).semanticSearch({...request,input:searchQuerySchema.parse({q}),text:q,intent});assert.equal((await current()).length,1);assert.equal((await current({concerns:['sensitive skin']})).length,0);
 for(const patch of [{searchEmbedding:{model:'different-model',version:1,semanticTextHash:semanticHash(semanticText(searchProducts[0]!,'Personal Care'))}},{productType:'otc'},{contentReviewed:false},{published:false},{audience:'wholesale'},{name:'Changed after embedding'}]){await db.collection('products').updateOne({_id:id},{$set:patch});assert.equal((await current()).length,0);await db.collection('products').replaceOne({_id:id},{...searchProducts[0]!,searchEmbedding:{model:env.EMBEDDING_MODEL,version:1,semanticTextHash:semanticHash(semanticText(searchProducts[0]!,'Personal Care'))}});}
 });
 let searchId='';
 await t.test('semantic product kinds reject other devices and missing approved kind metadata',async()=>{
 const q='sugar checking machine',queryHash=semanticHash(queryHashInput(q,'en'));
 await db.collection('search_query_vectors').insertOne({queryHash,model:env.EMBEDDING_MODEL,version:1,vector:Array(128).fill(0.1),expiresAt:new Date(Date.now()+60000)});
 const candidates=await provider().semanticSearch({input:searchQuerySchema.parse({q}),text:q,intent:{concerns:[],productKind:'glucose monitor'},expansions:[]});
 assert.equal(candidates.length,1);assert.equal(candidates[0]!.product.product_id,'PD1950');
 await db.collection('products').updateOne({_id:searchProducts[5]!._id},{$unset:{searchEnrichment:1}});
 assert.equal((await provider().semanticSearch({input:searchQuerySchema.parse({q}),text:q,intent:{concerns:[],productKind:'glucose monitor'},expansions:[]})).length,0);
 await db.collection('products').replaceOne({_id:searchProducts[5]!._id},searchProducts[5]!);
 });
 await t.test('consented events validate membership and positions, deduplicate and reject query tampering',async()=>{
 const service=new SearchService(provider(),async()=>({synonyms:seedSynonyms,rules:[],brands:['CeraVe']}));const {response}=await service.search(input);searchId=response.searchId;
 await saveSearchContext(db,response);
 assert.equal((await db.collection('search_sessions').findOne({} as never))!.normalizedQuery,undefined);
 const first=response.products[0]!;const event=searchEventSchema.parse({searchId,event:'search_result_clicked',items:[{productId:String(first._id),position:1}]});
 await recordSearchEvent(db,event);await recordSearchEvent(db,event);assert.equal(await db.collection('search_events').countDocuments({event:'search_result_clicked'}),1);
 await assert.rejects(recordSearchEvent(db,{...event,items:[{productId:String(first._id),position:300}]}),{code:'INVALID_REQUEST'});
 await assert.rejects(recordSearchEvent(db,{...event,query:'different query'}),{code:'INVALID_REQUEST'});
 await recordSearchEvent(db,{searchId,event:'search_performed',items:[],query:'cream',locale:'en'});assert.equal((await searchAnalytics(db)).queries[0]!.query,'cream');
 assert.equal((await verifiedSearchAttribution(db,[{searchId,productId:String(first._id),position:1}],[String(first._id)])).length,1);
 });
 await t.test('server-confirmed purchase attribution is atomic, replay-safe and cannot influence totals',async()=>{
 await db.collection('stores').insertOne({status:'open'});await db.collection('commerce_counters').insertOne({_id:'orders' as never,ready:true,value:900});
 await db.collection('commerce_policies').insertOne({_id:'checkout' as never,active:true,version:'search-test',currency:'AED',vatMode:'inclusive',vatRateBps:500,minimumOrderMinor:0,cancellationRestocks:true,delivery:[{emirate:'Ras Al Khaimah',feeMinor:0}]});
 const ctx=await db.collection('search_sessions').findOne({_id:searchId as never});const first=ctx!.items[0];
 const checkout={idempotencyKey:randomUUID(),customer:{name:'Synthetic Customer',email:'synthetic@example.invalid',mobile:'0500000000',emirate:'Ras Al Khaimah',city:'Ras Al Khaimah',address:'Synthetic test',payment:'cash'},items:[{productId:first.productId,quantity:1}],searchAttribution:[{searchId,...first}]};
 const commerce=createCommerceService(async()=>db),order=await commerce.checkout(checkout);assert.equal(order.replayed,false);
 const replay=await commerce.checkout(checkout);assert.equal(replay.replayed,true);assert.equal(replay.id,order.id);
 assert.equal(await db.collection('search_events').countDocuments({event:'search_purchase'}),1);
 const purchase=await db.collection('search_events').findOne({event:'search_purchase'});assert.equal(purchase!.revenueMinor,order.totals.lines[0]!.lineTotalMinor);assert.equal(purchase!.orderId,undefined);assert.equal(purchase!.customer,undefined);
 const modified=await commerce.checkout({...checkout,searchAttribution:[]});assert.equal(modified.id,order.id);assert.equal(await db.collection('search_events').countDocuments({event:'search_purchase'}),1);
 await assert.rejects(commerce.checkout({...checkout,idempotencyKey:randomUUID(),items:[{productId:first.productId,quantity:999}]}),{code:'INSUFFICIENT_STOCK'});assert.equal(await db.collection('search_events').countDocuments({event:'search_purchase'}),1);
 });
 await t.test('admin routes enforce admin RBAC and CSRF; public APIs reject operator injection',async()=>{
 const app=createApp({database:{mode:'enabled',checkReadiness:async()=>true},getDb:async()=>db,logger:createLogger({service:'api',environment:'development',write:()=>{}}),webOrigin:'http://localhost:3000',development:true});
 const server=createServer(app);await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${(server.address() as {port:number}).port}/api/v1`;
 try{assert.equal((await fetch(base+'/admin/search')).status,401);
 const userId=new ObjectId(),token='a'.repeat(43),password='synthetic-password';await db.collection('users').insertOne({_id:userId,username:'search-staff',name:'Synthetic staff',role:'user',cities:[],password});
 const hash=(value:string)=>createHash('sha256').update(value).digest('hex');await db.collection('api_sessions').insertOne({userId,tokenHash:hash(token),scheme:'cookie-v2',passwordFingerprint:hash(password),expiresAt:new Date(Date.now()+100000)});
 assert.equal((await fetch(base+'/admin/search',{headers:{cookie:'almina_session='+token}})).status,403);
 await db.collection('users').updateOne({_id:userId},{$set:{role:'admin'}});
 assert.equal((await fetch(base+'/admin/search',{headers:{cookie:'almina_session='+token}})).status,200);
 const adminHeaders={cookie:'almina_session='+token,'Content-Type':'application/json',origin:'http://localhost:3000','X-CSRF-Protection':'1'};
 const priceBefore=(await db.collection('products').findOne({_id:id}))!.price;
 assert.equal((await fetch(base+'/admin/search/enrichment',{method:'POST',headers:adminHeaders,body:JSON.stringify({productId:String(id),provenance:'curated',reviewed:true,version:1,price:0})})).status,400);
 assert.equal((await db.collection('products').findOne({_id:id}))!.price,priceBefore);
 const synonym={key:'synthetic-curation',type:'one_way',inputs:['synthetic shopper phrase'],outputs:['cream'],enabled:true,locale:'en'};
 assert.equal((await fetch(base+'/admin/search/synonyms',{method:'POST',headers:adminHeaders,body:JSON.stringify(synonym)})).status,200);
 assert.equal((await db.collection('search_synonyms_atlas').findOne({_id:synonym.key as never}))!.mappingType,'explicit');
 assert.equal((await fetch(base+'/admin/search/synonyms',{method:'POST',headers:adminHeaders,body:JSON.stringify({...synonym,enabled:false})})).status,200);
 assert.equal(await db.collection('search_synonyms_atlas').countDocuments({_id:synonym.key as never}),0);
 assert.equal((await fetch(base+'/admin/search/query',{method:'POST',headers:adminHeaders,body:JSON.stringify({q:'gentle everyday cleanser',locale:'en'})})).status,200);
 assert.equal((await db.collection('search_query_queue').findOne({query:'gentle everyday cleanser'}))!.state,'pending');

 assert.equal((await fetch(base+'/admin/search/rules',{method:'POST',headers:{cookie:'almina_session='+token,'Content-Type':'application/json'},body:'{}'})).status,403);
 assert.equal((await fetch(base+'/search?q[$ne]=x')).status,400);assert.equal((await fetch(base+'/search?q=x&page=1000')).status,400);
 assert.equal((await fetch(base+'/search/events',{method:'POST',headers:{'Content-Type':'application/json',origin:'http://localhost:3000','X-CSRF-Protection':'1'},body:'{}'})).status,403);
 }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
 });
 }finally{if(priorAnalytics===undefined)delete process.env.SEARCH_ANALYTICS_ENABLED;else process.env.SEARCH_ANALYTICS_ENABLED=priorAnalytics;await db.dropDatabase();await client.close();}
});

test('offline embeddings are leased, bounded, retained safely and refreshed without commerce writes', {skip:!uri}, async t => {
 assert.match(uri!,/^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
 const {processSearchEmbeddings,semanticSeedQueries}=await import('../apps/api/src/modules/search/embedding-worker');
 const client=await new MongoClient(uri!).connect(),db=client.db('search_worker_'+randomUUID().replaceAll('-',''));
 const env=readSearchEnvironment({SEARCH_PROVIDER:'atlas',SEARCH_SEMANTIC_ENABLED:'true',SEARCH_EMBEDDING_DIMENSIONS:'128'});
 const vector=Array.from({length:128},()=>1/Math.sqrt(128));
 const jobs=db.collection<Document&{_id:string}>('search_jobs');
 const unlock=()=>jobs.updateOne({_id:'embeddings-v1'},{$set:{leaseUntil:new Date(0)}});
 try {
  await t.test('one lease protects concurrent workers and each batch embeds at most three products',async()=>{
   await db.collection('products').insertMany(Array.from({length:5},(_,i)=>({_id:new ObjectId(),name:'Reviewed cream '+i,productType:'general',contentReviewed:true,price:25,stock:8})).concat([{_id:new ObjectId(),name:'Unreviewed medicine',productType:'prescription',contentReviewed:false,price:25,stock:8}]));
   let release!:()=>void,started!:()=>void;const gate=new Promise<void>(r=>{release=r}),entered=new Promise<void>(r=>{started=r});let calls=0;
   const first=processSearchEmbeddings(db,env,{embed:async()=>{calls++;if(calls===1){started();await gate;}return vector;}});
   await entered;assert.equal((await processSearchEmbeddings(db,env,{embed:async()=>{throw Error('Must not run');}})).leased,false);release();
   const result=await first;assert.equal(result.products,3);assert.equal(result.queries,3);
   assert.equal(await db.collection('products').countDocuments({'searchEmbedding.vector':{$exists:true}}),3);
   assert.equal(await db.collection('products').countDocuments({price:25,stock:8}),6);
   assert.equal(await db.collection('products').countDocuments({productType:'prescription',searchEmbedding:{$exists:true}}),0);
  });
  await t.test('subsequent batches resume and stock/price-only edits do not request new document embeddings',async()=>{
   await unlock();await processSearchEmbeddings(db,env,{embed:async()=>vector});
   await unlock();await processSearchEmbeddings(db,env,{embed:async()=>vector});
   assert.equal(await db.collection('products').countDocuments({'searchEmbedding.vector':{$exists:true}}),5);
   await db.collection('products').updateMany({},{$set:{price:30,stock:7}});await unlock();let documents=0;
   await processSearchEmbeddings(db,env,{embed:async(_text,kind)=>{if(kind==='document')documents++;return vector;}});assert.equal(documents,0);
  });
  await t.test('curated seeds refresh before expiry but shopper review queues keep their retention',async()=>{
   const queue=db.collection<Document&{_id:string}>('search_query_queue'),expiry=new Date(Date.now()+10000);
   await queue.updateMany({},{$set:{state:'complete',expiresAt:expiry}});await db.collection('search_query_vectors').updateMany({},{$set:{expiresAt:expiry}});
   await queue.insertOne({_id:'unapproved',query:'private phrase',state:'review',expiresAt:expiry});await unlock();const texts:string[]=[];
   await processSearchEmbeddings(db,env,{embed:async(text)=>{texts.push(text);return vector;}});
   assert.equal((await queue.findOne({_id:'unapproved'}))!.expiresAt.getTime(),expiry.getTime());assert.ok(!texts.includes('private phrase'));
   assert.equal(await queue.countDocuments({query:{$in:semanticSeedQueries},expiresAt:{$gt:new Date(Date.now()+86400000)}}),semanticSeedQueries.length);
   assert.ok(await db.collection('search_query_vectors').countDocuments({expiresAt:{$gt:new Date(Date.now()+86400000)}})>0);
  });
  await t.test('concurrent review revocation prevents stale vector writes',async()=>{
   await db.collection('products').deleteMany({});await jobs.deleteMany({});
   const id=new ObjectId();await db.collection('products').insertOne({_id:id,name:'Changing cream',productType:'general',contentReviewed:true,updatedAt:new Date(1)});
   await processSearchEmbeddings(db,env,{embed:async(_text,kind)=>{if(kind==='document')await db.collection('products').updateOne({_id:id},{$set:{contentReviewed:false,updatedAt:new Date(2)}});return vector;}});
   assert.equal((await db.collection('products').findOne({_id:id}))!.searchEmbedding,undefined);
  });
  await t.test('provider failure backs off durably and leaves approved work retryable',async()=>{
   await jobs.deleteMany({});await db.collection('search_query_queue').updateMany({},{$set:{state:'pending'}});await db.collection('search_query_vectors').deleteMany({});
   await assert.rejects(processSearchEmbeddings(db,env,{embed:async()=>{throw Error('sensitive provider failure');}}),/Background search embedding batch failed/);
   const job=await jobs.findOne({_id:'embeddings-v1'});assert.equal(job!.state,'retry');assert.ok(job!.leaseUntil.getTime()>Date.now()+240000);assert.equal(job!.owner,undefined);
   assert.equal((await processSearchEmbeddings(db,env,{embed:async()=>{throw Error('Must not run');}})).leased,false);
  });
 } finally {await db.dropDatabase();await client.close();}
});

test('a slow or failed read of the search set-up keeps searches working, and a saved change is used at once',{skip:!uri},async()=>{
 const client=await new MongoClient(uri!).connect(),real=client.db('search_kept_'+randomUUID().replaceAll('-',''));let failing=false;
 const db=new Proxy(real,{get(target,key){if(key==='collection')return (name:string)=>{if(!failing)return target.collection(name);const slow=async()=>{throw Error('database slow');},cursor:Record<string,unknown>={toArray:slow};for(const step of ['limit','sort','skip'])cursor[step]=()=>cursor;return {find:()=>cursor,aggregate:()=>cursor};};const member=Reflect.get(target,key);return typeof member==='function'?member.bind(target):member;}}) as Db;
 try{
  await real.collection('categories').insertOne({_id:categoryId,name:'Personal Care'});await real.collection('products').insertMany(searchProducts);
  assert.deepEqual({...await warmStorefront(db),durationMs:0},{ready:4,of:4,durationMs:0});
  const first=await searchConfiguration(db);assert.ok(first.brands.length&&first.navigation!.length);
  failing=true;const held=await searchConfiguration(db);assert.deepEqual(held.brands,first.brands);assert.deepEqual(held.navigation,[],'shortcuts that cannot be checked are left out');
  invalidateSearchConfiguration(db);await assert.rejects(searchConfiguration(db));
  assert.equal((await warmStorefront(db)).ready,2,'a warm-up that partly fails still finishes: the brand list and the spelling words already have a copy');
  failing=false;await real.collection('products').insertOne({...searchProducts[0]!,_id:new ObjectId(),product_id:'NEWBRAND1',brand:'Newbrand'});
  invalidateSearchConfiguration(db);assert.ok((await searchConfiguration(db)).brands.includes('Newbrand'));
 }finally{await real.dropDatabase();await client.close();}
});
