import Listing from './results/page';
export { metadata } from './results/page';

export default function Page() {
  return <Listing searchParams={Promise.resolve({})} />;
}
