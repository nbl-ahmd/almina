import { phoneInputSchema, isPhone, isUaeMobile, parsePhone } from '@almina/contracts';
import { deliveryPointSchema, orderStatusSchema, stripePaymentStateSchema } from '@almina/contracts';
import { customerOrderFilter } from './ownership.js';
import { randomBytes,randomInt,createHash,createHmac,timingSafeEqual } from 'node:crypto';
import { ObjectId,type Db,type Document } from 'mongodb';
import { createRemoteJWKSet,jwtVerify,type JWTVerifyGetKey } from 'jose';
import nodemailer from 'nodemailer';
import { customerEmailReady, usesResend, sendApplicationEmail } from '../notifications/provider.js';
import { z } from 'zod';
import { HttpError } from '../../errors.js';
import { stampTermsAcceptance, revokeWhatsappOnMobileChange } from './consent.js';
const orderStatuses=new Set<unknown>(orderStatusSchema.options),paymentStates=new Set<unknown>(stripePaymentStateSchema.options),paymentMethods=new Set<unknown>(['cash','card','stripe']),reviewStates=new Set<unknown>(['pending','approved','rejected']);
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
const emailSchema=z.string().trim().pipe(z.email().max(254)).transform(value=>value.toLowerCase());
const tokenSchema=z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const jwks=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'),{timeoutDuration:5000});
const sessionMs=30*86400000;
export const customerCookie=(development=false)=>development?'almina_customer':'__Host-almina_customer';
export function customerToken(cookie:string|undefined,development=false){const prefix=customerCookie(development)+'=';const parts=String(cookie??'').split(';').map(part=>part.trim()).filter(part=>part.startsWith(prefix));return parts.length===1&&tokenSchema.safeParse(parts[0]!.slice(prefix.length)).success?parts[0]!.slice(prefix.length):undefined;}
export function customerAuthOptions(){return {googleClientId:/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(process.env.CUSTOMER_GOOGLE_CLIENT_ID??'')?process.env.CUSTOMER_GOOGLE_CLIENT_ID:null,emailEnabled:Boolean(process.env.CUSTOMER_AUTH_SECRET&&process.env.CUSTOMER_AUTH_SECRET.length>=32&&customerEmailReady())};}
function codeHash(id:string,code:string){const secret=process.env.CUSTOMER_AUTH_SECRET;if(!secret||secret.length<32)throw new HttpError(503,'SERVICE_UNAVAILABLE');return createHmac('sha256',secret).update(id+':'+code).digest('hex');}
export async function requestEmailCode(db:Db,raw:unknown,deliver?:(email:string,code:string)=>Promise<void>){
 const parsed=z.object({email:emailSchema}).strict().safeParse(raw);if(!parsed.success)throw new HttpError(400,'INVALID_REQUEST');
 if(!deliver&&!customerAuthOptions().emailEnabled)throw new HttpError(503,'SERVICE_UNAVAILABLE');
 const email=parsed.data.email,emailHash=hash(email),now=new Date(),quotaId=emailHash+':'+Math.floor(Date.now()/3600000);
 const quota=await db.collection<Document&{_id:string}>('customer_auth_limits').findOneAndUpdate({_id:quotaId},{$inc:{count:1},$setOnInsert:{expiresAt:new Date(Date.now()+3600000)}},{upsert:true,returnDocument:'after'});
 if(!quota||quota.count>5)throw new HttpError(429,'RATE_LIMITED');
 const id=randomBytes(32).toString('base64url'),code=String(randomInt(100000,1000000));
 await db.collection<Document&{_id:string}>('customer_auth_codes').insertOne({_id:hash(id),email,emailHash,codeHash:codeHash(id,code),attempts:0,expiresAt:new Date(Date.now()+10*60000),createdAt:now});
 try {if(deliver)await deliver(email,code);else if(usesResend()){await sendApplicationEmail(db,{kind:'signin',to:email,eventId:id,variables:{CODE:code}});}else{const transport=nodemailer.createTransport({host:'smtp.office365.com',port:587,secure:false,requireTLS:true,auth:{user:process.env.CUSTOMER_EMAIL_USER,pass:process.env.CUSTOMER_EMAIL_PASSWORD},tls:{rejectUnauthorized:true,minVersion:'TLSv1.2'},connectionTimeout:4000,greetingTimeout:4000,socketTimeout:7000,disableFileAccess:true,disableUrlAccess:true,logger:false,debug:false});try{await transport.sendMail({from:process.env.CUSTOMER_EMAIL_USER,to:email,subject:'Your Al Mina sign-in code',text:`Your Al Mina Pharmacy sign-in code is ${code}. It expires in 10 minutes. Do not share this code. If you did not request it, ignore this email.`});}finally{transport.close();}}}catch{await db.collection<Document&{_id:string}>('customer_auth_codes').deleteOne({_id:hash(id)});throw new HttpError(503,'SERVICE_UNAVAILABLE');}
 return {challenge:id};
}
async function startSession(db:Db,email:string,provider:'email'|'google',googleSub?:string){
 // A deployed schema must enforce ownership uniqueness before any customer session exists.
 const indexes=await db.collection('customers').listIndexes().toArray();
 if(!indexes.some(index=>index.unique===true&&index.key.emailHash===1&&Object.keys(index.key).length===1))throw new HttpError(503,'SERVICE_UNAVAILABLE');
 if(googleSub){
  if(!indexes.some(index=>index.unique===true&&index.key.googleSub===1&&Object.keys(index.key).length===1&&index.partialFilterExpression?.googleSub?.$type==='string'))throw new HttpError(503,'SERVICE_UNAVAILABLE');
  // Never move purchases or overwrite a provider binding when a Google email changes.
  const linked=await db.collection('customers').findOne({googleSub},{projection:{emailHash:1},maxTimeMS:3000});
  if(linked&&linked.emailHash!==hash(email))throw new HttpError(403,'FORBIDDEN');
 }
 const key=hash(email),now=new Date();
 let customer;
 try{customer=await db.collection('customers').findOneAndUpdate({emailHash:key,disabled:{$ne:true},...(googleSub?{$or:[{googleSub:{$exists:false}},{googleSub}]}:{})},{$set:{email,verifiedAt:now,lastLoginAt:now,...(googleSub?{googleSub}:{})},$setOnInsert:{createdAt:now,marketingEmail:false,marketingWhatsapp:false,provider}},{upsert:true,returnDocument:'after'});}catch(error){if(error&&typeof error==='object'&&'code' in error&&error.code===11000)throw new HttpError(401,'UNAUTHORIZED');throw error;}
 if(!customer)throw new HttpError(503,'SERVICE_UNAVAILABLE');
 await stampTermsAcceptance(db,customer._id,now);
 const token=randomBytes(32).toString('base64url');
 await db.collection<Document&{_id:string}>('customer_sessions').insertOne({_id:hash(token),customerId:customer._id,createdAt:now,expiresAt:new Date(Date.now()+sessionMs)});
 return {token,customer:{id:String(customer._id),email:customer.email}};
}
export async function verifyEmailCode(db:Db,raw:unknown){const parsed=z.object({challenge:tokenSchema,code:z.string().regex(/^\d{6}$/)}).strict().safeParse(raw);if(!parsed.success)throw new HttpError(400,'INVALID_REQUEST');const value=parsed.data,id=hash(value.challenge);const record=await db.collection<Document&{_id:string}>('customer_auth_codes').findOneAndUpdate({_id:id,expiresAt:{$gt:new Date()},attempts:{$lt:5}},{$inc:{attempts:1}},{returnDocument:'after'});if(!record||!timingSafeEqual(Buffer.from(record.codeHash,'hex'),Buffer.from(codeHash(value.challenge,value.code),'hex')))throw new HttpError(401,'UNAUTHORIZED');const consumed=await db.collection<Document&{_id:string}>('customer_auth_codes').deleteOne({_id:id,codeHash:record.codeHash});if(consumed.deletedCount!==1)throw new HttpError(401,'UNAUTHORIZED');return startSession(db,record.email,'email');}
export async function googleSignIn(db:Db,raw:unknown,keySet:JWTVerifyGetKey=jwks){const parsed=z.object({idToken:z.string().min(100).max(10000)}).strict().safeParse(raw);const clientId=customerAuthOptions().googleClientId;if(!parsed.success)throw new HttpError(400,'INVALID_REQUEST');if(!clientId)throw new HttpError(503,'SERVICE_UNAVAILABLE');const payload=await verifyGoogleCredential(parsed.data.idToken,clientId,keySet);if(!googleEmailIsAuthoritative(payload))throw new HttpError(403,'FORBIDDEN');return startSession(db,emailSchema.parse(payload.email),'google',payload.sub);}
export async function customerIdentity(db:Db,token:string|undefined){if(!token)throw new HttpError(401,'UNAUTHORIZED');const session=await db.collection<Document&{_id:string}>('customer_sessions').findOne({_id:hash(token),expiresAt:{$gt:new Date()}},{maxTimeMS:3000});if(!session)throw new HttpError(401,'UNAUTHORIZED');const user=await db.collection('customers').findOne({_id:session.customerId,disabled:{$ne:true}},{maxTimeMS:3000});if(!user)throw new HttpError(401,'UNAUTHORIZED');const preferred=Array.isArray(user.addresses)?user.addresses.find((address:Document)=>address.isDefault)??user.addresses[0]:undefined;return {id:String(user._id),email:String(user.email),name:typeof user.name==='string'?user.name:String(preferred?.name??''),mobile:typeof user.mobile==='string'?user.mobile:String(preferred?.mobile??''),...(typeof user.mobile==='string'?typeof user.whatsapp==='string'?{whatsapp:user.whatsapp}:{}:typeof preferred?.whatsapp==='string'?{whatsapp:String(preferred.whatsapp)}:{}),marketingEmail:user.marketingEmail===true,marketingWhatsapp:user.marketingWhatsapp===true};}
export async function customerLogout(db:Db,token:string|undefined){if(token)await db.collection<Document&{_id:string}>('customer_sessions').deleteOne({_id:hash(token)});}
/** What the shopper is actually getting when staff could not supply everything: the same bill fields, plus what changed. */
function suppliedView(ordered:Document|undefined,adjustment:Document|undefined){
 const totals=adjustment?.totals;if(!ordered||!totals||!Array.isArray(totals.lines))return null;
 const now=new Map((totals.lines as Document[]).map(line=>[String(line.productId),Number(line.quantity)]));
 return {totals:{totalMinor:totals.totalMinor,deliveryFeeMinor:totals.deliveryFeeMinor,discountMinor:totals.discountMinor,lines:(totals.lines as Document[]).map(line=>({productId:line.productId,name:line.name,quantity:line.quantity,...(line.variantLabel?{variantLabel:line.variantLabel}:{}),lineTotalMinor:line.lineTotalMinor}))},
  changes:{differenceMinor:Number(adjustment!.refundMinor??0),lines:(ordered.lines??[]).flatMap((line:Document)=>{const supplied=now.get(String(line.productId))??0;return supplied<line.quantity?[{name:String(line.name),ordered:Number(line.quantity),supplied}]:[];})}};
}
/** The signed-in shopper's own orders for the account screens. Staff identities, addresses and contact details never leave:
 *  only statuses with their times, the shopper's payment choice, bill lines and their own review of each product. */
