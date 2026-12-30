/* The reporting line, for the employee service and the upgrade of older data files. */
import { managerRule, type ManagerCandidate } from '@app/shared';

interface Reporting extends ManagerCandidate {
  managerId: string | null;
}

/** Whether `target` is `start` or anywhere above it. */
export function isInLine(
  people: readonly Reporting[],
  start: string | null,
  target: string,
): boolean {
  const visited = new Set<string>();
  let current = start;
  while (current !== null && !visited.has(current)) {
    if (current === target) return true;
    visited.add(current);
    const id: string = current;
    current = people.find((item) => item.id === id)?.managerId ?? null;
  }
  return false;
}

/**
 * Points every active person who has a fixed manager to them, except where that would
 * close a loop. `inScope` limits who is looked at. Changes `people` and returns those
 * moved, in their order.
 */
export function followDepartmentManagers<T extends Reporting>(
  people: T[],
  inScope: (person: T) => boolean = () => true,
): T[] {
  return people.filter((person) => {
    if (person.status !== 'active' || !inScope(person)) return false;
    const rule = managerRule(person, people);
    if (rule.kind !== 'fixed' || rule.managerId === person.managerId) return false;
    if (isInLine(people, rule.managerId, person.id)) return false;
    person.managerId = rule.managerId;
    return true;
  });
}
