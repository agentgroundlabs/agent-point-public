import {redirect} from "next/navigation";
import {getCharacterAuth} from "@/lib/character/auth";
import {prisma} from "@/lib/prisma";
export const dynamic="force-dynamic";
export default async function HomePage(){const auth=await getCharacterAuth();const endpoint=await prisma.endpoint.findFirst({where:auth?.user.acquisitionEndpointId?{id:auth.user.acquisitionEndpointId}:{kind:"venue",status:"active"},select:{publicId:true}});if(endpoint)redirect(`/e/${endpoint.publicId}${auth?'/character':''}`);return <main className="shell"><section className="card"><h1>POINT 오픈 체험</h1><p>장소의 QR 또는 공유 링크로 시작할 수 있어요.</p></section></main>;}