export async function customerOrders(db:Db,customer:{email:string;id?:string}):Promise<Document[]>{
 const rows=await db.collection('orders').find({...customerOrderFilter(customer.email),schemaVersion:2},{maxTimeMS:3000,projection:{channel:1,orderId:1,status:1,createdAt:1,'statusHistory.status':1,'statusHistory.at':1,'customer.payment':1,'payment.state':1,adjustment:1,
  'totals.totalMinor':1,'totals.deliveryFeeMinor':1,'totals.discountMinor':1,'totals.lines.productId':1,'totals.lines.name':1,'totals.lines.quantity':1,'totals.lines.variantLabel':1,'totals.lines.lineTotalMinor':1}}).sort({_id:-1}).limit(30).toArray();
 const reviewIds=customer.id?[...new Set(rows.flatMap(row=>(row.totals?.lines??[]).map((line:Document)=>customer.id+':'+String(line.productId))))] as string[]:[];
 const reviews=new Map(reviewIds.length?(await db.collection<Document&{_id:string}>('product_reviews').find({_id:{$in:reviewIds}},{maxTimeMS:3000,projection:{rating:1,moderation:1}}).toArray()).map(review=>[review._id,review]):[]);
 return rows.map(stored=>{
  const {customer:contact,payment,statusHistory,channel,adjustment,...row}:Document=stored;delete row._id;
  const supply=suppliedView(row.totals,adjustment);if(supply)Object.assign(row,supply);
  const timeline=Array.isArray(statusHistory)?statusHistory.flatMap((entry:Document)=>orderStatuses.has(entry?.status)&&entry.at instanceof Date?[{status:String(entry.status),at:entry.at}]:[]):[];
  const own=[...new Set((row.totals?.lines??[]).map((line:Document)=>String(line.productId)))].flatMap(productId=>{const review=reviews.get(customer.id+':'+productId);return review&&reviewStates.has(review.moderation)?[{productId:String(productId),rating:Number(review.rating),moderation:String(review.moderation)}]:[];});
  return {...row,...(channel==='wholesale'?{channel}:{}),...(timeline.length?{timeline}:{}),...(paymentMethods.has(contact?.payment)?{paymentMethod:String(contact!.payment)}:{}),...(paymentStates.has(payment?.state)?{paymentState:String(payment!.state)}:{}),...(own.length?{reviews:own}:{})};
 });
}
export { saveCustomerPreferences } from './consent.js';

