/** Expected failures, with a code the interface can translate. */
import type { ErrorCode } from '../shared/contract';

export class StudioError extends Error {
  constructor(
    readonly code: ErrorCode,
    detail = '',
  ) {
    super(detail);
  }
}
