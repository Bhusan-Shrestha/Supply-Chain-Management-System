import type { Metadata } from 'next';
import { LegalPage, type LegalSection } from '@/features/legal/legal-page';

export const metadata: Metadata = { title: 'Privacy Policy' };

const SECTIONS: readonly LegalSection[] = [
  {
    heading: 'About this policy',
    text: [
      'SCMS is supply chain software used by manufacturers, wholesalers and retailers to manage products, stock, orders, production and deliveries. This policy explains what information SCMS collects, why, who can see it and what choices you have.',
      'It applies to this website and to every account on it, whether you registered a business or were added by someone in your organization.',
    ],
  },
  {
    heading: 'Information you give us',
    items: [
      'Account details: your name, email address, mobile number and password.',
      'Business details: business name, type, PAN/VAT number, mobile number and address, including province, district, local level and ward.',
      'Business records: products, prices, images, stock levels, batch numbers, manufacture and expiry dates, bills of materials, production runs, orders and shipments.',
      'Communication: chat messages, shared products, returns, claims, reviews and replies, with any images you attach.',
    ],
  },
  {
    heading: 'Information created while you use SCMS',
    items: [
      'Sign-in records such as your active sessions and failed sign-in attempts.',
      'The history of each order, including who changed its status and when.',
      'Notifications about activity that concerns your organization.',
      'Technical logs needed to run the service and find faults, which can include your IP address and the pages or actions requested.',
    ],
  },
  {
    heading: 'Signing in with Google',
    text: ['If you choose to sign in or register with Google, Google tells us your name and email address so that we can create or match your account. We never receive your Google password. Google handles your information under its own privacy policy.'],
  },
  {
    heading: 'How we use your information',
    items: [
      'To create and run your account and your organization.',
      'To carry out what you ask for, such as listing products, placing and approving orders, tracking shipments and producing reports.',
      'To email you codes that confirm your address or reset your password.',
      'To show you notifications inside SCMS, and as desktop alerts if you allow them.',
      'To protect accounts, prevent abuse, and find and fix problems.',
    ],
    note: 'We do not sell your information, and we do not show advertising.',
  },
  {
    heading: 'Who can see your information',
    items: [
      'People in your organization see its records according to the permissions they have been given.',
      'Other businesses on SCMS can see your business profile and your marketplace listings, including prices and images.',
      'A business you trade or chat with sees the details of your shared orders, shipments, messages, returns and claims.',
      'Reviews you write, with your name, can be seen by other users of SCMS.',
      'Authorities may receive information where the law requires us to provide it.',
    ],
    note: 'Think before you type: what you put in a message, review or listing is visible to the people it is meant for, and they may keep a copy.',
  },
  {
    heading: 'Service providers',
    text: ['We rely on other companies to host the website, database and uploaded files, to deliver email and to provide Google sign-in. They handle information only to provide those services. Their servers may be outside Nepal, so your information may be stored or processed in another country.'],
  },
  {
    heading: 'Cookies and browser storage',
    text: ['We use only what is needed for the site to work and to remember your choices. There are no advertising or tracking cookies.'],
    items: [
      'A sign-in cookie that keeps you signed in for one day, or for seven days if you choose to be remembered.',
      'A security cookie that protects forms against forged requests.',
      'Browser storage for your theme, whether you dismissed the desktop alert prompt and, if you choose to be remembered, your email address.',
    ],
    note: 'You can clear these in your browser settings. If you do, you will be signed out and your preferences reset.',
  },
  {
    heading: 'How we protect information',
    items: [
      'Passwords are stored only as a one-way hash, never as readable text.',
      'Repeated wrong passwords lock the account for a short time.',
      'Access to records is limited by organization and by user permissions.',
    ],
    note: 'No system is perfectly secure. Use a strong password that you do not use elsewhere, and sign out on shared computers.',
  },
  {
    heading: 'Keeping and deleting information',
    text: [
      'We keep your information while your account is open. You can delete your account at any time from the Account page. This removes your name, email address and phone number and signs you out everywhere. It cannot be undone.',
      'Past orders, claims, returns and reviews are kept, because the businesses you traded with need them. Your name on order history and reviews is replaced with "Deleted user". If you are the last person in your organization, you must first finish or cancel its open orders; the organization is then closed and its products leave the marketplace.',
    ],
  },
  {
    heading: 'Your choices',
    items: [
      'See and correct your account and business details inside SCMS.',
      'Export orders and inventory as PDF or Excel files.',
      'Allow or block desktop alerts in your browser.',
      'Delete your account.',
    ],
  },
  {
    heading: 'Children',
    text: ['SCMS is made for businesses. It is not meant for anyone under 18, and we do not knowingly collect information from children.'],
  },
  {
    heading: 'Changes to this policy',
    text: ['If this policy changes, we will publish the new version on this page with a new date. Continuing to use SCMS after a change means you accept the new version.'],
  },
];

export default function PrivacyPage() {
  return <LegalPage title="Privacy Policy" sections={SECTIONS} />;
}
