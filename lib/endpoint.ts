import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";

export const getEndpointLandingData = unstable_cache(
  async (publicId: string) => {
    const canonical = await resolveVenueEndpoint(publicId);
    if (!canonical) return null;
    return prisma.endpoint.findFirst({
      where: {
        publicId: canonical.publicId,
        status: "active",
      },
      select: {
        id: true,
        publicId: true,
        code: true,
        displayName: true,
        metadata: true,
        site: {
          select: {
            code: true,
            name: true,
          },
        },
        endpointCapabilities: {
          where: {
            enabled: true,
          },
          orderBy: {
            priority: "asc",
          },
          select: {
            priority: true,
            capability: {
              select: {
                id: true,
                key: true,
                name: true,
                description: true,
              },
            },
          },
        },
      },
    });
  },
  ["endpoint-landing-venue-v2"],
  { revalidate: 60 },
);

export const getEndpointCapabilityData = unstable_cache(
  async (publicId: string, capabilityKey: string) => {
    const canonical = await resolveVenueEndpoint(publicId);
    if (!canonical) return null;
    return prisma.endpoint.findFirst({
      where: {
        publicId: canonical.publicId,
        status: "active",
        endpointCapabilities: {
          some: {
            enabled: true,
            capability: { key: capabilityKey },
          },
        },
      },
      select: {
        id: true,
        publicId: true,
        displayName: true,
        site: { select: { name: true } },
        endpointCapabilities: {
          where: {
            enabled: true,
            capability: { key: capabilityKey },
          },
          take: 1,
          select: {
            capability: { select: { id: true, key: true, name: true } },
          },
        },
      },
    });
  },
  ["endpoint-capability-venue-v2"],
  { revalidate: 60 },
);

// Old printed URLs remain aliases of the venue, never a room identity or gate.
export async function resolveVenueEndpoint(publicId: string) {
  const source = await prisma.endpoint.findFirst({ where: { publicId, status: "active" }, select: { siteId: true } });
  if (!source) return null;
  return prisma.endpoint.findFirst({ where: { siteId: source.siteId, kind: "venue", status: "active" }, select: { id: true, publicId: true, siteId: true } });
}
