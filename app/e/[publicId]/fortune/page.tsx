import { notFound } from "next/navigation";
import { getEndpointCapabilityData } from "@/lib/endpoint";
import { FortuneExperience } from "./fortune-experience";

export default async function FortunePage({
  params,
}: {
  params: Promise<{ publicId: string }>;
}) {
  const { publicId } = await params;
  const endpoint = await getEndpointCapabilityData(publicId, "daily_fortune");
  const capability = endpoint?.endpointCapabilities[0]?.capability;
  if (!endpoint || !capability) notFound();

  return (
    <FortuneExperience
      endpoint={{
        id: endpoint.id,
        publicId: endpoint.publicId,
        displayName: endpoint.displayName,
        siteName: endpoint.site.name,
        capabilityId: capability.id,
      }}
    />
  );
}
