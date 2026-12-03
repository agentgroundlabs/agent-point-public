import{NextRequest,NextResponse}from'next/server';import{requireCharacterAdmin}from'@/lib/character/admin-auth';import{commerceReport}from'@/lib/commerce/report';
export async function GET(r:NextRequest){const a=requireCharacterAdmin(r);if(!a.ok)return NextResponse.json({error:a.error},{status:a.status});return NextResponse.json(await commerceReport(),{headers:{'cache-control':'no-store'}});}
