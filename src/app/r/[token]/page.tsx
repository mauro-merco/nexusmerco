import { MediaReview } from '@/components/media-review';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Revision de archivos', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default async function ReviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <MediaReview token={token} />;
}
