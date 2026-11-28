import { describeRepositoryContract } from '../../contract/describeRepositoryContract';
import { createMemoryRepositories } from '../MemoryRepositories';

describeRepositoryContract('memory', async () => createMemoryRepositories(), 'full');
