import type { Preview } from '@storybook/react-vite';
import '@fontsource/unbounded/600.css';
import '@fontsource/unbounded/700.css';
import '@fontsource/unbounded/800.css';
import '@fontsource/hanken-grotesk/500.css';
import '@fontsource/hanken-grotesk/700.css';
import '../src/styles.css';
import './preview.css';

const preview: Preview = {
  parameters: {
    layout: 'centered',
    backgrounds: { default: 'geode', values: [{ name: 'geode', value: '#170e2b' }] },
    controls: { expanded: true },
  },
};
export default preview;
