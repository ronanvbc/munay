import type { IssueStatus } from '../../../shared/types';

/** Círculo que indica el estado de una issue (abierta, en curso, cerrada…). */
export function StatusIcon({ status }: { status: IssueStatus }) {
  return <span className={`status-icon status-${status}`} aria-hidden />;
}
