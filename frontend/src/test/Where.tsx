import type { JSX } from 'react';
import { useLocation } from 'react-router-dom';

/** The router's address, path and query, for a test to read. */
export function Where(): JSX.Element {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}
