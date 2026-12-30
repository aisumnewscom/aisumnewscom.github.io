import type {Metadata} from 'next';
import AdvertisingClient from '@/components/AdvertisingClient';

export const metadata: Metadata = {
  title: 'Advertising Dashboard — inbrief',
  description:
    'Create portrait advertisements, manage business verification, track mobile and desktop impressions, and review spending on inbrief.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdvertisingPage() {
  return <AdvertisingClient />;
}
