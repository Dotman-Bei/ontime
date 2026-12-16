import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Refusal } from '../core/errors.ts';
import type { NewTicketInput, Trade } from '../core/types.ts';
import type { ModeView, ProofView, PurseView, ShopView, TicketView } from '../core/views.ts';
import type { OnTimeApi } from './api.ts';
import { startDemo } from './demo.ts';
import type { DemoStep } from './demo.ts';
import { MESSAGES, missingTicket } from './notices.ts';
import type { Message } from './notices.ts';

/** Fast enough that both sides show a change within a second of it being recorded. */
const LIVE_MS = 400;
const CALM_MS = 2000;

const ApiContext = createContext<OnTimeApi | null>(null);

function useApi(): OnTimeApi {
  const api = useContext(ApiContext);
  if (!api) throw new Error('Wrap the pages in <OnTimeProvider>.');
  return api;
}

/** Wraps all pages once, at the top. */
export function OnTimeProvider({ api, children }: { api: OnTimeApi; children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' }, mutations: { networkMode: 'always' } } }),
  );
  return (
    <ApiContext value={api}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </ApiContext>
  );
}

/** Words a person can read, whatever went wrong. */
const explain = (error: unknown): string | null => {
  if (!error) return null;
  return error instanceof Refusal ? error.message : MESSAGES.unexpected.text;
};

/** What is real here. Null while loading. */
export function useMode(): ModeView | null {
  const api = useApi();
  return useQuery({ queryKey: ['mode'], queryFn: api.mode, retry: true, staleTime: Infinity }).data ?? null;
}

export type TicketState =
  | { state: 'loading' }
  | { state: 'missing'; message: Message }
  | { state: 'problem'; text: string }
  | { state: 'shown'; ticket: TicketView; /** Set when the latest refresh failed. */ stale: string | null };

export interface TicketActions {
  lock(): void;
  ready(): void;
  collected(): void;
  notReady(): void;
  /** True from the tap until the answer. */
  busy: boolean;
  /** Why the last tap was refused, in plain words. */
  refusal: string | null;
}

export function useTicket(id: string): TicketState & { actions: TicketActions } {
  const api = useApi();
  const mode = useMode();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['ticket', id],
    queryFn: () => api.ticket(id),
    refetchInterval: ({ state }) =>
      state.data?.status === 'closed' || state.data?.status === 'expired' || isMissing(state.error) ? CALM_MS : LIVE_MS,
  });
  const press = useMutation({
    mutationFn: (button: 'lock' | 'ready' | 'collected' | 'notReady') => api[button](id),
    onSuccess(ticket) {
      client.setQueryData(['ticket', id], ticket);
      return client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'ticket' });
    },
  });
  const actions: TicketActions = {
    lock: () => press.mutate('lock'),
    ready: () => press.mutate('ready'),
    collected: () => press.mutate('collected'),
    notReady: () => press.mutate('notReady'),
    busy: press.isPending,
    refusal: explain(press.error),
  };
  if (isMissing(query.error)) {
    return mode ? { state: 'missing', message: missingTicket(mode), actions } : { state: 'loading', actions };
  }
  if (query.data) return { state: 'shown', ticket: query.data, stale: explain(query.error), actions };
  if (query.error) return { state: 'problem', text: explain(query.error) ?? '', actions };
  return { state: 'loading', actions };
}

const isMissing = (error: unknown): boolean => error instanceof Refusal && error.code === 'ticket_not_found';

export type ShopState =
  | { state: 'loading' }
  | { state: 'none' }
  | { state: 'problem'; text: string }
  | { state: 'shown'; shop: ShopView };

export function useShop(): ShopState & {
  signUp(input: { name: string; trade: Trade }): void;
  signingUp: boolean;
  refusal: string | null;
} {
  const api = useApi();
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['shop'], queryFn: api.shop, refetchInterval: LIVE_MS * 2 });
  const signUp = useMutation({
    mutationFn: api.signUpShop,
    onSuccess: (shop) => client.setQueryData(['shop'], shop),
  });
  const rest = { signUp: signUp.mutate, signingUp: signUp.isPending, refusal: explain(signUp.error) };
  if (query.data) return { state: 'shown', shop: query.data, ...rest };
  if (query.data === null) return { state: 'none', ...rest };
  if (query.error) return { state: 'problem', text: explain(query.error) ?? '', ...rest };
  return { state: 'loading', ...rest };
}

/** `create` gives the new ticket, or null if it was refused: then `refusal` says why. */
export function useCreateTicket(): {
  create(input: NewTicketInput): Promise<TicketView | null>;
  creating: boolean;
  refusal: string | null;
} {
  const api = useApi();
  const client = useQueryClient();
  const creation = useMutation({
    mutationFn: api.createTicket,
    onSuccess: () => client.invalidateQueries({ queryKey: ['shop'] }),
  });
  return {
    create: (input) => creation.mutateAsync(input).catch(() => null),
    creating: creation.isPending,
    refusal: explain(creation.error),
  };
}

/** This browser's purse. Null while loading. */
export function usePurse(): PurseView | null {
  const api = useApi();
  return useQuery({ queryKey: ['purse'], queryFn: api.purse, refetchInterval: LIVE_MS }).data ?? null;
}

/** The Fiber details of a ticket. Pass `open: false` while the panel is closed: nothing is asked. */
export function useProof(id: string, open: boolean): { proof: ProofView | null; problem: string | null } {
  const api = useApi();
  const query = useQuery({
    queryKey: ['proof', id],
    queryFn: () => api.proof(id),
    enabled: open,
    refetchInterval: LIVE_MS * 2,
  });
  return { proof: query.data ?? null, problem: explain(query.error) };
}

/** One tap on /both: a shop if there is none, then a demo ticket. Gives its id, or null if refused. */
export function useStartDemo(): {
  start(): Promise<string | null>;
  step: DemoStep | null;
  refusal: string | null;
} {
  const api = useApi();
  const client = useQueryClient();
  const [step, setStep] = useState<DemoStep | null>(null);
  const demo = useMutation({
    mutationFn: () => startDemo(api, setStep),
    onSettled: () => {
      setStep(null);
      return client.invalidateQueries({ queryKey: ['shop'] });
    },
  });
  return { start: () => demo.mutateAsync().catch(() => null), step, refusal: explain(demo.error) };
}

/**
 * Milliseconds until a moment on the engine's clock, updated four times a second.
 * Null when there is nothing to count down to.
 */
export function useTimeLeft(targetMs: number | null, ticket: Pick<TicketView, 'nowMs'>): number | null {
  const [seen, setSeen] = useState({ engineMs: ticket.nowMs, deviceMs: Date.now() });
  const [deviceMs, setDeviceMs] = useState(() => Date.now());
  useEffect(() => setSeen({ engineMs: ticket.nowMs, deviceMs: Date.now() }), [ticket.nowMs]);
  useEffect(() => {
    if (targetMs === null) return;
    const timer = setInterval(() => setDeviceMs(Date.now()), 250);
    return () => clearInterval(timer);
  }, [targetMs]);
  if (targetMs === null) return null;
  return Math.max(0, targetMs - seen.engineMs - Math.max(0, deviceMs - seen.deviceMs));
}
