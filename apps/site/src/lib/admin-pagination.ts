export const ADMIN_PAGE_SIZE = 30;

/** Query-string input is bounded before it reaches Prisma's skip parameter. */
export function adminPage(value?: string) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? Math.min(number, 100000) : 1;
}
