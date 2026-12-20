import { Link } from 'react-router-dom';
import { HeartHandshake } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="border-t border-cream-300/70 bg-forest-900 text-forest-100">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ember-500 text-white">
                <HeartHandshake className="h-5 w-5" />
              </span>
              <span className="text-lg font-extrabold text-white">
                Blanket<span className="text-ember-400">Run</span>
              </span>
            </Link>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-forest-200">
              Every Blanket Counts. Every Delivery Matters. Built by Team CODE TITANS for AWS Winter Hacks 2026 to replace manual winter relief spreadsheets with transparent, cloud-native coordination.
            </p>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-widest text-white">Platform</h4>
            <ul className="mt-4 space-y-2.5 text-sm text-forest-200">
              <li><Link to="/how-it-works" className="hover:text-white">How It Works</Link></li>
              <li><Link to="/about" className="hover:text-white">About BlanketRun</Link></li>
              <li><Link to="/contact" className="hover:text-white">Contact</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-widest text-white">Get Involved</h4>
            <ul className="mt-4 space-y-2.5 text-sm text-forest-200">
              <li><Link to="/register?role=DONOR" className="hover:text-white">Donate Essentials</Link></li>
              <li><Link to="/register?role=VOLUNTEER" className="hover:text-white">Become a Volunteer</Link></li>
              <li><Link to="/register?role=SHELTER" className="hover:text-white">Register a Shelter</Link></li>
              <li><Link to="/login" className="hover:text-white">Coordinator Sign In</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-white/10 pt-6 text-xs text-forest-200 sm:flex-row sm:items-center">
          <p>© 2026 BlanketRun · Team CODE TITANS · AWS Winter Hacks 2026</p>
          <p>Powered by Amazon Cognito, DynamoDB, Lambda, API Gateway & S3</p>
        </div>
      </div>
    </footer>
  );
}
