import Link from 'next/link';
import type { ComponentProps } from 'react';

// A page of articles, covers or songs can contain dozens of destinations. Fetch route data only on navigation.
export default function SiteLink(props: ComponentProps<typeof Link>) {
  return <Link {...props} prefetch={false} />;
}
