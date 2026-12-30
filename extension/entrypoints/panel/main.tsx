import { createRoot } from 'react-dom/client';

import { App } from '../../src/ui/App';
import '../../src/ui/app.css';

const params = new URLSearchParams(window.location.search);
const surface = params.get('surface') === 'sidepanel' || (params.get('surface') !== 'hover' && window.parent === window)
  ? 'sidepanel'
  : 'hover';

createRoot(document.getElementById('root')!).render(<App surface={surface} />);
