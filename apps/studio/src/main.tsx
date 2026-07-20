import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { bootstrapAppUrls } from '@hermes-flux/ui-prototype';
import App from './App.js';
import { PreviewApp } from './PreviewApp.js';
import '@hermes-flux/ui-prototype/styles/tokens.css';
import '@hermes-flux/ui-prototype/styles/shells.css';
import '@hermes-flux/components-catalog/styles.css';
import './styles.css';

bootstrapAppUrls(import.meta.env, import.meta.env.PROD);

const el = document.getElementById('root');
if (!el) throw new Error('root not found');

// Studio Preview mode: `?preview=<encoded PageSchema>` or `#flux-preview=` opens
// a slim renderer surface without the editor chrome.
const hasPreviewQuery = new URLSearchParams(window.location.search).has('preview');
const hasPreviewHash = window.location.hash.startsWith('#flux-preview=');
const isPreview = hasPreviewQuery || hasPreviewHash;

createRoot(el).render(
  <StrictMode>{isPreview ? <PreviewApp /> : <App />}</StrictMode>,
);
