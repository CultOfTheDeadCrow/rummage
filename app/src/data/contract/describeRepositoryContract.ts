import type { Repositories } from '../repositories';
import { fullCases, subsetCases, type ContractCase, type SubsetTarget } from './cases';

// Jest wrapper around the framework-free cases: one `it` per case, a fresh target for each.
// Scope 'full' runs the subset cases too and needs a complete Repositories.
export function describeRepositoryContract(
  label: string,
  factory: () => Promise<SubsetTarget>,
  scope: 'subset',
  dispose?: (target: SubsetTarget) => Promise<void>,
): void;
export function describeRepositoryContract(
  label: string,
  factory: () => Promise<Repositories>,
  scope: 'full',
  dispose?: (target: Repositories) => Promise<void>,
): void;
export function describeRepositoryContract(
  label: string,
  factory: () => Promise<SubsetTarget | Repositories>,
  scope: 'subset' | 'full',
  dispose?: (target: never) => Promise<void>,
): void {
  const all: ContractCase<Repositories>[] = [
    ...(subsetCases as ContractCase<Repositories>[]),
    ...(scope === 'full' ? fullCases : []),
  ];

  describe(label, () => {
    for (const c of all) {
      it(c.name, async () => {
        const target = (await factory()) as Repositories;
        try {
          await c.run(target);
        } finally {
          await (dispose as ((t: Repositories) => Promise<void>) | undefined)?.(target);
        }
      });
    }
  });
}
