import { createHash, randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { lockWallet } from "./wallet";
import { PRICE_VERSION, requirePayments, topups, type TopupCode, commerceConfig } from "./catalog";
import { type Payment, type PaymentProvider, tossProvider, PaymentProviderError } from "./toss";
import { providerFailure } from "@/lib/operations/incidents";

export async function createOrder(userId:string,productCode:TopupCode,requestId:string) {
  const cfg=requirePayments();const product=topups[productCode];if(!product)throw new Error("invalid_product");
  return prisma.$transaction(async tx=>{await lockWallet(tx,userId);
    const restored=await tx.passkeyCredential.count({where:{userId,revokedAt:null}})+await tx.recoveryCode.count({where:{userId,usedAt:null,revokedAt:null}});
    if(!restored)throw new Error("recovery_required");
    const requestKey=`order:${cfg.environment}:${userId}:${requestId}`;
    const prior=await tx.paymentOrder.findUnique({where:{requestKey}});if(prior){if(prior.productCode!==productCode)throw new Error("request_conflict");return prior;}
    return tx.paymentOrder.create({data:{id:`point_${cfg.environment}_${randomUUID().replaceAll("-","")}`,userId,requestKey,environment:cfg.environment,productCode,priceVersion:PRICE_VERSION,amount:product.amount,points:product.points,expiresAt:new Date(Date.now()+30*60000)}});
  });
}

export async function applyProviderPayment(orderId:string,payment:Payment,environment:string,expectedMid=process.env.TOSS_MID) {
  let recovery=0;
  const result=await prisma.$transaction(async tx=>{
    const pre=await tx.paymentOrder.findUniqueOrThrow({where:{id:orderId}});
    if(pre.userId)await lockWallet(tx,pre.userId);
    await tx.$queryRaw`SELECT id FROM payment_orders WHERE id=${orderId} FOR UPDATE`;
    const order=await tx.paymentOrder.findUniqueOrThrow({where:{id:orderId}});
    if(order.environment!==environment||payment.orderId!==order.id||payment.totalAmount!==order.amount||payment.currency!==order.currency||!expectedMid||payment.mId!==expectedMid||(order.paymentKey&&order.paymentKey!==payment.paymentKey))throw new Error("payment_verification_failed");
    if(payment.balanceAmount>order.amount)throw new Error("payment_verification_failed");
    const cancelled=(payment.cancels??[]).filter(c=>!c.cancelStatus||c.cancelStatus==="DONE").reduce((s,c)=>s+c.cancelAmount,0);
    if(cancelled>order.amount||order.amount-payment.balanceAmount!==cancelled)throw new Error("payment_verification_failed");
    // A fetched stale response cannot resurrect a cancelled/refunded payment.
    if(cancelled<order.refundedAmount)return order;
    const approved=["DONE","CANCELED","PARTIAL_CANCELED"].includes(payment.status);
    if(!approved){if(["DONE","PARTIAL_CANCELED","CANCELED","RECOVERY_REQUIRED"].includes(order.status))return order;
      return tx.paymentOrder.update({where:{id:order.id},data:{status:payment.status,paymentKey:payment.paymentKey,leaseUntil:null,nextReconcileAt:new Date(Date.now()+5*60000)}});}
    if(payment.method && !["카드","간편결제"].includes(payment.method))throw new Error("payment_method_unsupported");
    let lot=await tx.pointLot.findUnique({where:{grantKey:`payment:${order.id}`}});
    if(!lot){lot=await tx.pointLot.create({data:{userId:order.userId,environment:order.environment,source:"paid",grantKey:`payment:${order.id}`,issued:order.points,remaining:order.points,orderId:order.id}});await tx.pointEntry.create({data:{lotId:lot.id,key:`payment:${order.id}:grant`,kind:"grant",amount:order.points}});}
    const refunds=await tx.paymentRefund.findMany({where:{orderId,status:{in:["RESERVED","UNKNOWN"]}},orderBy:{createdAt:"asc"}});
    // Release refund holds before reflecting provider's confirmed cumulative cancellation.
    for(const refund of refunds){if(cancelled>=refund.baselineCancelled+refund.amount){await tx.pointLot.update({where:{id:lot.id},data:{reserved:{decrement:refund.amount}}});await tx.pointEntry.create({data:{lotId:lot.id,key:`refund:${refund.id}:release`,kind:"release",amount:refund.amount}});await tx.paymentRefund.update({where:{id:refund.id},data:{status:"DONE"}});}}
    lot=await tx.pointLot.findUniqueOrThrow({where:{id:lot.id}});
    const delta=cancelled-order.refundedAmount;
    if(delta>0){const available=Math.max(0,lot.remaining-lot.reserved);const reclaim=Math.min(available,delta);recovery=delta-reclaim;
      if(reclaim){await tx.pointLot.update({where:{id:lot.id},data:{remaining:{decrement:reclaim}}});await tx.pointEntry.create({data:{lotId:lot.id,key:`payment:${order.id}:cancel:${cancelled}`,kind:"refund",amount:reclaim}});}}
    const receipt=payment.receipt?.url;const receiptUrl=receipt&&/^https:\/\/([a-z0-9-]+\.)*(tosspayments\.com|toss\.im)\//.test(receipt)?receipt:undefined;
    return tx.paymentOrder.update({where:{id:order.id},data:{status:recovery||order.recoveryRequired?"RECOVERY_REQUIRED":payment.status,paymentKey:payment.paymentKey,refundedAmount:cancelled,recoveryRequired:{increment:recovery},receiptUrl,leaseUntil:null,nextReconcileAt:new Date(Date.now()+24*3600000),errorCode:null}});
  });
  if(recovery)await providerFailure("payments","paid_points_recovery_required");
  return result;
}
export async function confirmOrder(userId:string,input:{orderId:string;paymentKey:string;amount:number},provider?:PaymentProvider) {
  const cfg=requirePayments();
  const order=await prisma.$transaction(async tx=>{await lockWallet(tx,userId);await tx.$queryRaw`SELECT id FROM payment_orders WHERE id=${input.orderId} FOR UPDATE`;
    const order=await tx.paymentOrder.findFirst({where:{id:input.orderId,userId,environment:cfg.environment}});if(!order)throw new Error("order_not_found");
    if(order.amount!==input.amount||(order.paymentKey&&order.paymentKey!==input.paymentKey))throw new Error("payment_verification_failed");
    if(["DONE","PARTIAL_CANCELED","CANCELED","RECOVERY_REQUIRED"].includes(order.status))return order;
    if(order.leaseUntil&&order.leaseUntil>new Date())throw new Error("payment_in_progress");
    if(order.expiresAt<new Date()&&!order.paymentKey)throw new Error("order_expired");
    return tx.paymentOrder.update({where:{id:order.id},data:{status:"PENDING_RECONCILIATION",paymentKey:input.paymentKey,leaseUntil:new Date(Date.now()+60000),nextReconcileAt:new Date(Date.now()+60000)}});
  });
  if(["DONE","PARTIAL_CANCELED","CANCELED","RECOVERY_REQUIRED"].includes(order.status))return order;
  try{const result=await(provider??tossProvider(order.environment)).confirm({orderId:order.id,paymentKey:input.paymentKey,amount:order.amount},`confirm-${order.id}`);return await applyProviderPayment(order.id,result,order.environment);}
  catch(error){await prisma.paymentOrder.updateMany({where:{id:order.id,status:"PENDING_RECONCILIATION"},data:{leaseUntil:null,errorCode:error instanceof PaymentProviderError?error.code:"reconciliation_required",nextReconcileAt:new Date(Date.now()+60000)}});throw new Error("payment_reconciliation_pending");}
}
export async function reconcileOrder(orderId:string,provider?:PaymentProvider) {
  const order=await prisma.paymentOrder.findUniqueOrThrow({where:{id:orderId}});
  const result=await(provider??tossProvider(order.environment)).get(order.id);
  let reconciled = await applyProviderPayment(order.id,result,order.environment);
  const pending = await prisma.paymentRefund.findFirst({where:{orderId,status:{in:["RESERVED","UNKNOWN"]}}});
  if(pending && order.paymentKey && ["DONE","PARTIAL_CANCELED"].includes(reconciled.status) && Date.now()-pending.createdAt.getTime()<24*3600000){
    const cancelled=await(provider??tossProvider(order.environment)).cancel(order.paymentKey,pending.amount,`refund-${pending.id}`);
    reconciled=await applyProviderPayment(order.id,cancelled,order.environment);
  }
  if(pending && Date.now()-pending.createdAt.getTime()>=24*3600000) await providerFailure("payments","refund_manual_reconciliation_required");
  return reconciled;
}
export async function requestRefund(userId:string,orderId:string,amount:number,requestId:string,provider?:PaymentProvider) {
  const cfg=requirePayments();if(!Number.isSafeInteger(amount)||amount<=0)throw new Error("invalid_amount");
  const refund=await prisma.$transaction(async tx=>{await lockWallet(tx,userId);await tx.$queryRaw`SELECT id FROM payment_orders WHERE id=${orderId} FOR UPDATE`;
    const order=await tx.paymentOrder.findFirst({where:{id:orderId,userId,environment:cfg.environment}});if(!order?.paymentKey)throw new Error("order_not_refundable");
    const requestKey=`refund:${userId}:${requestId}`;const prior=await tx.paymentRefund.findUnique({where:{requestKey}});if(prior){if(prior.orderId!==orderId||prior.amount!==amount)throw new Error("request_conflict");return{refund:prior,order};}
    if(!["DONE","PARTIAL_CANCELED"].includes(order.status))throw new Error("order_not_refundable");
    if(await tx.paymentRefund.count({where:{orderId,status:{in:["RESERVED","UNKNOWN"]}}}))throw new Error("refund_in_progress");
    const lot=await tx.pointLot.findUniqueOrThrow({where:{grantKey:`payment:${order.id}`}});
    if(amount>lot.remaining-lot.reserved||amount>order.amount-order.refundedAmount)throw new Error("refund_exceeds_unused_points");
    const r=await tx.paymentRefund.create({data:{orderId,requestKey,amount,baselineCancelled:order.refundedAmount}});
    await tx.pointLot.update({where:{id:lot.id},data:{reserved:{increment:amount}}});await tx.pointEntry.create({data:{lotId:lot.id,key:`refund:${r.id}:reserve`,kind:"reserve",amount}});return{refund:r,order};
  });
  if(["DONE","FAILED"].includes(refund.refund.status) || Date.now()-refund.refund.createdAt.getTime()>=24*3600000)return refund.refund;
  try{const result=await(provider??tossProvider(refund.order.environment)).cancel(refund.order.paymentKey!,amount,`refund-${refund.refund.id}`);await applyProviderPayment(orderId,result,refund.order.environment);}
  catch(error){if(error instanceof PaymentProviderError&&!error.uncertain){await prisma.$transaction(async tx=>{await lockWallet(tx,userId);const r=await tx.paymentRefund.findUniqueOrThrow({where:{id:refund.refund.id}});if(!["RESERVED","UNKNOWN"].includes(r.status))return;const lot=await tx.pointLot.findUniqueOrThrow({where:{grantKey:`payment:${orderId}`}});await tx.pointLot.update({where:{id:lot.id},data:{reserved:{decrement:r.amount}}});await tx.pointEntry.create({data:{lotId:lot.id,key:`refund:${r.id}:release`,kind:"release",amount:r.amount}});await tx.paymentRefund.update({where:{id:r.id},data:{status:"FAILED",errorCode:error.code}});});}
    else await prisma.paymentRefund.updateMany({where:{id:refund.refund.id,status:"RESERVED"},data:{status:"UNKNOWN",errorCode:"reconciliation_required"}});
    await prisma.paymentOrder.update({where:{id:orderId},data:{nextReconcileAt:new Date(Date.now()+60000)}});
  }
  return prisma.paymentRefund.findUniqueOrThrow({where:{id:refund.refund.id}});
}
export async function ingestPaymentNotification(input:{orderId:string;eventType:string;createdAt:string}) {
  const cfg=commerceConfig();if(cfg.provider==="disabled")throw new Error("payments_disabled");
  const order=await prisma.paymentOrder.findFirst({where:{id:input.orderId,environment:cfg.environment}});if(!order)return;
  const dedupeKey=createHash("sha256").update(`${order.environment}:${input.orderId}:${input.eventType}:${input.createdAt}`).digest("hex");
  await prisma.paymentInbox.upsert({where:{dedupeKey},update:{},create:{dedupeKey,orderId:order.id,environment:order.environment,eventType:input.eventType}});
}
export async function tickPaymentWorker() {
  const cfg=commerceConfig();if(!["toss_test","toss_live"].includes(cfg.provider)||!cfg.keysValid)return;
  const inbox=await prisma.paymentInbox.findMany({where:{status:{in:["queued","retry"]},nextAttemptAt:{lte:new Date()},environment:cfg.environment},take:10});
  const orders=await prisma.paymentOrder.findMany({where:{environment:cfg.environment,paymentKey:{not:null},nextReconcileAt:{lte:new Date()},OR:[{leaseUntil:null},{leaseUntil:{lt:new Date()}}]},take:10});
  for(const id of new Set([...inbox.map(i=>i.orderId),...orders.map(o=>o.id)])){
    const lease=await prisma.paymentOrder.updateMany({where:{id,OR:[{leaseUntil:null},{leaseUntil:{lt:new Date()}}]},data:{leaseUntil:new Date(Date.now()+60000),attempts:{increment:1}}});if(!lease.count)continue;
    try{await reconcileOrder(id);await prisma.paymentInbox.updateMany({where:{orderId:id,status:{in:["queued","retry"]}},data:{status:"done"}});}
    catch{await prisma.paymentOrder.update({where:{id},data:{leaseUntil:null,nextReconcileAt:new Date(Date.now()+15*60000),errorCode:"reconciliation_required"}});await prisma.paymentInbox.updateMany({where:{orderId:id,status:{in:["queued","retry"]}},data:{status:"retry",attempts:{increment:1},nextAttemptAt:new Date(Date.now()+15*60000)}});await providerFailure("payments","payment_reconciliation_required");}
  }
}
