import PayUResultClient from './PayUResultClient';

interface Props {
  searchParams: {
    ok?: string;
    reason?: string;
    txnid?: string;
    kind?: string;
    id?: string;
  };
}

export default function PayUResultPage({ searchParams }: Props) {
  const ok = searchParams.ok === '1';
  return (
    <PayUResultClient
      ok={ok}
      reason={searchParams.reason}
      txnid={searchParams.txnid}
      kind={searchParams.kind}
      parentId={searchParams.id}
    />
  );
}
