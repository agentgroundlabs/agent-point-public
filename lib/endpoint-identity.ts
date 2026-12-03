import { randomBytes } from "node:crypto";

const PUBLIC_ID_PREFIX = "ep_";
const PUBLIC_ID_RANDOM_LENGTH = 12;

export function createEndpointPublicId() {
  const randomPart = randomBytes(9)
    .toString("base64url")
    .slice(0, PUBLIC_ID_RANDOM_LENGTH);

  return PUBLIC_ID_PREFIX + randomPart;
}

export function assertEndpointPublicIdIsNotUpdated(data: unknown) {
  if (
    data !== null &&
    typeof data === "object" &&
    Object.prototype.hasOwnProperty.call(data, "publicId")
  ) {
    throw new Error("Endpoint publicId is immutable");
  }
}

export function rejectEndpointDeletion(): never {
  throw new Error("Endpoint deletion is forbidden; set status=retired");
}
