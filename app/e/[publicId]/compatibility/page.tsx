import { notFound } from "next/navigation";
import { getEndpointCapabilityData } from "@/lib/endpoint";
import { CompatibilityExperience } from "./compatibility-experience";

export default async function CompatibilityPage({ params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params;
  const endpoint = await getEndpointCapabilityData(publicId, "couple_match");
  const capability = endpoint?.endpointCapabilities[0]?.capability;
  if (!endpoint || !capability) notFound();
  return <CompatibilityExperience endpoint={{ id: endpoint.id, publicId: endpoint.publicId, displayName: endpoint.displayName, siteName: endpoint.site.name, capabilityId: capability.id }} />;
}
