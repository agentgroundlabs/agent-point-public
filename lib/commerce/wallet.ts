import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getCharacterConfig } from "@/lib/character/config";
import { commerceConfig, quoteProduct, type ProductCode } from "./catalog";
export type Tx = Omit<typeof prisma, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">;
export const ledgerKey = (value: string) => createHash("sha256").update(value).digest("hex");
export const trialGrantKey = (userId: string, day: string) => ledgerKey(`trial:${userId}:${day}`);
const dayKst = (now: Date) => now.toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
export const endOfKstDay = (day: string) => new Date(new Date(`${day}T00:00:00+09:00`).getTime()+86400000);
export async function lockWallet(tx: Tx, userId: string) {
  const rows = await tx.$queryRaw<Array<{id:string}>>`SELECT id FROM character_users WHERE id=${userId} FOR UPDATE`;
  if (!rows.length) throw new Error("account_required");
}
export async function ensureTrialLot(tx: Tx, userId: string, now = new Date()) {
  const day = dayKst(now); const grantKey = trialGrantKey(userId, day);
  let lot = await tx.pointLot.findUnique({ where: { grantKey } });
  if (!lot) {
    const issued = getCharacterConfig().trialPointsPerDay;
    lot = await tx.pointLot.create({data:{userId,environment:"trial",source:"trial",grantKey,issued,remaining:issued,expiresAt:endOfKstDay(day)}});
    await tx.pointEntry.create({data:{lotId:lot.id,key:`${grantKey}:grant`,kind:"grant",amount:issued}});
  }
  // Incremental import closes the rolling-deploy gap. New code creates usage
  // first; only legacy-only rows are imported, each under the account row lock.
  const rows = await tx.trialUsageLedger.findMany({where:{userId,dayKst:day,kind:"image"}});
  for (const row of rows) {
    const usage = await tx.productUsage.findUnique({where:{requestKey:row.reservationKey}});
    if (usage) {
      if (usage.priceVersion==="legacy-100-v1" && usage.status==="reserved" && row.status!=="reserved")
        await settleProduct(tx,row.reservationKey,row.status==="committed");
      continue;
    }
    if (!["reserved","committed"].includes(row.status)) continue;
    const current=await tx.pointLot.findUniqueOrThrow({where:{id:lot.id}});
    if(current.remaining-current.reserved<row.amount)throw new Error("wallet_migration_mismatch");
    await tx.pointLot.update({where:{id:lot.id},data:row.status==="committed"?{remaining:{decrement:row.amount}}:{reserved:{increment:row.amount}}});
    await tx.pointEntry.create({data:{lotId:lot.id,key:ledgerKey(`legacy:${row.id}`),kind:row.status==="committed"?"adjust_debit":"reserve",amount:row.amount,requestId:row.requestId}});
    await tx.productUsage.create({data:{userId,requestKey:row.reservationKey,requestId:row.requestId,productCode:"scene_illustration",priceVersion:"legacy-100-v1",points:row.amount,environment:"trial",status:row.status,completedAt:row.status==="committed"?new Date():null,allocations:[{lotId:lot.id,amount:row.amount}]}});
  }
  return tx.pointLot.findUniqueOrThrow({where:{id:lot.id}});
}

