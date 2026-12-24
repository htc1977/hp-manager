import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { Toaster } from 'sonner';
import { App } from './App';
import { AuthProvider } from './auth/auth-context';
import { ConfirmProvider } from './components/confirm-dialog';
import { BrandingProvider } from './layout/branding';
import 'sonner/dist/styles.css';
import './index.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('root fehlt');
}

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <BrandingProvider>
        <AuthProvider>
          <ConfirmProvider>
            <App />
            <Toaster position="top-right" closeButton />
          </ConfirmProvider>
        </AuthProvider>
      </BrandingProvider>
    </BrowserRouter>
  </StrictMode>,
);
