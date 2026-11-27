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

const oauthReturn = takeOAuthReturn();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AppProvider oauthReturn={oauthReturn}>
        <App />
      </AppProvider>
    </BrowserRouter>
  </StrictMode>,
);
