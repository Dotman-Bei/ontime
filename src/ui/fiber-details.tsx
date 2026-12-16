import { useState } from 'react';
import { useProof } from '../client/hooks.tsx';
import { formatCkb } from '../core/money.ts';
import type { NodeBalances } from '../core/types.ts';
import type { ProofView, TicketView } from '../core/views.ts';
import './fiber-details.css';

/** What each stub looks like on Fiber itself. Closed until someone asks, and the only place with Fiber's own words. */
export function FiberDetails({ ticket }: { ticket: TicketView }) {
  const [open, setOpen] = useState(false);
  const { proof, problem } = useProof(ticket.id, open);
  if (!ticket.viewer.isShop && !ticket.viewer.isCustomer) return null;
  return (
    <details className="fiber" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Fiber details</summary>
      {problem && (
        <p className="alert" role="alert">
          {problem}
        </p>
      )}
      {!proof && !problem && <p>Asking the nodes</p>}
      {proof && <Proof proof={proof} />}
    </details>
  );
}

function Proof({ proof }: { proof: ProofView }) {
  return (
    <div className="fiber__body">
      <p>
        {proof.payments === 'live'
          ? 'Read from the two Fiber nodes, on the CKB test network.'
          : 'From the simulated payment layer. No Fiber node is behind this site.'}
      </p>
      <ol className="fiber__stubs">
        {proof.stubs.map((stub) => (
          <li key={stub.number}>
            <strong>Stub {stub.number}</strong>
            <dl>
              <dt>Payment hash</dt>
              <dd>{stub.paymentHash ?? 'None yet'}</dd>
              <dt>Invoice</dt>
              <dd>{stub.invoice ?? 'None yet'}</dd>
              <dt>Payment</dt>
              <dd>{stub.payment ?? 'None yet'}</dd>
            </dl>
          </li>
        ))}
      </ol>
      <table>
        <caption>Balance of each node in the channel</caption>
        <thead>
          <tr>
            <td />
            <th scope="col">Before the lock</th>
            <th scope="col">Now</th>
          </tr>
        </thead>
        <tbody>
          {(['customer', 'shop'] as const).map((node) => (
            <tr key={node}>
              <th scope="row">{node === 'customer' ? "Customer's node" : "Shop's node"}</th>
              <td>
                <Balance balance={proof.before?.[node]} />
              </td>
              <td>
                <Balance balance={proof.now?.[node]} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Balance({ balance }: { balance: NodeBalances['customer'] | undefined }) {
  if (!balance) return 'Not known';
  return (
    <>
      <span>{formatCkb(balance.availableShannons)} available</span>
      <span>{formatCkb(balance.lockedShannons)} locked</span>
    </>
  );
}
