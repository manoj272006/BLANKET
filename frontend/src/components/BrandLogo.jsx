import { Link } from 'react-router-dom';

export default function BrandLogo({ to = '/', size = 'md', dark = false }) {
  const iconSize = size === 'sm' ? 'h-8 w-8' : 'h-9 w-9';
  const textSize = size === 'sm' ? 'text-lg' : 'text-xl';

  return (
    <Link to={to} className="inline-flex items-center gap-2.5 focus:outline-none">
      <img
        src="/favicon-64x64.png"
        alt="BlanketRun"
        className={`${iconSize} rounded-xl object-cover shadow-sm ${
          dark ? 'ring-1 ring-white/20' : 'ring-1 ring-forest-900/10'
        }`}
      />
      <span className={`${textSize} font-extrabold tracking-tight ${dark ? 'text-white' : 'text-forest-800'}`}>
        Blanket<span className="text-ember-500">Run</span>
      </span>
    </Link>
  );
}
