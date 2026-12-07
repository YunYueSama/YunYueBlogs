import type { Query } from '@/components/content/data';
import { Shelf } from '../Shelf';
export const metadata = { title: 'ACG 书架' };

export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  return <Shelf filters={await searchParams} />;
}
