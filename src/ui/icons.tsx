import type { StubStatus } from '../core/types.ts';

const SHAPES: Record<'empty' | 'lock' | 'moving' | 'back' | 'tick', string> = {
  empty: 'M8 3a5 5 0 1 0 0 10A5 5 0 0 0 8 3Z',
  lock: 'M3.5 7.5h9v6h-9zM5.5 7.5V5a2.5 2.5 0 0 1 5 0v2.5',
  moving: 'M8 6.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z',
  back: 'M6 3 2.5 6.5 6 10M2.5 6.5H10a3.5 3.5 0 0 1 0 7H6.5',
  tick: 'm2.5 8.5 3.5 3.5 7.5-8',
};

const STUB_SHAPE: Record<StubStatus, keyof typeof SHAPES> = {
  unlocked: 'empty',
  locking: 'moving',
  locked: 'lock',
  returning: 'moving',
  returned: 'back',
  paying: 'moving',
  paid: 'tick',
};

/** Each stub state has its own shape, so colour is never the only sign. */
export function StubIcon({ status }: { status: StubStatus }) {
  return (
    <svg className="stub__icon" viewBox="0 0 16 16" width="20" height="20" aria-hidden="true">
      <path
        d={SHAPES[STUB_SHAPE[status]]}
        fill={STUB_SHAPE[status] === 'moving' ? 'currentcolor' : 'none'}
        stroke="currentcolor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
