import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Zap } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import Navbar from '../components/marketplace/Navbar.jsx';
import Checkout from '../components/checkout/Checkout.jsx';

// Quantity from ?qty=, kept sane: a whole number of at least 1.
const parseQty = (value) => Math.max(1, Math.floor(Number(value)) || 1);

/**
 * Buy Now: the same checkout as the cart, for one product on its own. It
 * never touches the cart, so whatever is sitting there stays put. The
 * quantity lives in the URL (?qty=) so a refresh, or coming back from
 * logging in, keeps it.
 */
export default function BuyNowPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const quantity = parseQty(searchParams.get('qty'));
  const [listing, setListing] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let current = true;
    setListing(null);
    setError(null);
    apiRequest(`/commerce/listings/${id}`, { auth: false })
      .then((data) => current && setListing(data))
      .catch((err) => current && setError(err.message));
    return () => {
      current = false;
    };
  }, [id]);

  // Cart-shaped, and memoized: Checkout re-quotes whenever `items` changes.
  const items = useMemo(
    () =>
      listing
        ? [
            {
              listingId: listing.id,
              kind: listing.kind || 'AFFILIATE',
              storeId: listing.storeId,
              masterProductId: listing.masterProductId,
              title: listing.masterProduct.title,
              imageUrl: listing.masterProduct.imageUrl || listing.masterProduct.images?.[0] || null,
              retailPriceJmd: Number(listing.retailPriceJmd),
              storeName: listing.store.storeName,
              quantity,
            },
          ]
        : [],
    [listing, quantity],
  );

  function setQuantity(_listingId, n) {
    setSearchParams({ qty: String(parseQty(n)) }, { replace: true });
  }

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />

      <main className="max-w-5xl mx-auto px-4 py-8">
        <Link to={`/product/${id}`} className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900 transition mb-4">
          <ArrowLeft className="w-4 h-4" />
          <span>Back to the product</span>
        </Link>

        <h1 className="text-2xl font-black text-slate-900 mb-1 flex items-center gap-2">
          <Zap className="w-6 h-6" />
          Buy Now
        </h1>
        <p className="text-sm text-slate-500 mb-6">Just this item — your cart stays as it is.</p>

        {error ? (
          <div className="bg-white rounded-2xl border border-red-200 p-6 text-sm text-red-600" role="alert">
            {error}{' '}
            <Link to="/" className="underline font-bold">
              Back to marketplace
            </Link>
          </div>
        ) : !listing ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : (
          <Checkout
            items={items}
            onQuantityChange={setQuantity}
            onRemove={() => navigate(`/product/${id}`)}
            removeLabel="Cancel"
          />
        )}
      </main>
    </div>
  );
}
