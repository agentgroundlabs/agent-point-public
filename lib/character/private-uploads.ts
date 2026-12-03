import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {lockWallet} from '@/lib/commerce/wallet';
import sharp from 'sharp';import{prisma}from'@/lib/prisma';
export const UPLOAD_CONSENT='personal-photo-consent-v1';export const UPLOAD_MAX_BYTES=8*1024*1024;
function signature(userId:string,assetId:string,expires:number){const key=process.env.POINT_ADMIN_TOKEN;if(!key||key.length<32)throw Error('private_media_unavailable');return createHmac('sha256',createHmac('sha256',key).update('point-private-media-v1').digest()).update(`${userId}:${assetId}:${expires}`).digest('hex');}
export function uploadAccessUrl(userId:string,assetId:string){const expires=Date.now()+5*60000;return `/api/character/uploads/${assetId}?expires=${expires}&token=${signature(userId,assetId,expires)}`;}
export function validUploadToken(userId:string,assetId:string,expires:number,token:string){if(!Number.isSafeInteger(expires)||expires<Date.now()||expires>Date.now()+5*60000||!/[a-f0-9]{64}/.test(token)||token.length!==64)return false;const expected=signature(userId,assetId,expires);return timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(token,'hex'));}
export async function savePersonalUpload(userId:string,bytes:Buffer,consentVersion:string){
 if(consentVersion!==UPLOAD_CONSENT)throw Error('photo_consent_required');if(!bytes.length||bytes.length>UPLOAD_MAX_BYTES)throw Error('upload_too_large');
 if(!(bytes.subarray(0,3).equals(Buffer.from([0xff,0xd8,0xff]))||bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))))throw Error('upload_format_unsupported');
 const info=await sharp(bytes,{limitInputPixels:16_000_000}).metadata();if(!info.width||!info.height||info.width<128||info.height<128||(info.pages??1)>1)throw Error('upload_format_unsupported');
 // Re-encode without EXIF/GPS/ICC; retain no original filename or raw bytes.
 const clean=await sharp(bytes,{limitInputPixels:16_000_000}).rotate().resize({width:2048,height:2048,fit:'inside',withoutEnlargement:true}).png().toBuffer({resolveWithObject:true});
 return prisma.$transaction(async tx=>{await lockWallet(tx,userId);
 const count=await tx.characterAsset.count({where:{ownerUserId:userId,kind:'user_upload',expiresAt:{gt:new Date()}}});if(count>=3)throw Error('upload_limit');
 return tx.characterAsset.create({data:{ownerUserId:userId,kind:'user_upload',visibility:'private',mimeType:'image/png',data:clean.data,width:clean.info.width,height:clean.info.height,sizeBytes:clean.data.length,sha256:createHash('sha256').update(clean.data).digest('hex'),modelId:'user-provided',promptVersion:'private-upload-v1',policyVersion:UPLOAD_CONSENT,eligibilityStatus:'ineligible',expiresAt:new Date(Date.now()+24*3600000)}});
 });
}
export async function personalUpload(userId:string,id:string){const asset=await prisma.characterAsset.findFirst({where:{id,ownerUserId:userId,kind:'user_upload',visibility:'private',status:'active',expiresAt:{gt:new Date()}}});if(!asset)throw Error('upload_not_found');return asset;}
export async function expirePersonalUploads(){return prisma.characterAsset.deleteMany({where:{kind:'user_upload',expiresAt:{lte:new Date()}}});}
