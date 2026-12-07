import { Shelf } from './Shelf';
export const metadata = { title: 'ACG 书架' };
export const revalidate = 1800;

export default function Page() {
  return <Shelf filters={{}} />;
}
