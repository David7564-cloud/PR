import { assertPublishable, type RegistryFile } from '@shared/registry/aggregate';
import data from './generated/registry.json';

export const registry = data as unknown as RegistryFile;
assertPublishable(registry, { prod: import.meta.env.PROD, mode: import.meta.env.MODE });

export function findEntry(id: string | undefined) {
  return registry.entries.find((e) => e.id === id);
}