export async function expireLots(tx: Tx, userId: string, now = new Date()) {
  const lots = await tx.pointLot.findMany({ where:{userId,expiresAt:{lte:now},remaining:{gt:0}} });
  for(const lot of lots){const amount=lot.remaining-lot.reserved;if(amount<=0)continue;
    await tx.pointLot.update({where:{id:lot.id},data:{remaining:{decrement:amount}}});
    await tx.pointEntry.create({data:{lotId:lot.id,key:`expire:${lot.id}:${lot.remaining}`,kind:"expire",amount}});
  }
}
export async function reserveProduct(tx: Tx, input: { userId:string; requestId:string; requestKey:string; productCode:ProductCode; bundleUsageId?:string }) {
  await lockWallet(tx,input.userId);
  const existing=await tx.productUsage.findUnique({where:{requestKey:input.requestKey}});
  if(existing){if(existing.productCode!==input.productCode || existing.userId!==input.userId || existing.bundleUsageId!==(input.bundleUsageId??null))throw new Error("request_conflict");if(existing.status!=="released")return existing;throw new Error("request_already_released");}
  const q=quoteProduct(input.productCode);let points:number=q.points;const cfg=commerceConfig();
  if(input.bundleUsageId){const bundle=await tx.productUsage.findFirst({where:{id:input.bundleUsageId,userId:input.userId,status:"committed",productCode:"character_extra",environment:cfg.mode==="trial"?"trial":cfg.environment}});if(!bundle||input.productCode!=="chat_immersive")throw Error("bundle_unavailable");const used=await tx.productUsage.count({where:{bundleUsageId:bundle.id,status:{in:["reserved","committed"]}}});if(used>=bundle.includedReplies)throw Error("bundle_exhausted");points=0;}
  await ensureTrialLot(tx,input.userId);await expireLots(tx,input.userId);
  const environment=cfg.mode==="trial"?"trial":cfg.environment;
  const session=await tx.autoSceneSession.findUnique({where:{userId_environment:{userId:input.userId,environment}}});
  if(session?.enabled){const total=await tx.productUsage.aggregate({where:{sessionId:session.id,status:{in:["reserved","committed"]}},_sum:{points:true}});if((total._sum.points??0)+points>session.maxPoints)throw new Error("session_points_limit");}
  const lots=await tx.pointLot.findMany({where:{userId:input.userId,environment:cfg.mode==="trial"?"trial":{in:["trial",cfg.environment]},source:cfg.mode==="trial"||!cfg.paidSpending?{in:["trial","promotional"]}:undefined,OR:[{expiresAt:null},{expiresAt:{gt:new Date()}}]},orderBy:[{expiresAt:{sort:"asc",nulls:"last"}},{createdAt:"asc"}]});
  let left=points;const allocations:Array<{lotId:string;amount:number}>=[];
  for(const lot of lots){const amount=Math.min(left,lot.remaining-lot.reserved);if(amount<=0)continue;allocations.push({lotId:lot.id,amount});left-=amount;if(!left)break;}
  if(left)throw new Error("insufficient_points");
  for(const a of allocations){await tx.pointLot.update({where:{id:a.lotId},data:{reserved:{increment:a.amount}}});await tx.pointEntry.create({data:{lotId:a.lotId,key:ledgerKey(`${input.requestKey}:reserve:${a.lotId}`),kind:"reserve",amount:a.amount,requestId:input.requestId}});}
  return tx.productUsage.create({data:{...input,sessionId:session?.enabled?session.id:undefined,priceVersion:q.priceVersion,points,includedReplies:input.productCode==="character_extra"?q.replies:0,environment:cfg.mode==="trial"?"trial":cfg.environment,allocations}});
}
export async function settleProduct(tx: Tx, requestKey:string, success:boolean, resultId?:string) {
  const found=await tx.productUsage.findUnique({where:{requestKey}});if(!found)return; // untouched legacy before migration
  if(found.userId)await lockWallet(tx,found.userId);
  const usage=await tx.productUsage.findUniqueOrThrow({where:{requestKey}});if(usage.status!=="reserved")return;
  const allocations=usage.allocations as Array<{lotId:string;amount:number}>;
  for(const a of allocations){await tx.pointLot.update({where:{id:a.lotId},data:{reserved:{decrement:a.amount},...(success?{remaining:{decrement:a.amount}}:{})}});await tx.pointEntry.create({data:{lotId:a.lotId,key:ledgerKey(`${requestKey}:${success?"commit":"release"}:${a.lotId}`),kind:success?"commit":"release",amount:a.amount,requestId:usage.requestId}});}
  await tx.productUsage.update({where:{id:usage.id},data:{status:success?"committed":"released",resultId,completedAt:new Date()}});
  if(usage.userId)await expireLots(tx,usage.userId);
}
export async function walletSummary(userId:string) {
  return prisma.$transaction(async tx=>{await lockWallet(tx,userId);await ensureTrialLot(tx,userId);await expireLots(tx,userId);const lots=await tx.pointLot.findMany({where:{userId}});const sum=(env:string)=>lots.filter(l=>l.environment===env).reduce((s,l)=>({available:s.available+l.remaining-l.reserved,reserved:s.reserved+l.reserved}),{available:0,reserved:0});return{trial:sum("trial"),paid:sum("live"),test:sum("test"),dailyGrant:getCharacterConfig().trialPointsPerDay,nextGrantAt:endOfKstDay(dayKst(new Date())).toISOString(),policyVersion:"trial-daily-300-existing-v1"};});
}
