export default function OrderLoadState({ error, retry }: { error?: string; retry: () => void }) {
  return (
    <div className="rp-page">
      {error ? (
        <div className="rp-empty" role="alert">
          <h2>Orders unavailable</h2>
          <p>{error}</p>
          <button type="button" className="btn" onClick={retry}>Retry</button>
        </div>
      ) : <p className="rp-empty" role="status">Loading orders...</p>}
    </div>
  );
}
