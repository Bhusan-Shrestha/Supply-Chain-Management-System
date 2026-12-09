/** Demo sign-ins for local exploration (NEXT_PUBLIC_MOCK_AUTH=true). Not real accounts. */
export const MOCK_PASSWORD = 'Demo-Pass-123!';

export const MOCK_ACCOUNTS = [
  { email: 'manufacturer@scms.test', label: 'Manufacturer administrator' },
  { email: 'wholesaler@scms.test', label: 'Wholesaler administrator' },
  { email: 'retailer@scms.test', label: 'Retailer staff member' },
] as const;
