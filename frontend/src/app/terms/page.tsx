import type { Metadata } from 'next';
import { LegalPage, type LegalSection } from '@/features/legal/legal-page';

export const metadata: Metadata = { title: 'Terms of Service' };

const SECTIONS: readonly LegalSection[] = [
  {
    heading: 'Agreement to these terms',
    text: [
      'By creating an account or using SCMS you agree to these terms. If you do not agree, please do not use the service.',
      'If you use SCMS for a business, you confirm that you are at least 18 and allowed to act for that business, and these terms apply to it as well as to you.',
    ],
  },
  {
    heading: 'What SCMS does',
    text: ['SCMS is supply chain software for manufacturers, wholesalers and retailers. It lets businesses list products, manage stock and production, place and approve orders, follow shipments, chat, handle returns, claims and reviews, and export reports. We may add, change or remove features.'],
  },
  {
    heading: 'Your account',
    items: [
      'Give accurate and current information, including your business details and PAN/VAT number.',
      'Keep your password secret and do not share your account with others.',
      'You are responsible for what happens under your account.',
      'The people who manage your organization are responsible for who is added to it and what permissions they get.',
      'Tell your organization and change your password if you think someone else has used your account.',
    ],
  },
  {
    heading: 'Acceptable use',
    text: ['You must not:'],
    items: [
      'Break any law, or list goods that you are not allowed to sell.',
      'Pretend to be another person or business, or register with false details.',
      'Post false, abusive or misleading listings, messages, claims or reviews.',
      'Upload content that you have no right to use, or files meant to cause harm.',
      'Try to reach accounts or data that are not yours, or get around security limits.',
      'Disrupt or overload the service, or collect data from it by automated means without permission.',
    ],
  },
  {
    heading: 'Listings, orders and payments',
    items: [
      'Sellers are responsible for the accuracy of their products, prices, stock and expiry dates, and for the goods they deliver.',
      'Buyers are responsible for the orders they place and for confirming what they receive.',
      'Each sale is an agreement between the buyer and the seller. SCMS records it but is not a party to it.',
      'SCMS does not guarantee the quality of goods, payment or delivery.',
      'Prices are shown in Nepali rupees. Each business is responsible for its own VAT, tax invoices and other legal duties.',
    ],
  },
  {
    heading: 'Returns, claims and reviews',
    text: ['SCMS gives both sides a place to raise a return or claim, record a decision and leave a review. Settling a dispute is the responsibility of the businesses involved. Reviews should reflect a real experience.'],
  },
  {
    heading: 'Your content',
    text: ['You keep ownership of what you add to SCMS. You allow us to store, process and show it as needed to run the service, including to the businesses you trade with. You confirm that you have the right to share it. We may remove content that breaks these terms.'],
  },
  {
    heading: 'Privacy',
    text: ['The Privacy Policy explains what information SCMS collects and how it is used. It forms part of these terms.'],
  },
  {
    heading: 'Availability and backups',
    text: ['We try to keep SCMS running, but it may be slow or unavailable because of maintenance, faults or problems at the companies that host it. Keep your own copy of important records, for example with the PDF and Excel exports.'],
  },
  {
    heading: 'Disclaimer and liability',
    text: [
      'SCMS is provided as is, without any promise that it is free of errors or fits a particular purpose.',
      'To the extent the law allows, we are not liable for indirect or consequential losses, lost profit or lost data, or for losses caused by another user, that result from using or being unable to use the service.',
    ],
  },
  {
    heading: 'Suspending and ending accounts',
    text: [
      'You can delete your account at any time from the Account page. If you are the last person in your organization, finish or cancel its open orders first.',
      'We may limit or suspend an account that breaks these terms or puts the service or other users at risk. Past order records may be kept for trading partners after an account ends.',
    ],
  },
  {
    heading: 'Governing law',
    text: ['These terms follow the laws of Nepal, and the courts of Nepal have authority over disputes about them.'],
  },
  {
    heading: 'Changes to these terms',
    text: ['If these terms change, we will publish the new version on this page with a new date. Continuing to use SCMS after a change means you accept the new version.'],
  },
];

export default function TermsPage() {
  return <LegalPage title="Terms of Service" sections={SECTIONS} />;
}
