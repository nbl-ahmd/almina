import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { MongoClient, type Document } from 'mongodb';
import { createReverseLocationService } from '../apps/api/src/modules/location/reverse';
import { applyIndexes } from '../apps/api/src/database/indexes';
const uri = process.env.COMMERCE_TEST_URI;
test('real MongoDB serializes providers across instances, caches results, expires cache and enforces budgets', { skip: !uri }, async () => {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect();
  const db = client.db(`almina_location_test_${randomUUID().replaceAll('-', '')}`);
  let now = Date.now(), calls = 0;
  const getDb = async () => db;
  const options = { endpoint: 'https://geocoder.example.invalid/reverse', enabled: true, dailyLimit: 2, userAgent: 'AlMinaTest/1', now: () => now,
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      calls++;
      assert.equal(new URL(String(url)).searchParams.get('accept-language'), 'en');
      assert.equal((init!.headers as Record<string, string>)['User-Agent'], 'AlMinaTest/1');
      return Response.json({ display_name: 'Synthetic road, Synthetic area, Dubai, UAE', address: { country_code: 'ae', state: 'Dubai', suburb: 'Synthetic area' } });
    }) as typeof fetch };
  try {
    await applyIndexes(db);
    const a = createReverseLocationService(getDb, options), b = createReverseLocationService(getDb, options);
    const results = await Promise.allSettled([a.lookup({ latitude: 25.123, longitude: 55.123 }), b.lookup({ latitude: 25.124, longitude: 55.124 })]);
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal(results.filter(result => result.status === 'rejected' && String(result.reason).includes('RATE_LIMITED')).length, 1);
    assert.equal(calls, 1);
    const success = results.findIndex(result => result.status === 'fulfilled');
    const coordinate = success === 0 ? { latitude: 25.123, longitude: 55.123 } : { latitude: 25.124, longitude: 55.124 };
    assert.equal((await b.lookup(coordinate)).city, 'Synthetic area'); assert.equal(calls, 1);
    const stored = await db.collection('geocoding_cache').findOne({});
    assert.deepEqual(Object.keys(stored!).sort(), ['_id', 'address', 'expiresAt']);
    now += 2000;
    await a.lookup({ latitude: 25.125, longitude: 55.125 }); assert.equal(calls, 2);
    now += 2000;
    await assert.rejects(b.lookup({ latitude: 25.126, longitude: 55.126 }), /RATE_LIMITED/); assert.equal(calls, 2);
    now += 86400000;
    await a.lookup(coordinate); assert.equal(calls, 3);
    assert.equal((await db.collection('geocoding_cache').indexes()).find(index => index.name === 'geocoding_cache_expiry')?.expireAfterSeconds, 0);
  } finally { await db.dropDatabase(); await client.close(); }
});
test('provider failure releases lease, returns safe errors, and never caches partial/outside addresses', { skip: !uri }, async () => {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect();
  const db = client.db(`almina_location_test_${randomUUID().replaceAll('-', '')}`);
  let now = Date.now(), body: unknown = { error: 'No address' };
  let throws = false;
  const options = { endpoint: 'https://geocoder.example.invalid/reverse', enabled: true, dailyLimit: 20, userAgent: 'AlMinaTest/1', now: () => now,
    fetch: (async () => { if (throws) throw new Error('Do not leak provider URL or coordinates'); return Response.json(body); }) as typeof fetch };
  const service = createReverseLocationService(async () => db, options);
  try {
    await assert.rejects(service.lookup({ latitude: 25, longitude: 55 }), /LOCATION_NOT_FOUND/);
    now += 2000; body = { display_name: 'Outside', address: { country_code: 'om', state: 'Muscat', city: 'Muscat' } };
    await assert.rejects(service.lookup({ latitude: 25, longitude: 55 }), /LOCATION_OUTSIDE_UAE/);
    now += 2000; throws = true;
    await assert.rejects(service.lookup({ latitude: 25, longitude: 55 }), error => error instanceof Error && error.message === 'SERVICE_UNAVAILABLE');
    assert.equal(await db.collection('geocoding_cache').countDocuments(), 0);
    assert.equal((await db.collection<Document & { _id: string }>('geocoding_limits').findOne({ _id: 'provider' }))?.owner, undefined);
  } finally { await db.dropDatabase(); await client.close(); }
});
test('provider rate rejection applies shared cooldown before another upstream attempt', { skip: !uri }, async () => {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect();
  const db = client.db(`almina_location_test_${randomUUID().replaceAll('-', '')}`);
  let now = Date.now(), calls = 0;
  const options = { endpoint: 'https://geocoder.example.invalid/reverse', enabled: true, dailyLimit: 20, userAgent: 'AlMinaTest/1', now: () => now,
    fetch: (async () => { calls++; return calls === 1 ? new Response('', { status: 429 }) : Response.json({ display_name: 'Synthetic street, Dubai, UAE', address: { country_code: 'ae', state: 'Dubai', city: 'Dubai' } }); }) as typeof fetch };
  const a = createReverseLocationService(async () => db, options), b = createReverseLocationService(async () => db, options);
  try {
    await assert.rejects(a.lookup({ latitude: 25, longitude: 55 }), /RATE_LIMITED/);
    now += 2000;
    await assert.rejects(b.lookup({ latitude: 25, longitude: 55 }), /RATE_LIMITED/);
    assert.equal(calls, 1);
    now += 60000;
    assert.equal((await b.lookup({ latitude: 25, longitude: 55 })).emirate, 'Dubai');
    assert.equal(calls, 2);
  } finally { await db.dropDatabase(); await client.close(); }
});
test('shoppers in the same second wait for their turn, and a provider outage is not reported as asking too often', { skip: !uri }, async () => {
  assert.match(uri!, /^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client = await new MongoClient(uri!).connect();
  const db = client.db(`almina_location_test_${randomUUID().replaceAll('-', '')}`);
  const start = Date.now(); let now = start, down = false; const calls: number[] = [];
  const options = { endpoint: 'https://geocoder.example.invalid/reverse', enabled: true, dailyLimit: 20, userAgent: 'AlMinaTest/1', now: () => now, wait: async (ms: number) => { now += ms; },
    fetch: (async () => { calls.push(now); return down ? new Response('', { status: 403 }) : Response.json({ display_name: 'Synthetic street, Dubai, UAE', address: { country_code: 'ae', state: 'Dubai', city: 'Dubai' } }); }) as typeof fetch };
  const service = createReverseLocationService(async () => db, options), warn = console.warn; console.warn = () => undefined;
  try {
    await service.lookup({ latitude: 25.1, longitude: 55.1 });
    assert.equal((await service.lookup({ latitude: 25.2, longitude: 55.2 })).emirate, 'Dubai', 'the second shopper is answered, not refused');
    assert.ok(calls[1]! - calls[0]! >= 1100, 'the provider is still asked at most once a second');
    now += 2000; down = true;
    await assert.rejects(service.lookup({ latitude: 25.3, longitude: 55.3 }), { code: 'SERVICE_UNAVAILABLE' });
    now += 2000;
    await assert.rejects(service.lookup({ latitude: 25.3, longitude: 55.3 }), { code: 'SERVICE_UNAVAILABLE' });
    assert.equal(calls.length, 3, 'nothing is sent during the pause after a failure');
    now += 10000; down = false;
    assert.equal((await service.lookup({ latitude: 25.3, longitude: 55.3 })).emirate, 'Dubai');
  } finally { console.warn = warn; await db.dropDatabase(); await client.close(); }
});
test('optional Geoapify adapter normalizes UAE results, caches safely and rejects outside countries', {skip:!uri},async()=>{
 assert.match(uri!,/^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);const client=await new MongoClient(uri!).connect(),db=client.db('almina_geoapify_'+randomUUID().replaceAll('-',''));let calls=0,now=Date.now(),outside=false;
 const service=createReverseLocationService(async()=>db,{provider:'geoapify',apiKey:'synthetic-key',endpoint:'https://geocoder.example.invalid/reverse',enabled:true,dailyLimit:10,userAgent:'Synthetic/1',now:()=>now,fetch:(async(url:string|URL|Request)=>{calls++;const parsed=new URL(String(url));assert.equal(parsed.searchParams.get('format'),'json');assert.equal(parsed.searchParams.get('apiKey'),'synthetic-key');return Response.json({results:[{formatted:'Synthetic verified street',country_code:outside?'om':'ae',state:'Ras al-Khaimah',state_code:'RK',suburb:'Synthetic neighbourhood'}]});}) as typeof fetch});
 try{await applyIndexes(db);const point={latitude:25.75,longitude:55.95};const address=await service.lookup(point);assert.equal(address.emirate,'Ras al-Khaimah');assert.equal(address.city,'Synthetic neighbourhood');await service.lookup(point);assert.equal(calls,1);const stored=await db.collection('geocoding_cache').findOne({});assert.ok(!JSON.stringify(stored).includes('synthetic-key'));now+=2000;outside=true;await assert.rejects(service.lookup({latitude:25.76,longitude:55.95}),{code:'LOCATION_OUTSIDE_UAE'});}finally{await db.dropDatabase();await client.close();}
});

test('admin place searches validate UAE results, cache and share reverse geocoder limits without changing zones', {skip:!uri}, async()=>{
 const {searchDeliveryPlaces}=await import('../apps/api/src/modules/location/place-search');const {ObjectId}=await import('mongodb');const client=await new MongoClient(uri!).connect(),db=client.db('almina_place_search_'+randomUUID().replaceAll('-','')),actor=String(new ObjectId());let now=Date.now(),calls=0;
 const polygon={type:'Polygon',coordinates:[[[55.8,25.6],[56.1,25.6],[56.1,25.9],[55.8,25.9],[55.8,25.6]]]};
 const options={endpoint:'https://geocoder.example.invalid/reverse',enabled:true,dailyLimit:2,userAgent:'Synthetic/1',now:()=>now,fetch:(async (url:string|URL|Request)=>{calls++;const request=new URL(String(url));assert.equal(request.pathname,'/search');assert.equal(request.searchParams.get('countrycodes'),'ae');assert.equal(request.searchParams.get('limit'),'5');return Response.json([{display_name:'Synthetic area, UAE',lat:'25.75',lon:'55.95',address:{country_code:'ae'},geojson:polygon},{display_name:'Outside UAE',lat:'24',lon:'54',address:{country_code:'om'}}]);}) as typeof fetch};
 try{await applyIndexes(db);await db.collection('users').insertMany([{_id:new ObjectId(actor),role:'admin'},{username:'synthetic-staff',role:'user'}]);const staff=(await db.collection('users').findOne({username:'synthetic-staff'}))!;
  await assert.rejects(searchDeliveryPlaces(db,{q:'Synthetic'},String(staff._id),options),{code:'FORBIDDEN'});await assert.rejects(searchDeliveryPlaces(db,{q:'ab',extra:true},actor,options),{code:'INVALID_REQUEST'});
  const result=await searchDeliveryPlaces(db,{q:'Synthetic'},actor,options);assert.equal(result.length,1);assert.deepEqual(result[0]!.geometry,polygon);assert.equal(calls,1);assert.deepEqual(await searchDeliveryPlaces(db,{q:'Synthetic'},actor,options),result);assert.equal(calls,1);
  await assert.rejects(createReverseLocationService(async()=>db,options).lookup({latitude:25.75,longitude:55.95}),{code:'RATE_LIMITED'});
  now+=2000;await searchDeliveryPlaces(db,{q:'Second area'},actor,options);now+=2000;await assert.rejects(searchDeliveryPlaces(db,{q:'Third area'},actor,options),{code:'RATE_LIMITED'});assert.equal(calls,2);assert.equal(await db.collection('delivery_zones').countDocuments(),0);
 }finally{await db.dropDatabase();await client.close();}
});
