import { render } from 'preact';
import { initGameDb } from './data';
import { App } from './ui/App';
import './ui/styles.css';

initGameDb();
render(<App />, document.getElementById('app')!);
