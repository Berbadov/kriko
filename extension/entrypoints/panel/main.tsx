import { createRoot } from 'react-dom/client';

import { App } from '../../src/ui/App';
import '../../src/ui/app.css';

createRoot(document.getElementById('root')!).render(<App surface="hover" />);
