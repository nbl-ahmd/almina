import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {test} from 'node:test';
import {MongoClient,ObjectId,type Document} from 'mongodb';
import Stripe from 'stripe';
import {createStripePayments,prepareStripeStorage,type StripeTransport,type RefundSnapshot} from '../apps/api/src/modules/payments/stripe.js';
import {createCommerceService,quoteHash} from '../apps/api/src/modules/orders/commerce.js';
import {migrateCommerce} from '../scripts/migrations/commerce.js';
import {orderOutbox} from '../apps/api/src/modules/notifications/outbox.js';
import {createOrderRepository} from '../apps/api/src/modules/orders/repository.js';
import {retainedOrderList,retainedOrderDetail} from '../apps/api/src/modules/orders/compatibility-reads.js';
import {orderReceiving} from '../apps/api/src/modules/orders/receiving.js';
import {growthMetrics} from '../apps/api/src/modules/growth/metrics.js';
import {demandUnits} from '../apps/api/src/modules/catalog/quality.js';
import {operationsSnapshot} from '../apps/api/src/modules/operations/snapshot.js';
import {createOperationalMetrics} from '../apps/api/src/modules/operations/metrics.js';
import {saveCoupon} from '../apps/api/src/modules/coupons/service.js';
const uri=process.env.COMMERCE_TEST_URI;assert.ok(uri||process.env.REQUIRE_DATABASE_TESTS!=='1');
test('live-mode state machine with simulated provider and real isolated replica set', {skip:!uri},async t=>{
  assert.match(uri!,/^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=almina_test$/);
  const client=await new MongoClient(uri!).connect(),db=client.db('almina_live_test_'+randomUUID().replaceAll('-',''));
  const category=new ObjectId(),admin={id:String(new ObjectId()),username:'synthetic',name:'Synthetic',role:'admin' as const,cities:[]};
  const customer={name:'Synthetic',email:'synthetic@example.invalid',mobile:'0500000000',emirate:'Ras al-Khaimah',city:'Synthetic City',address:'Synthetic address',payment:'stripe'};
  const sessions=new Map<string,Document>(),providerKeys=new Map<string,string>(),refundSnapshots=new Map<string,RefundSnapshot>(),refundKeys=new Set<string>();
  const secret='whsec_'+randomBytes(32).toString('hex'),sdk=new Stripe('sk_test_'+randomBytes(32).toString('hex'));
  let accountReady=true,refundBehavior:'succeeded'|'pending'|'failed'|'timeout'='succeeded',refundCalls=0,modeMismatch=false,partialOutage=false;
  const partialCalls:{intent:string;amount:number;key:string}[]=[];
  const transport:StripeTransport={
    account:async()=>({id:'acct_synthetic',chargesEnabled:accountReady,payoutsEnabled:true}),
    create:async(params,key)=>{
      let id=providerKeys.get(key);if(!id){id='cs_live_'+randomUUID().replaceAll('-','');providerKeys.set(key,id);sessions.set(id,{id,livemode:!modeMismatch,mode:'payment',client_reference_id:params.client_reference_id,currency:'aed',amount_total:params.line_items![0]!.price_data!.unit_amount,status:'open',payment_status:'unpaid',url:'https://checkout.stripe.com/c/pay/'+id,expires_at:params.expires_at,payment_intent:null});}return sessions.get(id);
    },
    retrieve:async id=>sessions.get(id),expire:async id=>{sessions.get(id)!.status='expired';return sessions.get(id);},verify:(body,signature)=>sdk.webhooks.constructEvent(body,signature,secret,300),
    refunds:async intent=>refundSnapshots.get(intent)??{succeededMinor:0,pendingMinor:0,failed:false},
    refundPartial:async(intent,amount,key)=>{
      partialCalls.push({intent,amount,key});if(partialOutage)throw new Error('Synthetic provider outage');
      if(refundKeys.has(key))return;refundKeys.add(key);
      sessions.forEach(s=>{if(s.payment_intent?.id===intent)s.payment_intent.latest_charge.amount_refunded=amount;});
      refundSnapshots.set(intent,{succeededMinor:amount,pendingMinor:0,failed:false});
    },
    refund:async(intent,key)=>{
      refundCalls++;if(refundKeys.has(key))return;refundKeys.add(key);
      const remote=[...sessions.values()].find(s=>s.payment_intent?.id===intent)!;assert.ok(remote);
      remote.payment_intent.latest_charge.amount_refunded=refundBehavior==='failed'?0:remote.amount_total;
      remote.payment_intent.latest_charge.refunded=refundBehavior==='succeeded';
      refundSnapshots.set(intent,{succeededMinor:refundBehavior==='succeeded'?remote.amount_total:0,pendingMinor:['pending','timeout'].includes(refundBehavior)?remote.amount_total:0,failed:refundBehavior==='failed'});
      if(refundBehavior==='timeout')throw new Error('Synthetic timeout after provider acceptance');
    },
  };
  const payments=createStripePayments(async()=>db,{origin:'https://synthetic.invalid',testMode:false,accountId:'acct_synthetic',transport});
  const commerce=createCommerceService(async()=>db,payments);
  async function intent(){const id=new ObjectId();await db.collection('products').insertOne({_id:id,product_id:'PD'+id,name:'Synthetic',category,stock:5,price:20,vat:true});const input={customer,items:[{productId:String(id),quantity:1}],idempotencyKey:randomUUID()};return{...input,acceptedQuoteHash:quoteHash(await commerce.quote({customer,items:input.items}))};}
  async function remoteFor(orderId:string){const order=await db.collection('orders').findOne({orderId});assert.ok(order);return sessions.get(order.payment.sessionId)!;}
  function pay(remote:Document){remote.status='complete';remote.payment_status='paid';remote.payment_intent={id:'pi_'+randomUUID(),status:'succeeded',currency:'aed',amount_received:remote.amount_total,latest_charge:{currency:'aed',amount:remote.amount_total,amount_refunded:0,refunded:false,disputed:false}};}
  async function stock(input:Awaited<ReturnType<typeof intent>>){return(await db.collection('products').findOne({_id:new ObjectId(input.items[0]!.productId)}))!.stock;}
  async function order(orderId:string){const doc=await db.collection('orders').findOne({orderId});assert.ok(doc);return doc;}
  try{
    await db.collection('stores').insertOne({status:'open'});await db.collection('categories').insertOne({_id:category,name:'Synthetic'});await migrateCommerce(db);await prepareStripeStorage(db,true);await prepareStripeStorage(db,true);
    await t.test('readiness and mode mismatch fail closed before reserving stock',async()=>{
      const input=await intent();accountReady=false;await assert.rejects(payments.start(input),{code:'COMMERCE_UNAVAILABLE'});assert.equal(await stock(input),5);accountReady=true;
      modeMismatch=true;await assert.rejects(payments.start(input),{code:'SERVICE_UNAVAILABLE'});assert.equal(await stock(input),5);modeMismatch=false;
    });
    await t.test('pausing new payments keeps existing status, cancellation and retries available',async()=>{
      const input=await intent(),started=await payments.start(input);
      const paused=createStripePayments(async()=>db,{origin:'https://synthetic.invalid',testMode:false,accountId:'acct_synthetic',transport,acceptingPayments:false});
      assert.equal((await paused.availability()).available,false);
      await assert.rejects(paused.start(await intent()),{code:'COMMERCE_UNAVAILABLE'});
      assert.equal((await paused.start(input)).orderId,started.orderId);
      await paused.status({idempotencyKey:input.idempotencyKey},true);assert.equal(await stock(input),5);
    });
    await t.test('unpaid orders cannot fulfil or notify; verified payment queues once and permits normal dispatch',async()=>{
      const input=await intent(),started=await payments.start(input),doc=await order(started.orderId);
      assert.equal(started.testMode,false);assert.equal(started.paymentReceived,false);
      await assert.rejects(commerce.transition(String(doc._id),{status:'confirmed'},admin),{code:'INVALID_TRANSITION'});
      assert.equal(await db.collection('order_outbox').countDocuments({orderId:doc._id}),0);
      pay(await remoteFor(started.orderId));await Promise.all(Array.from({length:5},()=>payments.status({idempotencyKey:input.idempotencyKey})));
      assert.equal(await db.collection('order_outbox').countDocuments({orderId:doc._id}),1);
      assert.equal((await payments.status({idempotencyKey:input.idempotencyKey})).paymentReceived,true);
      await commerce.transition(String(doc._id),{status:'confirmed'},admin);await commerce.transition(String(doc._id),{status:'packed'},admin);await commerce.transition(String(doc._id),{status:'dispatched',billno:'12345',billamount:20},admin);
      assert.equal(await stock(input),4);assert.equal((await order(started.orderId)).status,'dispatched');
    });
    await t.test('an unpaid card checkout never reaches staff or sales figures; it appears only once payment is confirmed',async()=>{
      const repository=createOrderRepository(async()=>db);
      async function staffView(orderId:string,productId:string){
        const doc=await order(orderId),id=String(doc._id);
        const found=(read:Promise<unknown>)=>read.then(()=>true,error=>{assert.equal(error.code,'NOT_FOUND');return false;});
        return {list:(await repository.list({limit:100},admin)).items.some(row=>row.orderId===orderId),
          retainedList:(await retainedOrderList(db,{limit:'100'},admin)).some(row=>row.orderId===orderId),
          detail:await found(repository.detail(id,admin)),retainedDetail:await found(retainedOrderDetail(db,id,{},admin)),
          demand:(await demandUnits(db,new Date(Date.now()+1000))).units.has(productId)};
      }
      const nowhere={list:false,retainedList:false,detail:false,retainedDetail:false,demand:false};
      const everywhere={list:true,retainedList:true,detail:true,retainedDetail:true,demand:true};
      const sales=async()=>(await growthMetrics(db,{days:'30'},new Date(Date.now()+1000))).current.orders;
      const missingJobs=async()=>(await operationsSnapshot(db,createOperationalMetrics('api'))).database.ordersMissingConfirmationJobs;
      const before={sales:await sales(),signature:(await orderReceiving(db,admin)).signature,missingJobs:await missingJobs()};
      const unpaid=await intent(),abandoned=await payments.start(unpaid);
      assert.equal(abandoned.state,'awaiting_payment');
      assert.deepEqual(await staffView(abandoned.orderId,unpaid.items[0]!.productId),nowhere);
      assert.deepEqual({sales:await sales(),signature:(await orderReceiving(db,admin)).signature,missingJobs:await missingJobs()},before);
      // Coming back without paying, then cancelling or letting the session expire, never turns it into a staff order.
      assert.equal((await payments.status({idempotencyKey:unpaid.idempotencyKey})).paymentReceived,false);
      assert.deepEqual(await staffView(abandoned.orderId,unpaid.items[0]!.productId),nowhere);
      assert.equal((await payments.status({idempotencyKey:unpaid.idempotencyKey},true)).state,'expired');
      assert.equal(await stock(unpaid),5);
      assert.deepEqual(await staffView(abandoned.orderId,unpaid.items[0]!.productId),nowhere);
      assert.equal(await sales(),before.sales);
      assert.equal(await db.collection('order_outbox').countDocuments({orderId:(await order(abandoned.orderId))._id}),0);
      const input=await intent(),started=await payments.start(input);
      pay(await remoteFor(started.orderId));await payments.status({idempotencyKey:input.idempotencyKey});
      assert.deepEqual(await staffView(started.orderId,input.items[0]!.productId),everywhere);
      assert.equal(await sales(),before.sales+1);
      assert.notEqual((await orderReceiving(db,admin)).signature,before.signature);
      assert.equal(await db.collection('order_outbox').countDocuments({orderId:(await order(started.orderId))._id}),1);
    });
    await t.test('under-capture or mismatched charge currency cannot mark an order paid',async()=>{
      const input=await intent(),started=await payments.start(input),doc=await order(started.orderId),remote=await remoteFor(started.orderId);pay(remote);
      for(const [field,value] of [['status','requires_capture'],['amount_received',1],['currency','usd']] as const){const previous=remote.payment_intent[field];remote.payment_intent[field]=value;await assert.rejects(payments.status({idempotencyKey:input.idempotencyKey}),{code:'SERVICE_UNAVAILABLE'});remote.payment_intent[field]=previous;}
      remote.payment_intent.latest_charge.currency='usd';await assert.rejects(commerce.transition(String(doc._id),{status:'confirmed'},admin),{code:'SERVICE_UNAVAILABLE'});
      assert.equal((await order(started.orderId)).payment.state,'awaiting_payment');assert.equal(await db.collection('order_outbox').countDocuments({orderId:doc._id}),0);
      remote.status='expired';remote.payment_status='unpaid';remote.payment_intent=null;await payments.status({idempotencyKey:input.idempotencyKey});assert.equal(await stock(input),5);
    });
    await t.test('paid cancellation fences dispatch, queues one refund, and restores exactly once after confirmation',async()=>{
      const input=await intent(),started=await payments.start(input),doc=await order(started.orderId);pay(await remoteFor(started.orderId));await payments.status({idempotencyKey:input.idempotencyKey});
      // Staff cannot cancel or refund. Their request only holds the order: no money moves, nothing is restocked, the customer hears nothing.
      const staff={...admin,role:'user' as const,cities:['Synthetic City']};
      assert.deepEqual(await commerce.transition(String(doc._id),{ status: 'cancelled', cancelReason: 'unreachable' },staff),{status:'pending',cancellationRequested:true});
      assert.equal((await order(started.orderId)).payment.state,'paid');assert.equal((await order(started.orderId)).cancellationRequest.state,'pending');assert.equal(await stock(input),4);
      await assert.rejects(commerce.transition(String(doc._id),{status:'confirmed'},admin),{code:'INVALID_TRANSITION'});
      assert.equal(await db.collection('order_outbox').countDocuments({orderId:doc._id,type:'cancellation'}),0);
      await assert.rejects(commerce.transition(String(doc._id),{status:'cancelled',billamount:1},admin),{code:'INVALID_REQUEST'});
      const before=refundCalls;await commerce.transition(String(doc._id),{ status: 'cancelled', cancelReason: 'other' },admin);
      assert.equal((await order(started.orderId)).payment.state,'refund_pending');assert.equal(await stock(input),4);assert.equal(refundCalls,before);
      await assert.rejects(commerce.transition(String(doc._id),{status:'dispatched',billno:'12345',billamount:20},admin,true),{code:'INVALID_TRANSITION'});
      await payments.reconcile();await payments.reconcile();
      assert.equal(refundCalls,before+1);assert.equal((await order(started.orderId)).status,'cancelled');assert.equal(await stock(input),5);
      // The refund is confirmed, so the cancellation is recorded with who asked and who approved, and the customer is told once.
      const cancelled=await order(started.orderId);assert.equal(cancelled.cancellationRequest.state,'approved');assert.equal(cancelled.cancellation.refundedOnline,true);assert.equal(cancelled.cancellation.requestedBy,'Synthetic');
      assert.equal(await db.collection('order_outbox').countDocuments({orderId:doc._id,type:'cancellation'}),1);
      await commerce.transition(String(doc._id),{ status: 'cancelled', cancelReason: 'other' },admin);assert.equal(await stock(input),5);
    });
    await t.test('pending and uncertain refunds do not restock or permit dispatch',async()=>{
      for(const behavior of ['pending','timeout'] as const){refundBehavior=behavior;
        const input=await intent(),started=await payments.start(input),doc=await order(started.orderId),remote=await remoteFor(started.orderId);pay(remote);await payments.status({idempotencyKey:input.idempotencyKey});
        await commerce.transition(String(doc._id),{ status: 'cancelled', cancelReason: 'other' },admin);const before=refundCalls;
        try{await payments.reconcile();}catch{/* An uncertain provider result is retried from durable state. */}
        await payments.reconcile();assert.equal(refundCalls,before+1);assert.equal(await stock(input),4);
        assert.equal((await order(started.orderId)).payment.state,'refund_pending');
        refundSnapshots.set(remote.payment_intent.id,{succeededMinor:remote.amount_total,pendingMinor:0,failed:false});remote.payment_intent.latest_charge.refunded=true;
        await payments.reconcile();assert.equal(await stock(input),5);assert.equal((await order(started.orderId)).status,'cancelled');
      }refundBehavior='succeeded';
    });
    await t.test('post-dispatch and dashboard refunds never invent returned stock; partial refunds and disputes block fulfilment',async()=>{
      const input=await intent(),started=await payments.start(input),doc=await order(started.orderId),remote=await remoteFor(started.orderId);pay(remote);await payments.status({idempotencyKey:input.idempotencyKey});
      remote.payment_intent.latest_charge.amount_refunded=500;refundSnapshots.set(remote.payment_intent.id,{succeededMinor:500,pendingMinor:0,failed:false});
      await payments.status({idempotencyKey:input.idempotencyKey});await assert.rejects(commerce.transition(String(doc._id),{status:'confirmed'},admin),{code:'INVALID_TRANSITION'});assert.equal(await stock(input),4);
      remote.payment_intent.latest_charge.amount_refunded=remote.amount_total;remote.payment_intent.latest_charge.refunded=true;refundSnapshots.set(remote.payment_intent.id,{succeededMinor:remote.amount_total,pendingMinor:0,failed:false});
      await payments.status({idempotencyKey:input.idempotencyKey});assert.equal((await order(started.orderId)).status,'refunded');assert.equal(await stock(input),4);
      const second=await intent(),secondStarted=await payments.start(second),secondDoc=await order(secondStarted.orderId),secondRemote=await remoteFor(secondStarted.orderId);pay(secondRemote);await payments.status({idempotencyKey:second.idempotencyKey});
      await commerce.transition(String(secondDoc._id),{status:'dispatched',billno:'54321',billamount:20},admin,true);
      await assert.rejects(commerce.transition(String(secondDoc._id),{ status: 'cancelled', cancelReason: 'other' },admin),{code:'INVALID_TRANSITION'});
      await commerce.transition(String(secondDoc._id),{status:'refunded'},admin);await payments.reconcile();assert.equal((await order(secondStarted.orderId)).status,'refunded');assert.equal(await stock(second),4);
      const third=await intent(),thirdStarted=await payments.start(third),thirdDoc=await order(thirdStarted.orderId),thirdRemote=await remoteFor(thirdStarted.orderId);pay(thirdRemote);thirdRemote.payment_intent.latest_charge.disputed=true;
      await payments.status({idempotencyKey:third.idempotencyKey});await assert.rejects(commerce.transition(String(thirdDoc._id),{status:'confirmed'},admin),{code:'INVALID_TRANSITION'});
      transport.disputeBlocksFulfillment=async()=>false;await payments.status({idempotencyKey:third.idempotencyKey});await commerce.transition(String(thirdDoc._id),{status:'confirmed'},admin);delete transport.disputeBlocksFulfillment;
    });
    await t.test('a dispute opening after cancellation is requested stops automatic refunds',async()=>{
      const input=await intent(),started=await payments.start(input),doc=await order(started.orderId),remote=await remoteFor(started.orderId);pay(remote);await payments.status({idempotencyKey:input.idempotencyKey});
      await commerce.transition(String(doc._id),{ status: 'cancelled', cancelReason: 'other' },admin);remote.payment_intent.latest_charge.disputed=true;
      const before=refundCalls;await payments.reconcile();assert.equal(refundCalls,before);assert.equal(await stock(input),4);assert.match((await order(started.orderId)).payment.refundIssue,/Dispute/);
    });
    await t.test('failed refunds are visible and do not repeatedly initiate money movements',async()=>{
      refundBehavior='failed';const input=await intent(),started=await payments.start(input),doc=await order(started.orderId),remote=await remoteFor(started.orderId);pay(remote);await payments.status({idempotencyKey:input.idempotencyKey});
      await commerce.transition(String(doc._id),{ status: 'cancelled', cancelReason: 'other' },admin);const before=refundCalls;await payments.reconcile();await payments.reconcile();assert.equal(refundCalls,before+1);
      assert.equal(await stock(input),4);assert.ok((await order(started.orderId)).payment.refundIssue);refundBehavior='succeeded';
    });
    await t.test('refund webhooks verify mode and queued emails stop after payment state changes',async()=>{
      const input=await intent(),started=await payments.start(input),doc=await order(started.orderId),remote=await remoteFor(started.orderId);pay(remote);await payments.status({idempotencyKey:input.idempotencyKey});
      const raw=JSON.stringify({id:'evt_synthetic',livemode:true,type:'charge.refunded',data:{object:{payment_intent:remote.payment_intent.id}}});
      remote.payment_intent.latest_charge.refunded=true;remote.payment_intent.latest_charge.amount_refunded=remote.amount_total;refundSnapshots.set(remote.payment_intent.id,{succeededMinor:remote.amount_total,pendingMinor:0,failed:false});
      await payments.webhook(Buffer.from(raw),sdk.webhooks.generateTestHeaderString({payload:raw,secret}));assert.equal((await order(started.orderId)).status,'refunded');
      const wrong=raw.replace('"livemode":true','"livemode":false');await assert.rejects(payments.webhook(Buffer.from(wrong),sdk.webhooks.generateTestHeaderString({payload:wrong,secret})),{code:'INVALID_REQUEST'});
      let sent=0;await db.collection('order_outbox').deleteMany({orderId:{$ne:doc._id}});await db.collection('order_outbox').updateOne({orderId:doc._id},{$set:{state:'pending'}});
      const worker=orderOutbox(async()=>db,{send:async()=>{sent++;},onFailure:()=>assert.fail('Unexpected notification failure')});try{await worker.tick();}finally{await worker.stop();}assert.equal(sent,0);
    });
    await t.test('cancelling a paid card order keeps its coupon use, however often the cancel is repeated',async()=>{
      await saveCoupon(db,{code:'PAID5',revision:0,enabled:true,discount:{type:'fixed',amountMinor:500},scope:{type:'all'},minimumMinor:0,startsAt:null,endsAt:null,maximumUses:5,perCustomerLimit:1},'synthetic');
      const base=await intent(),shopper=String(new ObjectId());
      await db.collection('products').updateOne({_id:new ObjectId(base.items[0]!.productId)},{$set:{productType:'general',contentReviewed:true}});
      const body={customer,items:base.items,couponCode:'PAID5'};
      const input={...base,couponCode:'PAID5',acceptedQuoteHash:quoteHash(await commerce.quote(body,shopper))};
      const started=await payments.start(input,shopper),doc=await order(started.orderId);pay(await remoteFor(started.orderId));await payments.status({idempotencyKey:input.idempotencyKey});
      const uses=async()=>({total:(await db.collection<{_id:string;uses:number}>('checkout_coupons').findOne({_id:'PAID5'}))!.uses,customer:(await db.collection<{_id:string;count:number}>('coupon_customer_uses').findOne({_id:'PAID5:'+shopper}))!.count});
      assert.deepEqual(await uses(),{total:1,customer:1});
      for(let attempt=0;attempt<3;attempt++)await commerce.transition(String(doc._id),{ status: 'cancelled', cancelReason: 'other' },admin);
      await payments.reconcile();await payments.reconcile();await commerce.transition(String(doc._id),{ status: 'cancelled', cancelReason: 'other' },admin);
      assert.equal((await order(started.orderId)).status,'cancelled');assert.deepEqual(await uses(),{total:1,customer:1});
    });
    await t.test('a short supply refunds only the difference, after dispatch, once, and survives a provider outage',async()=>{
      async function paidOrder(){
        const base=await intent(),input={...base,items:[{productId:base.items[0]!.productId,quantity:2}]};
        const {acceptedQuoteHash:_ignored,...plain}=input;void _ignored;
        const started=await payments.start({...plain,acceptedQuoteHash:quoteHash((await commerce.quote({customer,items:input.items})))});
        const remote=await remoteFor(started.orderId);pay(remote);await payments.status({idempotencyKey:input.idempotencyKey});
        const doc=await order(started.orderId);
        return{id:String(doc._id),doc,input,remote,orderId:started.orderId,productId:input.items[0]!.productId};
      }
      const one=(productId:string)=>({revision:0,items:[{productId,quantity:1}],reason:'Only one in stock',customerAgreed:true});
      const first=await paidOrder();assert.equal(first.doc.totals.totalMinor,4000);
      partialCalls.length=0;const fullCalls=refundCalls;
      await commerce.adjust(first.id,one(first.productId),admin);
      await payments.reconcile();
      // Nothing moves before dispatch, so the order stays fulfillable.
      assert.equal(partialCalls.length,0);assert.equal((await order(first.orderId)).payment.state,'paid');
      await commerce.transition(first.id,{status:'confirmed'},admin);await commerce.transition(first.id,{status:'packed'},admin);
      partialOutage=true;
      assert.equal((await commerce.transition(first.id,{status:'dispatched',billno:'55555',billamount:20},admin)).status,'dispatched');
      assert.equal((await order(first.orderId)).payment.partialRefund.state,'requested');
      partialOutage=false;await payments.reconcile();await payments.reconcile();
      const settled=await order(first.orderId);
      assert.equal(settled.payment.partialRefund.state,'sent');assert.equal(settled.payment.state,'partially_refunded');assert.equal(settled.status,'dispatched');
      assert.deepEqual([...new Set(partialCalls.map(call=>`${call.amount} ${call.key}`))],[`2000 almina-live-partial-${settled.payment.attemptId}-1`]);
      assert.equal(partialCalls.length,2);assert.equal(refundCalls,fullCalls);assert.equal(await stock(first.input),3);
      assert.equal((await db.collection('order_outbox').findOne({orderId:settled._id,type:'dispatch'}))!.state,'pending');

      // Cancelling an adjusted order still returns the whole payment and only the unit that was held.
      const second=await paidOrder();
      await commerce.adjust(second.id,one(second.productId),admin);
      await commerce.transition(second.id,{ status: 'cancelled', cancelReason: 'other' },admin);
      await payments.reconcile();await payments.reconcile();
      assert.equal((await order(second.orderId)).status,'cancelled');assert.equal((await order(second.orderId)).payment.state,'refunded');
      assert.equal(partialCalls.length,2);assert.equal(await stock(second.input),4);
    });
  }finally{assert.match(db.databaseName,/^almina_live_test_[a-f0-9]{32}$/);await db.dropDatabase();await client.close();}
});
