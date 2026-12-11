import { Link } from 'react-router-dom';
import { ShoppingBag, ArrowLeft } from 'lucide-react';
import { useCart } from '../context/CartContext.jsx';
import Navbar from '../components/marketplace/Navbar.jsx';
import Checkout from '../components/checkout/Checkout.jsx';

export default function CartPage() {
  const { items, removeItem, updateQuantity, clear } = useCart();

  return (
    <div className="min-h-screen bg-surface">
      <Navbar />

      <main className="max-w-5xl mx-auto px-4 py-8">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900 transition mb-4">
          <ArrowLeft className="w-4 h-4" />
          <span>Continue shopping</span>
        </Link>

        <h1 className="text-2xl font-black text-slate-900 mb-6 flex items-center gap-2">
          <ShoppingBag className="w-6 h-6" />
          Your Cart
        </h1>

        {items.length === 0 ? (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-12 text-center">
            <ShoppingBag className="w-10 h-10 mx-auto text-slate-300 mb-3" />
            <p className="text-sm text-slate-600 mb-4">Your cart is empty.</p>
            <Link to="/" className="btn-primary inline-flex items-center gap-2 text-sm px-5 py-2.5">
              Browse the marketplace
            </Link>
          </div>
        ) : (
          <Checkout items={items} onQuantityChange={updateQuantity} onRemove={removeItem} onPlaced={clear} />
        )}
      </main>
    </div>
  );
}
