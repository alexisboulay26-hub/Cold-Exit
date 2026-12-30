import './ui/base.css';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;

async function boot(): Promise<void> {
  const params = new URLSearchParams(location.search);
  if (__DEV_TOOLS__) {
    if (params.has('studio')) return (await import('./dev/studio')).startStudio(canvas, params);
    return (await import('./dev/trackApp')).startTrack(canvas, ui, params);
  }
}

void boot();
