import { notFound } from "next/navigation";
import { getEndpointLandingData } from "@/lib/endpoint";
import { LandingExperience } from "./landing-experience";

type EndpointPageProps = {
  params: Promise<{ publicId: string }>;
};

export default async function EndpointPage({ params }: EndpointPageProps) {
  const { publicId } = await params;
  const endpoint = await getEndpointLandingData(publicId);

  if (!endpoint) {
    notFound();
  }

  return <LandingExperience endpoint={endpoint} />;
}
