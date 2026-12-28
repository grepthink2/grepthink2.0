import Footer from '@features/landing/components/Footer';
import Header from '@features/landing/components/Header';
import { useForceLightTheme } from '@/lib/theme';
import NotFound from './NotFound';

/** An address outside /app that the app does not have: the not-found page as a public page, always light. */
export default function NotFoundPage() {
  useForceLightTheme();

  return (
    <div className="not-found-page" data-theme="light">
      <Header />
      <main className="not-found-page__main">
        <NotFound />
      </main>
      <Footer />
    </div>
  );
}
