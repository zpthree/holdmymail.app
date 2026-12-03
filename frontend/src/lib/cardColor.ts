import { resolveStampColor, stampColorForId } from "./stampColors";

export function cardColor(id: string) {
  return resolveStampColor(stampColorForId(id));
}
