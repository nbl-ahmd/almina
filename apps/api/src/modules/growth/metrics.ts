import { effectiveStage } from '../orders/effective.js';
import { activityReport } from './activity.js';
import { orderSources } from './order-sources.js';
import type { Db,Document } from 'mongodb';
import { z } from 'zod';
import { HttpError } from '../../errors.js';
import { placedOrderFilter } from '../orders/visibility.js';

const querySchema=z.object({days:z.coerce.number().int().refine(value=>[7,30,90].includes(value))}).strict();
const emptySummary=()=>({orders:0,revenueMinor:0,averageOrderMinor:0,completed:0,cancelled:0});

/** Aggregated commerce reporting. Customer and delivery PII never leaves this module. */
export async function growthMetrics(db:Db,raw:unknown,now=new Date()){
 const parsed=querySchema.safeParse(raw);if(!parsed.success)throw new HttpError(400,'INVALID_REQUEST');
 const days=parsed.data.days,period=days*86400000,end=new Date(now),start=new Date(end.getTime()-period),previousStart=new Date(start.getTime()-period);
 const base={...placedOrderFilter,schemaVersion:2,createdAt:{$gte:start,$lt:end}};
 const previous={...placedOrderFilter,schemaVersion:2,createdAt:{$gte:previousStart,$lt:start}};
 const aggregate=(filter:Record<string,unknown>)=>db.collection('orders').aggregate<Document>([
  {$match:filter},effectiveStage,{$group:{_id:null,orders:{$sum:1},revenueMinor:{$sum:{$ifNull:['$totals.totalMinor',0]}},completed:{$sum:{$cond:[{$eq:['$status','dispatched']},1,0]}},cancelled:{$sum:{$cond:[{$eq:['$status','cancelled']},1,0]}}}},
 ],{maxTimeMS:5000}).toArray();
 const cohortStart=new Date(end.getTime()-90*86400000);
 const [currentRows,previousRows,dailyRows,topRows,cohortRows,economicsRows,activity,sources]=await Promise.all([
  aggregate(base),aggregate(previous),
  db.collection('orders').aggregate<Document>([{$match:base},effectiveStage,{$group:{_id:{$dateToString:{format:'%Y-%m-%d',date:'$createdAt',timezone:'UTC'}},orders:{$sum:1},revenueMinor:{$sum:{$ifNull:['$totals.totalMinor',0]}}}},{$sort:{_id:1}}],{maxTimeMS:5000}).toArray(),
  db.collection('orders').aggregate<Document>([{$match:base},effectiveStage,{$set:{_reportLines:{$ifNull:['$lines','$totals.lines']}}},{$unwind:'$_reportLines'},{$group:{_id:{productId:'$_reportLines.productId',name:'$_reportLines.name'},quantity:{$sum:{$ifNull:['$_reportLines.quantity',0]}},revenueMinor:{$sum:{$ifNull:['$_reportLines.lineTotalMinor',0]}}}},{$sort:{quantity:-1,revenueMinor:-1}},{$limit:8}],{maxTimeMS:5000}).toArray(),
  db.collection('orders').aggregate<Document>([
   {$match:{schemaVersion:2,status:'dispatched',createdAt:{$gte:cohortStart,$lt:end}}},
   {$set:{_customerKey:{$ifNull:['$customerEmailKey',{$cond:[{$eq:[{$type:'$customer.email'},'string']},{$toLower:'$customer.email'},null]}]}}},
   {$match:{_customerKey:{$type:'string',$ne:''}}},
   {$group:{_id:'$_customerKey',firstFulfilledOrder:{$min:'$createdAt'},fulfilledOrders:{$sum:1}}},
   {$group:{_id:{$dateToString:{format:'%Y-%m',date:'$firstFulfilledOrder',timezone:'UTC'}},customers:{$sum:1},repeatCustomers:{$sum:{$cond:[{$gt:['$fulfilledOrders',1]},1,0]}},repeatOrders:{$sum:{$max:[0,{$subtract:['$fulfilledOrders',1]}]}}}},
   {$sort:{_id:1}},{$project:{_id:0,month:'$_id',customers:1,repeatCustomers:1,repeatOrders:1}},
  ],{maxTimeMS:5000}).toArray(),
  db.collection('orders').aggregate<Document>([
   {$match:{...base,status:'dispatched'}},effectiveStage,
   {$lookup:{from:'order_costs',localField:'_id',foreignField:'_id',as:'_cost'}},
   {$set:{_cost:{$first:'$_cost'},_taxKnown:{$isNumber:'$totals.taxMinor'}}},
   {$group:{_id:null,dispatchedOrders:{$sum:1},taxUnknownOrders:{$sum:{$cond:['$_taxKnown',0,1]}},
    costedOrders:{$sum:{$cond:[{$and:[{$gt:['$_cost.revision',0]},'$_taxKnown']},1,0]}},
    netSalesMinor:{$sum:{$cond:[{$and:[{$gt:['$_cost.revision',0]},'$_taxKnown']},{$subtract:['$totals.totalMinor','$totals.taxMinor']},0]}},
    recordedCostsMinor:{$sum:{$cond:[{$and:[{$gt:['$_cost.revision',0]},'$_taxKnown']},{$add:['$_cost.productCostMinor','$_cost.fulfilmentCostMinor','$_cost.feesMinor']},0]}}}},
  ],{maxTimeMS:5000}).toArray(),
  activityReport(db,start,end),
  orderSources(db,start,end),
 ]);
 const summarize=(row?:Document)=>row?{orders:Number(row.orders)||0,revenueMinor:Number(row.revenueMinor)||0,averageOrderMinor:row.orders?Math.round(Number(row.revenueMinor)/Number(row.orders)):0,completed:Number(row.completed)||0,cancelled:Number(row.cancelled)||0}:emptySummary();
 const byDay=new Map(dailyRows.map(row=>[String(row._id),{orders:Number(row.orders),revenueMinor:Number(row.revenueMinor)}]));
 const daily=Array.from({length:Math.floor((Date.UTC(end.getUTCFullYear(),end.getUTCMonth(),end.getUTCDate())-Date.UTC(start.getUTCFullYear(),start.getUTCMonth(),start.getUTCDate()))/86400000)+1},(_,index)=>{const date=new Date(start.getTime()+index*86400000),key=date.toISOString().slice(0,10);return {date:key,...(byDay.get(key)??{orders:0,revenueMinor:0})};});
 const econ=economicsRows[0];
 const economics={dispatchedOrders:Number(econ?.dispatchedOrders??0),costedOrders:Number(econ?.costedOrders??0),taxUnknownOrders:Number(econ?.taxUnknownOrders??0),netSalesMinor:Number(econ?.netSalesMinor??0),recordedCostsMinor:Number(econ?.recordedCostsMinor??0),contributionMinor:econ?.costedOrders?Number(econ.netSalesMinor)-Number(econ.recordedCostsMinor):null};
 return {...activity,economics,orderSources:sources,days,from:start.toISOString(),to:end.toISOString(),current:summarize(currentRows[0]),previous:summarize(previousRows[0]),daily,
  topProducts:topRows.map(row=>({productId:String(row._id?.productId??''),name:String(row._id?.name??'Product'),quantity:Number(row.quantity)||0,revenueMinor:Number(row.revenueMinor)||0})),
  cohorts:cohortRows.map(row=>({month:String(row.month),customers:Number(row.customers)||0,repeatCustomers:Number(row.repeatCustomers)||0,repeatOrders:Number(row.repeatOrders)||0}))};
}
