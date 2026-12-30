import type {Metadata} from 'next';
import WalletClient from '@/components/WalletClient';

export const metadata: Metadata = {
  title: 'Wallet & Referrals — inbrief',
  description:
    'Manage your inbrief advertising wallet, prepaid top-ups, translation rewards, and referral invite link.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function WalletPage() {
  return <WalletClient />;
}
