import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/styles/tokens/colors.css';
import '@/styles/tokens/typography.css';
import '@/styles/tokens/spacing.css';
import '@/styles/keyframes.css';
import '@/index.css';
import App from '@/App';
import { AuthProvider } from '@/lib/auth';
import { startThemeSync } from '@/lib/theme';

startThemeSync();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
);
