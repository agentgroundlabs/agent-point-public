import {NextRequest,NextResponse} from "next/server";
import {requireCharacterAccount} from "@/lib/character/auth";
import {characterApiError} from "@/lib/character/http";
import {prisma} from "@/lib/prisma";
import {registerPush,subscriptionSchema,withdrawPush,PUSH_CONSENT_VERSION} from "@/lib/push/service";
export async function GET(){try{const a=await requireCharacterAccount();const subscriptions=await prisma.pushInstallation.findMany({where:{userId:a.userId,active:true},select:{installationId:true,topics:true,maxWeekly:true,fortuneHour:true,characterIds:true}});return NextResponse.json({enabled:process.env.PUSH_ENABLED==="true"&&Boolean(process.env.VAPID_PUBLIC_KEY&&process.env.VAPID_PRIVATE_KEY),publicKey:process.env.VAPID_PUBLIC_KEY??null,consentVersion:PUSH_CONSENT_VERSION,subscriptions});}catch(e){return characterApiError(e);}}
export async function POST(request:NextRequest){try{const a=await requireCharacterAccount();if(process.env.PUSH_ENABLED!=="true"||!process.env.VAPID_PRIVATE_KEY)return NextResponse.json({error:"push_unavailable"},{status:503});const v=subscriptionSchema.safeParse(await request.json().catch(()=>null));if(!v.success)return NextResponse.json({error:"invalid_request"},{status:400});await registerPush(a.userId,v.data);return NextResponse.json({registered:true});}catch(e){return characterApiError(e);}}
export async function DELETE(){try{const a=await requireCharacterAccount();await withdrawPush(a.userId);return new NextResponse(null,{status:204});}catch(e){return characterApiError(e);}}
