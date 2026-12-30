import { PositionsSchema, type Department, type DepartmentInput } from '@app/shared';

/** The list with `draft` added, or why it cannot be added. */
export function addPosition(
  positions: string[],
  draft: string,
): { positions: string[] } | { error: string } {
  const result = PositionsSchema.safeParse([...positions, draft]);
  return result.success ? { positions: result.data } : { error: result.error.issues[0].message };
}

/** Whether saving `body` would change nothing. The order of positions does not count. */
export function isUnchanged(body: DepartmentInput, department: Department): boolean {
  const sorted = (positions: string[]) => JSON.stringify([...positions].sort());
  return body.name === department.name && sorted(body.positions) === sorted(department.positions);
}
