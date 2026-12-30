import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { Toaster } from 'sonner';
import { App } from './App';
import { AuthProvider } from './auth/auth-context';
import { ConfirmProvider } from './components/confirm-dialog';
import { UnsavedChangesProvider } from './components/unsaved-changes';
import { BrandingProvider, applyCachedBrandingColors } from './layout/branding';
import 'sonner/dist/styles.css';
import './index.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('root fehlt');
}

applyCachedBrandingColors();

// Datenrouter, damit useBlocker vor dem Verlassen mit ungespeicherten Änderungen nachfragt.
const router = createBrowserRouter([
  {
    path: '*',
    element: (
      <BrandingProvider>
        <AuthProvider>
          <ConfirmProvider>
            <UnsavedChangesProvider>
              <App />
            </UnsavedChangesProvider>
            <Toaster position="top-right" closeButton />
          </ConfirmProvider>
        </AuthProvider>
      </BrandingProvider>
    ),
  },
]);

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