/** Accepts what phoneInputSchema accepts and stores it as E.164. */
const storedPhone=phoneInputSchema.transform(value=>parsePhone(value)!);
/** The same switch as new orders. Off, the older web can still save what it always could; on, the phone must be a UAE
 *  mobile and a saved address needs a building or villa. */
const requireDetails=()=>process.env.CHECKOUT_REQUIRE_DETAILS==='true';
const storedContactPhone=z.string().trim().max(32)
 .refine(value=>requireDetails()?isUaeMobile(value):isPhone(value)||/^\+?[0-9]{9,15}$/.test(value))
 .transform(value=>parsePhone(value)??value);
/** A separate WhatsApp number equal to the phone is not kept: absent means "same as phone". */
function ownWhatsapp<T extends {mobile:string;whatsapp?:string|undefined}>(value:T){const {whatsapp,...rest}=value;return {...rest,...(whatsapp&&whatsapp!==value.mobile?{whatsapp}:{})};}
const addressSchema=z.object({coordinates:deliveryPointSchema.optional(),label:z.string().trim().min(1).max(40),name:z.string().trim().min(1).max(200),mobile:storedContactPhone,whatsapp:storedPhone.optional(),emirate:z.string().trim().min(1).max(200),city:z.string().trim().min(1).max(200),address:z.string().trim().min(1).max(1000),buildingname:z.string().trim().max(200).refine(value=>!requireDetails()||value.length>0).prefault(''),flatno:z.string().trim().max(200).default(''),note:z.string().trim().max(1000).default(''),maplink:z.union([z.literal(''),z.url().max(2048).refine(value=>value.startsWith('https://'))]).default(''),isDefault:z.boolean().default(false)}).strict();
const addressId=z.string().uuid();
export async function customerAddresses(db:Db,id:string){const row=await db.collection('customers').findOne({_id:new ObjectId(id)},{maxTimeMS:3000,projection:{addresses:1}});return Array.isArray(row?.addresses)?row.addresses.slice(0,10):[];}
export async function updateCustomerAddresses(db:Db,id:string,raw:unknown){
 const input=z.discriminatedUnion('operation',[z.object({operation:z.literal('add'),addressId,address:addressSchema}).strict(),z.object({operation:z.literal('update'),addressId,address:addressSchema}).strict(),z.object({operation:z.literal('delete'),addressId}).strict()]).safeParse(raw);
 if(!input.success)throw new HttpError(400,'INVALID_REQUEST');const customerId=new ObjectId(id),addresses=db.collection('customers');
 if(input.data.operation!=='delete')input.data.address=ownWhatsapp(input.data.address);
 if(input.data.operation==='add'){
  const row=await addresses.findOneAndUpdate({_id:customerId,$expr:{$lt:[{$size:{$ifNull:['$addresses',[]]}},10]},addresses:{$not:{$elemMatch:{id:input.data.addressId}}}},[{$set:{addresses:{$concatArrays:[{$map:{input:{$ifNull:['$addresses',[]]},as:'address',in:input.data.address.isDefault?{$mergeObjects:['$$address',{isDefault:false}]}:'$$address'}},[{id:input.data.addressId,...input.data.address,createdAt:new Date()}]]},updatedAt:'$$NOW'}}],{returnDocument:'after',projection:{addresses:1}});
  if(!row){const current=await addresses.findOne({_id:customerId},{projection:{addresses:1}});if(current?.addresses?.some((address:Document)=>address.id===input.data.addressId))return customerAddresses(db,id);throw new HttpError(409,'IDEMPOTENCY_CONFLICT');}
 }else if(input.data.operation==='delete'){
  await addresses.updateOne({_id:customerId},[{$set:{addresses:{$filter:{input:{$ifNull:['$addresses',[]]},as:'address',cond:{$ne:['$$address.id',input.data.addressId]}}},updatedAt:'$$NOW'}}]);
 }else{
  const result=await addresses.updateOne({_id:customerId,'addresses.id':input.data.addressId},[{$set:{addresses:{$map:{input:{$ifNull:['$addresses',[]]},as:'address',in:{$cond:[{$eq:['$$address.id',input.data.addressId]},{id:input.data.addressId,...input.data.address,createdAt:'$$address.createdAt'},input.data.address.isDefault?{$mergeObjects:['$$address',{isDefault:false}]}:'$$address']}}},updatedAt:'$$NOW'}}]);
  if(!result.matchedCount)throw new HttpError(404,'NOT_FOUND');
 }
 return customerAddresses(db,id);
}

