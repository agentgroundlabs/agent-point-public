import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireCharacterAdmin } from "@/lib/character/admin-auth";
import { growthReport, saveGrowthSnapshot } from "@/lib/growth/report";
const query=z.object({scope:z.enum(['customer','test']).default('customer'),endDayKst:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()}).strict();
async function handle(request:NextRequest,save:boolean){
 const auth=requireCharacterAdmin(request);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});
 const parsed=query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
 if(!parsed.success)return NextResponse.json({error:'invalid_query'},{status:400});
 try{return NextResponse.json(await (save?saveGrowthSnapshot(parsed.data.scope,parsed.data.endDayKst):growthReport(parsed.data.scope,parsed.data.endDayKst)),{headers:{'cache-control':'no-store'}});}
 catch(error){const code=error instanceof Error?error.message:'';return NextResponse.json({error:['invalid_report_day','cannot_finalize_partial_day'].includes(code)?code:'growth_report_unavailable'},{status:['invalid_report_day','cannot_finalize_partial_day'].includes(code)?400:503});}
}
export async function GET(request:NextRequest){return handle(request,false);}
export async function POST(request:NextRequest){return handle(request,true);}
