import type { Repositories } from '../repositories';
import { allCases } from './cases';

// Jest wrapper around the framework-free cases: one `it` per case, a fresh target for each.
export function describeRepositoryContract(
  label: string,
  factory: () => Promise<Repositories>,
  dispose?: (target: Repositories) => Promise<void>,
): void {
  describe(label, () => {
    for (const c of allCases) {
      it(c.name, async () => {
        const target = await factory();
        try {
          await c.run(target);
        } finally {
          await dispose?.(target);
        }
      });
    }
  });
}
