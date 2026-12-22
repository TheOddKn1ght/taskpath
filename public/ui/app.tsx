import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { Auth } from './auth';
import { QuickEntryProvider } from './board';
import { BrandMark } from './brand';
import { PrivacyCopy } from './copy';
import { Dialog } from './dialog';
import { PickerProvider } from './pickers';
import { getSnapshot, subscribe } from './store';
import { ThemeDialog } from './theme';
import { Workspace } from './workspace';

export function App() {
  const state = useSyncExternalStore(subscribe, getSnapshot),
    [publicDialog, setPublicDialog] = useState<'theme' | 'privacy' | null>(null);
  useLayoutEffect(() => {
    document.body.classList.toggle('vault-locked', state.phase !== 'unlocked');
    if (state.phase !== 'unlocked') setPublicDialog(null);
  }, [state.phase, state.epoch]);
  return (
    <>
      {state.phase === 'loading' ? (
        <section id="vault-loading" role="status">
          <h1>
            <BrandMark />
            taskpath<span>.</span>
          </h1>
          <p className="loading-status">
            <span className="loading-spinner" />
            Opening your workspace…
          </p>
        </section>
      ) : state.phase === 'locked' ? (
        <Auth theme={() => setPublicDialog('theme')} privacy={() => setPublicDialog('privacy')} />
      ) : (
        <PickerProvider key={state.epoch}>
          <QuickEntryProvider>
            <Workspace
              theme={() => setPublicDialog('theme')}
              privacy={() => setPublicDialog('privacy')}
            />
          </QuickEntryProvider>
        </PickerProvider>
      )}
      {publicDialog === 'theme' && <ThemeDialog close={() => setPublicDialog(null)} />}{' '}
      {publicDialog === 'privacy' && (
        <Dialog id="privacy-dialog" title="Privacy notice" onClose={() => setPublicDialog(null)}>
          <PrivacyCopy />
        </Dialog>
      )}
    </>
  );
}
