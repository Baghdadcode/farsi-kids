import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource/vazirmatn/400.css';
import '@fontsource/vazirmatn/700.css';
import '@fontsource/vazirmatn/800.css';
import '@fontsource/baloo-bhaijaan-2/arabic-800.css';
import '@fontsource/baloo-bhaijaan-2/latin-800.css';
import './styles.css';
import { App } from './App';
import { AppProvider } from './lib/app-context';
import { takeOAuthReturn } from './lib/oauth-return';
import { setSpeechChecker } from './lib/speech-check';
import { whisperChecker } from './lib/speech-model';

// "Säg ordet" kontrolleras av en taligenkänning som körs på enheten.
setSpeechChecker(whisperChecker);

// Demoläget (GitHub Pages) har ingen server: en låtsasbackend i webbläsaren svarar i stället.
if (import.meta.env.VITE_DEMO) (await import('./demo/backend')).installDemoBackend();

const oauthReturn = takeOAuthReturn();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <AppProvider oauthReturn={oauthReturn}>
        <App />
      </AppProvider>
    </BrowserRouter>
  </StrictMode>,
);