export async function verifyGoogleCredential(token:string,clientId:string,keySet:JWTVerifyGetKey=jwks){
 let payload;try{payload=(await jwtVerify(token,keySet,{issuer:['https://accounts.google.com','accounts.google.com'],audience:clientId,algorithms:['RS256'],maxTokenAge:'10m'})).payload;}catch{throw new HttpError(401,'UNAUTHORIZED');}
 if(payload.email_verified!==true||typeof payload.exp!=='number'||typeof payload.sub!=='string'||!payload.sub.trim()||payload.sub.length>255||!emailSchema.safeParse(payload.email).success)throw new HttpError(401,'UNAUTHORIZED');return {...payload,sub:payload.sub,email:emailSchema.parse(payload.email)};
}

/** Google does not guarantee current ownership of a non-Gmail, non-Workspace mailbox. */
export function googleEmailIsAuthoritative(payload:{email:string;hd?:unknown}){return payload.email.toLowerCase().endsWith('@gmail.com')||(typeof payload.hd==='string'&&payload.hd.length>0);}

/** Contact details belong to the authenticated customer; email remains provider-verified. */
export async function saveCustomerProfile(db:Db,id:string,raw:unknown){
 const input=z.object({name:z.string().trim().min(1).max(200),mobile:storedContactPhone,whatsapp:storedPhone.optional()}).strict().safeParse(raw);
 if(!input.success)throw new HttpError(400,'INVALID_REQUEST');
 const profile=ownWhatsapp(input.data);
 const previous=await db.collection('customers').findOneAndUpdate({_id:new ObjectId(id),disabled:{$ne:true}},{$set:{...profile,updatedAt:new Date()},...(profile.whatsapp?{}:{$unset:{whatsapp:''}})},{projection:{mobile:1,whatsapp:1}});
 if(!previous)throw new HttpError(401,'UNAUTHORIZED');
 // WhatsApp consent belongs to the number messages go to, which may not be the phone.
 const number=profile.whatsapp??profile.mobile;
 if((previous.whatsapp??previous.mobile)!==number)await revokeWhatsappOnMobileChange(db,previous._id,number);
 return profile;
}
