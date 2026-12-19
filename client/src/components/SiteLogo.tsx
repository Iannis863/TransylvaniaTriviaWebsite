import { useState, type ComponentProps } from "react";
import { defaultWebsite, smallLogo } from "@shared/website";

// An uploaded logo is served by the API. Keep the static mark available if
// that request fails, without repeatedly requesting a broken asset.
export default function SiteLogo({ src, ...props }: ComponentProps<"img"> & { src: string }) {
  const [failed, setFailed] = useState<string>();
  const fallback = src === defaultWebsite.logo ? smallLogo(defaultWebsite.logo) : defaultWebsite.logo;
  return <img {...props} alt="Transilvania Trivia" src={failed === src ? fallback : src}
    onError={() => setFailed(src)} />;
}
