import { z } from "zod";
import webpush from "web-push";
import { prisma } from "@/lib/prisma";
import { providerFailure } from "@/lib/operations/incidents";
export const PUSH_CONSENT_VERSION="push-topics-v1";
export const topicsSchema=z.object({updates:z.boolean(),recommendations:z.boolean(),fortune:z.boolean()}).strict();
export const subscriptionSchema=z.object({installationId:z.string().uuid(),endpoint:z.string().url().max(2048),keys:z.object({p256dh:z.string().regex(/^[A-Za-z0-9_-]{87,100}$/),auth:z.string().regex(/^[A-Za-z0-9_-]{20,32}$/)}).strict(),expirationTime:z.number().nullable(),topics:topicsSchema,characterIds:z.array(z.string().cuid()).max(30),maxWeekly:z.number().int().min(0).max(2),fortuneHour:z.number().int().min(0).max(23).nullable(),consentVersion:z.literal(PUSH_CONSENT_VERSION)}).strict();
export function validPushEndpoint(value:string){try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password&&(!u.port||u.port==="443")&&["fcm.googleapis.com","updates.push.services.mozilla.com","web.push.apple.com"].some(host=>u.hostname===host||u.hostname.endsWith(`.${host}`));}catch{return false;}}
export async function registerPush(userId:string,input:z.infer<typeof subscriptionSchema>){
  if(!validPushEndpoint(input.endpoint))throw new Error("push_endpoint_invalid");
  if(!Object.values(input.topics).some(Boolean))throw new Error("push_consent_required");
  if(input.topics.fortune&&input.fortuneHour===null)throw new Error("push_time_required");
  if (!input.characterIds.length && input.topics.updates) input = { ...input, characterIds: [...new Set((await prisma.characterConversation.findMany({ where: { userId }, select: { characterVersionId: true }, take: 30 })).map(c => c.characterVersionId))] };
  const characters=await prisma.characterVersion.count({where:{id:{in:input.characterIds},character:{world:{status:"active"}}}});if(characters!==new Set(input.characterIds).size)throw new Error("push_character_invalid");
  return prisma.$transaction(async tx=>{
    // A browser endpoint can belong to one account at a time. Explicit consent
    // on the new account atomically retires the old association and queued jobs.
    const old=await tx.pushInstallation.findMany({where:{OR:[{endpoint:input.endpoint},{installationId:input.installationId}]}});
    for(const prior of old)await tx.pushInstallation.delete({where:{id:prior.id}});
    return tx.pushInstallation.create({data:{userId,installationId:input.installationId,endpoint:input.endpoint,p256dh:input.keys.p256dh,auth:input.keys.auth,expirationTime:input.expirationTime?new Date(input.expirationTime):null,topics:input.topics,characterIds:input.characterIds,maxWeekly:input.maxWeekly,fortuneHour:input.fortuneHour,consentVersion:PUSH_CONSENT_VERSION}});
  });
}
export async function withdrawPush(userId:string,installationId?:string){await prisma.$transaction(async tx=>{const where={userId,...(installationId?{installationId}:{})};const installations=await tx.pushInstallation.findMany({where,select:{id:true}});await tx.pushInstallation.updateMany({where,data:{active:false,withdrawnAt:new Date(),topics:{updates:false,recommendations:false,fortune:false}}});await tx.pushJob.updateMany({where:{installationId:{in:installations.map(i=>i.id)},status:{in:["queued","retry"]}},data:{status:"cancelled"}});});}
export function nextAllowedPush(now:Date,topic:string,fortuneHour:number|null){const local=new Date(now.getTime()+9*3600000);const hour=local.getUTCHours();if(topic==="fortune"&&fortuneHour!==null)return hour===fortuneHour;return hour>=8&&hour<23;}
export async function queueContentUpdate(worldVersionId:string){
  const world=await prisma.characterWorldVersion.findFirst({where:{id:worldVersionId,status:"active",world:{status:"active"}},include:{world:{include:{characters:{include:{versions:true}}}}}});if(!world)return 0;
  const ids=world.world.characters.flatMap(c=>c.versions.map(v=>v.id));
  const installs=await prisma.pushInstallation.findMany({where:{active:true,characterIds:{hasSome:ids},consentAt:{lt:world.publishedAt??world.createdAt}}});let count=0;
  for(const i of installs){if(!(i.topics as {updates?:boolean}).updates)continue;const user=await prisma.characterUser.findUnique({where:{id:i.userId},include:{acquisitionEndpoint:true}});if(!user?.acquisitionEndpoint)continue;
    await prisma.pushJob.upsert({where:{dedupeKey:`update:${i.id}:${world.id}`},update:{},create:{installationId:i.id,dedupeKey:`update:${i.id}:${world.id}`,topic:"updates",contentId:world.id,targetPath:`/e/${user.acquisitionEndpoint.publicId}/character?world=${world.id}`,scheduledAt:new Date()}});count++;}
  const recommendations=await prisma.pushInstallation.findMany({where:{active:true,consentAt:{lt:world.publishedAt??world.createdAt},NOT:{characterIds:{hasSome:ids}}}});
  for(const i of recommendations){if(!(i.topics as {recommendations?:boolean}).recommendations||!i.characterIds.length)continue;
    const interests=await prisma.characterVersion.findMany({where:{id:{in:i.characterIds}},include:{character:{include:{world:{include:{versions:{where:{status:"active"},take:1}}}}}}});
    const tags=(v:unknown)=>typeof v==="object"&&v!==null?Object.entries(v).filter(([k])=>["mood","genre","style"].includes(k)).map(([,x])=>String(x)):[];
    const target=tags(world.tags);if(!target.length||!interests.some(c=>c.character.world.versions.some(v=>tags(v.tags).some(t=>target.includes(t)))))continue;
    const user=await prisma.characterUser.findUnique({where:{id:i.userId},include:{acquisitionEndpoint:true}});if(!user?.acquisitionEndpoint)continue;
    await prisma.pushJob.upsert({where:{dedupeKey:`recommendation:${i.id}:${world.id}`},update:{},create:{installationId:i.id,dedupeKey:`recommendation:${i.id}:${world.id}`,topic:"recommendations",contentId:world.id,targetPath:`/e/${user.acquisitionEndpoint.publicId}/character?world=${world.id}`,scheduledAt:new Date()}});count++;
  }
  return count;
}
export async function tickPushWorker(sender:typeof webpush.sendNotification=webpush.sendNotification){
  const publicKey=process.env.VAPID_PUBLIC_KEY,privateKey=process.env.VAPID_PRIVATE_KEY;if(!publicKey||!privateKey||process.env.PUSH_ENABLED!=="true")return;
  const now=new Date();
  await prisma.pushJob.updateMany({where:{status:"sending",leaseUntil:{lt:now}},data:{status:"uncertain",errorCode:"worker_interrupted"}}); // no silent duplicate after ambiguous acceptance
  const recent=await prisma.characterWorldVersion.findMany({where:{status:"active",publishedAt:{gte:new Date(Date.now()-7*86400000)}},select:{id:true},take:30});for(const world of recent)await queueContentUpdate(world.id);
  const fortune=await prisma.pushInstallation.findMany({where:{active:true,fortuneHour:{not:null}}});
  for(const i of fortune){if(!(i.topics as {fortune?:boolean}).fortune||!nextAllowedPush(now,"fortune",i.fortuneHour))continue;const u=await prisma.characterUser.findUnique({where:{id:i.userId},include:{acquisitionEndpoint:true}});if(!u?.acquisitionEndpoint)continue;const day=now.toLocaleDateString("en-CA",{timeZone:"Asia/Seoul"});await prisma.pushJob.upsert({where:{dedupeKey:`fortune:${i.id}:${day}`},update:{},create:{installationId:i.id,dedupeKey:`fortune:${i.id}:${day}`,topic:"fortune",targetPath:`/e/${u.acquisitionEndpoint.publicId}/fortune`,scheduledAt:now}});}
  const candidates=await prisma.pushJob.findMany({where:{status:{in:["queued","retry"]},scheduledAt:{lte:now}},take:20,orderBy:{scheduledAt:"asc"}});
  for(const job of candidates){
    const installation=await prisma.pushInstallation.findUnique({where:{id:job.installationId}});
    if(!installation?.active||installation.expirationTime&&installation.expirationTime<=now||!(installation.topics as Record<string,boolean>)[job.topic]){await prisma.pushJob.update({where:{id:job.id},data:{status:"cancelled"}});continue;}
    if(!nextAllowedPush(now,job.topic,installation.fortuneHour))continue;
    if(job.contentId&&!await prisma.characterWorldVersion.count({where:{id:job.contentId,status:"active"}})){await prisma.pushJob.update({where:{id:job.id},data:{status:"cancelled"}});continue;}
    const claimed=await prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM push_installations WHERE id=${installation.id} FOR UPDATE`;
      const count=await tx.pushJob.count({where:{installationId:installation.id,topic:{not:"fortune"},status:{in:["accepted","sending","uncertain"]},OR:[{status:"uncertain"},{acceptedAt:{gte:new Date(Date.now()-7*86400000)}},{acceptedAt:null,leaseUntil:{gte:new Date(Date.now()-7*86400000)}}]}});
      if(job.topic!=="fortune"&&count>=installation.maxWeekly)return {count:0};
      return tx.pushJob.updateMany({where:{id:job.id,status:{in:["queued","retry"]}},data:{status:"sending",leaseUntil:new Date(Date.now()+60000),attempts:{increment:1}}});
    });if(!claimed.count)continue;
    try{
      // One last consent read immediately before transport; payload never contains
      // venue, room, private messages, personal names or invented events.
      const current=await prisma.pushInstallation.findUnique({where:{id:installation.id}});if(!current?.active||!(current.topics as Record<string,boolean>)[job.topic]){await prisma.pushJob.update({where:{id:job.id},data:{status:"cancelled"}});continue;}
      await sender({endpoint:current.endpoint,keys:{p256dh:current.p256dh,auth:current.auth}},JSON.stringify({title:"POINT",body:job.topic==="fortune"?"오늘의 운세를 확인해 보세요.":job.topic==="recommendations"?"관심 취향과 비슷한 새 캐릭터를 만나보세요.":"관심 캐릭터의 새 이야기가 도착했어요.",url:job.targetPath,jobId:job.id}),{TTL:3600,timeout:15000,vapidDetails:{subject:process.env.POINT_PUBLIC_ORIGIN??"https://point-web-production-1b11.up.railway.app",publicKey,privateKey}});
      await prisma.pushJob.update({where:{id:job.id},data:{status:"accepted",acceptedAt:new Date(),leaseUntil:null}});
    }catch(error){const status=(error as {statusCode?:number}).statusCode;
      if(status===404||status===410)await prisma.pushInstallation.update({where:{id:installation.id},data:{active:false,withdrawnAt:new Date()}});
      await prisma.pushJob.update({where:{id:job.id},data:{status:status===404||status===410?"expired":status===429&&job.attempts<2?"retry":"uncertain",scheduledAt:new Date(Date.now()+3600000),leaseUntil:null,errorCode:status?`http_${status}`:"transport_uncertain"}});
      if(status!==404&&status!==410)await providerFailure("push","push_delivery_failure");
    }
  }
}
