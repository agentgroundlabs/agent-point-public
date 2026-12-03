import {createHash} from "node:crypto";
import {prisma}from"@/lib/prisma";
import {commerceConfig,PRICE_VERSION,quoteProduct}from"@/lib/commerce/catalog";
import {lockWallet}from"@/lib/commerce/wallet";
export function autoSceneAllowed(userId:string){return(process.env.AUTO_SCENE_TEST_USERS??'').split(',').includes(userId);}
export async function configureAutoScene(userId:string,input:{enabled:boolean;conversationId:string;productCode:'scene_illustration'|'scene_photo';maxPoints:number;priceVersion:string}){
 if(!autoSceneAllowed(userId))throw Error('feature_unavailable');if(input.priceVersion!==PRICE_VERSION)throw Error('price_confirmation_required');quoteProduct(input.productCode);
 const environment=commerceConfig().mode==='trial'?'trial':commerceConfig().environment;
 return prisma.$transaction(async tx=>{await lockWallet(tx,userId);const c=await tx.characterConversation.findFirst({where:{id:input.conversationId,userId}});if(!c)throw Error('conversation_not_found');
 const old=await tx.autoSceneSession.findUnique({where:{userId_environment:{userId,environment}}});
 if(old){const usage=await tx.productUsage.aggregate({where:{sessionId:old.id,status:{in:['reserved','committed']}},_sum:{points:true}});if((usage._sum.points??0)>input.maxPoints)throw Error('session_limit_below_usage');}
 return tx.autoSceneSession.upsert({where:{userId_environment:{userId,environment}},create:{...input,userId,environment,consentAt:new Date()},update:{...input,consentAt:new Date()}});
 });
}
export function meaningfulSceneFingerprint(text:string){
 // Only explicit place/clothing/action changes are candidates; no every-N-turn rule.
 const matches=text.match(/(?:검은|하얀|빨간|파란|흰|검정|새)[^.!?\n]{0,15}(?:코트|옷|원피스|셔츠|재킷)|(?:우산|비가|눈이|카페로|공원으로|밖으로|집으로|산책|갈아입|입고 나와|장소를 바)/g);
 return matches?.length?createHash('sha256').update(matches.sort().join('|')).digest('hex'):null;
}
export async function suggestAutomaticScene(userId:string,conversationId:string,sceneMessageId:string,userText:string){
 if(!autoSceneAllowed(userId))return;const environment=commerceConfig().mode==='trial'?'trial':commerceConfig().environment;
 const state=await prisma.autoSceneSession.findUnique({where:{userId_environment:{userId,environment}}});if(!state?.enabled||state.conversationId!==conversationId||state.priceVersion!==PRICE_VERSION)return;
 const fingerprint=meaningfulSceneFingerprint(userText);if(!fingerprint||fingerprint===state.lastFingerprint||state.lastSuggestedAt&&Date.now()-state.lastSuggestedAt.getTime()<120000)return;
 const claimed=await prisma.autoSceneSession.updateMany({where:{id:state.id,enabled:true,lastFingerprint:state.lastFingerprint},data:{lastFingerprint:fingerprint,lastSuggestedAt:new Date()}});if(!claimed.count)return;
 const {enqueueSceneImage}=await import('./images');try{await enqueueSceneImage({userId,conversationId,sceneMessageId,clientRequestId:crypto.randomUUID(),requestKind:'button',priceVersion:PRICE_VERSION,productCode:state.productCode as 'scene_photo'|'scene_illustration'});}catch{await prisma.autoSceneSession.update({where:{id:state.id},data:{enabled:false}});}
}
