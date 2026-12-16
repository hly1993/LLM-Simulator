import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/components.css';
import './styles/llm-animation.css';

const container = document.getElementById('root');
if (!container) throw new Error('missing #root');

createRoot(container).render(<App />);
