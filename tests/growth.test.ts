import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignImageUrl,campaignState,growthPageSchema,growthPagePath,pharmacyProfileSchema,assistedItemsSchema,branchDirectorySchema,serviceabilityPolicySchema,isServiceable } from '@almina/contracts';
import { searchScore,editDistance } from '../apps/api/src/modules/growth/search';
import { readSaved } from '../apps/web/src/lib/catalog/saved';
test('editorial publication requires original content and named review for health guidance',()=>{const draft={kind:'guide',slug:'skin-care',title:'Skin care',description:''};assert.equal(growthPageSchema.safeParse(draft).success,true);assert.equal(growthPageSchema.safeParse({...draft,published:true}).success,false);assert.equal(growthPageSchema.safeParse({...draft,description:'Useful guide',body:'Original text',published:true,healthContent:true}).success,false);assert.equal(growthPageSchema.safeParse({...draft,description:'Useful guide',body:'Original text',published:true,healthContent:true,reviewer:'Pharmacy reviewer'}).success,true);assert.equal(growthPageSchema.safeParse({...draft,categories:[{label:'Unsafe',href:'//evil.invalid'}]}).success,false);});
test('campaign URLs persist and schedules use exact boundaries',()=>{const now=Date.parse('2026-10-19T10:00:00Z');assert.equal(campaignState({startsAt:null,endsAt:new Date(now).toISOString()},now),'ended');assert.equal(campaignState({startsAt:new Date(now+1).toISOString(),endsAt:null},now),'upcoming');assert.equal(campaignState({startsAt:new Date(now).toISOString(),endsAt:null},now),'active');assert.equal(growthPagePath({kind:'campaign',slug:'summer',locale:'ar'}),'/ar/offers/summer');});
test('search matches all tokens, quantity and single edit or transposition',()=>{assert.ok(searchScore('cetaphil 500','Cetaphil Gentle Skin Cleanser 500ml')>0);assert.ok(searchScore('panado','Panadol Advance')>0);assert.ok(searchScore('ceraev','CeraVe cream')>0);assert.equal(searchScore('cetaphil 1000','Cetaphil Gentle Skin Cleanser 500ml'),0);assert.equal(editDistance('ab','ba'),1);assert.equal(searchScore('unknown','Panadol Advance'),0);});
test('saved device products reject corrupted data and bound stored identifiers',()=>{assert.deepEqual(readSaved('{broken'),[]);assert.deepEqual(readSaved('["not-an-id",42]'),[]);const id='0123456789abcdef01234567';assert.deepEqual(readSaved(JSON.stringify([id,id])),[id]);});
test('unconfirmed pharmacy details contain no invented licence or hours',()=>{const p=pharmacyProfileSchema.parse({});assert.equal(p.verified,false);assert.equal(p.licence,'');assert.equal(p.openingHours,'');});
test('curated complementary bundles need a rationale and at least two chosen products',()=>{const base={kind:'collection',slug:'morning-routine',title:'Morning routine',description:'A short description'},ids=['0123456789abcdef01234567','0123456789abcdef01234568'];assert.equal(growthPageSchema.safeParse({...base,bundle:true,bundleReason:'These products cover cleansing and daily protection.'}).success,false);assert.equal(growthPageSchema.safeParse({...base,bundle:true,bundleReason:'too short',productIds:ids}).success,false);assert.equal(growthPageSchema.safeParse({...base,kind:'guide',bundle:true,bundleReason:'These products cover cleansing and daily protection.',productIds:ids}).success,false);assert.equal(growthPageSchema.safeParse({...base,bundle:true,bundleReason:'These products cover cleansing and daily protection.',productIds:ids}).success,true);});
test('serviceability and branch data stay off until staff publish and verify them',()=>{const inactive=serviceabilityPolicySchema.parse({});assert.equal(inactive.active,false);assert.equal(isServiceable({emirate:'Dubai',city:'Deira'},inactive),true);const policy=serviceabilityPolicySchema.parse({active:true,emirates:['Ras al-Khaimah'],blockedCities:['Al Nakheel']});assert.equal(isServiceable({emirate:'ras al-khaimah',city:'Al Hamra'},policy),true);assert.equal(isServiceable({emirate:'Dubai',city:'Al Hamra'},policy),false);assert.equal(isServiceable({emirate:'Ras al-Khaimah',city:'al nakheel'},policy),false);const directory=branchDirectorySchema.parse({});assert.equal(directory.verified,false);assert.equal(directory.items.length,0);assert.equal(branchDirectorySchema.safeParse({items:[{name:'Branch',phone:'+971500000000',verified:true}],verified:true}).success,true);});

test('homepage campaign placement is additive and publication needs artwork, CTA and terms',()=>{
 const base={kind:'campaign',slug:'new-care',title:'New care',description:'Useful care',body:'Useful product selection'};
 const old=growthPageSchema.parse(base);assert.equal(old.homepagePlacement,'none');assert.equal(old.mobileImage,'');assert.equal(old.priority,0);
 assert.equal(growthPageSchema.safeParse({...base,published:true,homepagePlacement:'hero'}).success,false);
 assert.equal(growthPageSchema.safeParse({...base,kind:'guide',homepagePlacement:'hero'}).success,false);
 assert.equal(growthPageSchema.safeParse({...base,priority:101}).success,false);
 assert.equal(growthPageSchema.safeParse({...base,priority:1.5}).success,false);
 assert.equal(growthPageSchema.safeParse({...base,homepagePlacement:'hero',productIds:['0123456789abcdef01234567','0123456789abcdef01234567']}).success,false);
 assert.equal(growthPageSchema.safeParse({...base,published:true,homepagePlacement:'hero',image:'https://res.cloudinary.com/synthetic/image/upload/hero.webp',imageAlt:'Care',ctaLabel:'Explore',terms:'While stocks last.'}).success,true);
});

test('campaign preview and saves share the exact artwork allowlist',()=>{
 const cloud='https://res.cloudinary.com/synthetic/image/upload/banner.webp';assert.equal(campaignImageUrl(cloud,'synthetic'),cloud);assert.equal(campaignImageUrl(cloud,'other'),null);assert.equal(campaignImageUrl(cloud),null);
 const cdn='https://cdn.alminapharmacy.com/cdn/campaign/banner.webp';assert.equal(campaignImageUrl(cdn),cdn);
 for(const value of ['https://evil.invalid/banner.webp',cdn+'?token=private','https://cdn.alminapharmacy.com.evil.invalid/cdn/banner.webp','https://user:pass@cdn.alminapharmacy.com/cdn/banner.webp','javascript:alert(1)','https://cdn.alminapharmacy.com/cdn/../../image.svg'])assert.equal(campaignImageUrl(value),null);
});

test('the pharmacist-assisted list is optional, bounded and strict, and leaves the pharmacy details unchanged',()=>{
  assert.deepEqual(assistedItemsSchema.parse({}),{items:[],revision:0});
  assert.deepEqual(assistedItemsSchema.parse({items:[{name:'Viagra'}]}).items,[{name:'Viagra',nameAr:''}]);
  assert.equal(assistedItemsSchema.safeParse({items:[{name:'V'}]}).success,false);
  assert.equal(assistedItemsSchema.safeParse({items:[{name:'Viagra',price:1}]}).success,false);
  assert.equal(assistedItemsSchema.safeParse({items:Array.from({length:61},(_,i)=>({name:`Item ${i}`}))}).success,false);
  assert.equal('assistedItems' in pharmacyProfileSchema.parse({}),false);
});
