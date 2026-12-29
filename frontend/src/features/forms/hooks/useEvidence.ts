import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { Block, EvidenceMap, EvidenceSource } from '../model/types';

const NOTHING: EvidenceMap = {};

/**
 * What GrepThink holds about a team, for the evidence blocks of a form: each source is asked for once. A source is
 * 'loading' until it is read; one that could not be read is left out, and its card shows its name alone.
 */
export function useEvidence(projectId: string | undefined, blocks: Block[] | undefined): EvidenceMap {
  /** What has been read about a team. A source that failed is there, undefined. */
  const [read, setRead] = useState<{ projectId: string; found: EvidenceMap } | null>(null);
  const found = read && read.projectId === projectId ? read.found : NOTHING;
  const shown = new Set((blocks ?? []).flatMap((b) => (b.kind === 'evidence' ? [b.source] : [])));
  const wanted = [...shown].filter((source) => !(source in found)).sort().join();

  useEffect(() => {
    if (!projectId || !wanted) return undefined;
    const sources = wanted.split(',') as EvidenceSource[];
    let current = true;
    const add = (evidence: EvidenceMap) => {
      if (!current) return;
      const got = Object.fromEntries(sources.map((source) => [source, evidence[source]]));
      setRead((now) => ({ projectId, found: { ...(now?.projectId === projectId ? now.found : {}), ...got } }));
    };
    // Withheld attendance comes without its counts, which its card does not read.
    api.getEvidence(projectId, sources).then(({ evidence }) => add(evidence as EvidenceMap), () => add(NOTHING));
    return () => {
      current = false;
    };
  }, [projectId, wanted]);

  if (!projectId) return NOTHING;
  return Object.fromEntries([...shown].map((source) => [source, source in found ? found[source] : 'loading']));
}
