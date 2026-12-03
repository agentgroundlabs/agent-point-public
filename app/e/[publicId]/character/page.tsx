import { resolveVenueEndpoint } from "@/lib/endpoint";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCharacterFeed } from "@/lib/character/worlds";
import { CharacterExperience } from "./character-experience";

export const dynamic = "force-dynamic";

export default async function CharacterPage({
  params,
  searchParams,
}: {
  params: Promise<{ publicId: string }>;
  searchParams: Promise<{ guide?: string; world?: string }>;
}) {
  const { publicId } = await params;
  const { guide, world } = await searchParams;
  const canonical = await resolveVenueEndpoint(publicId);
  if (!canonical) notFound();
  const [endpoint, feed] = await Promise.all([
    prisma.endpoint.findFirst({
      where: { publicId: canonical.publicId, status: "active" },
      select: { id: true, publicId: true, code: true, displayName: true, site: { select: { name: true } } },
    }),
    getCharacterFeed(),
  ]);
  if (!endpoint || feed.length === 0) notFound();
  const initialGuide = ["luna", "leo", "moss"].includes(guide ?? "") ? guide : undefined;
  return <CharacterExperience endpoint={endpoint} initialFeed={feed} initialGuide={initialGuide} initialWorld={world && feed.some(f=>f.worldVersionId===world)?world:undefined} />;
}
