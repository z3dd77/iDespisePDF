import Link from "next/link";
import type { AnchorHTMLAttributes } from "react";

import { linkPrefetch } from "@/lib/runtime";

type AppLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
};

export function AppLink({ href, ...props }: AppLinkProps) {
  if (linkPrefetch === false) {
    return <a href={href} {...props} />;
  }

  return <Link href={href} prefetch={linkPrefetch} {...props} />;
}
