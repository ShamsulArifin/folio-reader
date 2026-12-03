import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/caveat/latin-400.css';
import '@fontsource/patrick-hand/latin-400.css';
import '@fontsource/kalam/latin-400.css';
import '@fontsource/indie-flower/latin-400.css';
import '@fontsource/architects-daughter/latin-400.css';
import '@fontsource/reenie-beanie/latin-400.css';
import 'pdfjs-dist/web/pdf_viewer.css';
import App from './App';
import './styles.css';

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
