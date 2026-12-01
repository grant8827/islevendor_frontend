import { Link } from 'react-router-dom';
import { ShoppingCart, ImageOff } from 'lucide-react';

// The marketplace card. Three optional props let a dashboard reuse it as-is:
//  - `action`: replaces the Add to Cart button (e.g. a reseller's Remove button)
//  - `details`: replaces the "Sold by" box (e.g. earnings / supplier info)
//  - `openInNewTab`: product links open beside the dashboard instead of over it
//  - `flat`: square corners, no shadows, background or border (the full-width home page grid)
export default function ProductCard({ listing, onAddToCart, showMetadata = true, action, details, openInNewTab = false, flat = false }) {
  const { masterProduct, store, retailPriceJmd, originalPriceJmd, discountPercent = 0, shipFromParish, freeShipping } = listing;
  const inStock = masterProduct.stockQuantity > 0;
  const linkProps = openInNewTab ? { target: '_blank', rel: 'noreferrer' } : {};

  return (
    <div className={`${flat ? '' : 'bg-white rounded-xl shadow-sm hover:shadow-md border border-slate-200'} overflow-hidden transition flex flex-col justify-between`}>
      <div>
        <Link to={`/product/${listing.id}`} {...linkProps} className={`relative h-48 ${flat ? '' : 'bg-slate-100'} overflow-hidden p-4 flex items-center justify-center`}>
          {masterProduct.imageUrl ? (
            <img src={masterProduct.imageUrl} alt={masterProduct.title} className="max-h-full object-contain" />
          ) : (
            <div className="flex flex-col items-center gap-2 text-slate-300">
              <ImageOff className="w-10 h-10" />
              <span className="text-[10px] uppercase tracking-wide">No image yet</span>
            </div>
          )}
          {showMetadata && (
            <span className="absolute top-2 left-2 bg-navy text-white text-[10px] font-bold px-2 py-0.5 rounded">
              {masterProduct.category}
            </span>
          )}
          {discountPercent > 0 && (
            <span className="absolute top-2 right-2 bg-red-600 text-white text-[10px] font-black px-2 py-1 rounded-full">
              -{discountPercent}%
            </span>
          )}
        </Link>

        <div className="p-4 space-y-2">
          <Link to={`/product/${listing.id}`} {...linkProps}>
            <h3 className="font-bold text-slate-900 text-sm line-clamp-2 hover:text-secondary transition">
              {masterProduct.title}
              {masterProduct.condition === 'USED' && (
                <span className="ml-1.5 align-middle bg-slate-100 text-slate-600 border border-slate-300 text-[9px] font-bold px-1.5 py-0.5 rounded">
                  Used
                </span>
              )}
            </h3>
          </Link>

          <div className="pt-1">
            {discountPercent > 0 && (
              <div className="text-xs text-slate-400 line-through">J${Number(originalPriceJmd).toLocaleString()}</div>
            )}
            <span className="text-xs text-slate-500 align-top">J$</span>
            <span className={`text-2xl font-black ${discountPercent > 0 ? 'text-red-600' : 'text-slate-900'}`}>{Number(retailPriceJmd).toLocaleString()}</span>
          </div>

          <div className="flex items-center gap-1 text-xs text-slate-600">
            <span className="bg-secondary text-white text-[9px] font-black italic px-1 rounded">IsleDash</span>
            <span className="font-semibold text-slate-800">
              {inStock ? `Ships from ${shipFromParish || 'Jamaica'}` : 'Out of stock'}
            </span>
          </div>
          {/* Set by the seller, who pays the delivery; the terms are on the product page. */}
          {freeShipping && (
            <span className="inline-block bg-emerald-600 text-white text-[10px] font-black px-2 py-0.5 rounded" title={freeShipping.terms.join(' · ')}>
              Free Shipping
            </span>
          )}

          {details ?? (showMetadata && (
            <div className="bg-slate-50 p-2 rounded text-[11px] text-slate-600 border border-slate-100">
              Sold by <strong className="text-slate-800">{store.storeName}</strong>
            </div>
          ))}
        </div>
      </div>

      <div className="p-4 pt-0">
        {action ?? (
          <button
            type="button"
            onClick={() => onAddToCart(listing)}
            disabled={!inStock}
            className={`btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed text-xs py-2.5 ${flat ? '' : 'shadow'} flex items-center justify-center gap-2`}
          >
            <ShoppingCart className="w-4 h-4" />
            <span>{inStock ? 'Add to Cart' : 'Out of stock'}</span>
          </button>
        )}
      </div>
    </div>
  );
}
