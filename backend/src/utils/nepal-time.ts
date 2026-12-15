/** Today's date in Nepal as YYYY-MM-DD. Servers run in UTC, which is a day behind Nepal for the first 5h45m of each day. */
export const nepalToday = (now = new Date()): string => now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kathmandu' });
