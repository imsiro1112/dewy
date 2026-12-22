import { useEffect, useRef, useState } from 'react';
import Home from './components/Home';
import Editor, { type Entry } from './components/Editor';
import Enhance from './components/Enhance';
import Batch, { BATCH_MAX } from './components/Batch';
import { clearRecents, listRecents, type Recent } from './lib/store';

export default function App() {
  const [entry, setEntry] = useState<Entry | null>(null);
  const [tool, setTool] = useState<string | undefined>();
  const [recents, setRecents] = useState<Recent[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<string | undefined>(undefined);
  const hdInput = useRef<HTMLInputElement>(null);
  const batchInput = useRef<HTMLInputElement>(null);
  const [hd, setHd] = useState<File | null>(null);
  const [batch, setBatch] = useState<File[] | null>(null);
  const open = (file: Blob, t?: string) => { setTool(t); setEntry({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, file }); };

  const refresh = () => listRecents().then(setRecents);
  useEffect(() => { refresh(); }, []);
  useEffect(() => {
    const dark = !!(entry || hd || batch);
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#161616' : '#ffffff');
    document.body.classList.toggle('dark', dark);
  }, [entry, hd, batch]);

  return (
    <>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => {
        const f = e.target.files?.[0]; e.target.value = '';
        if (!f) return;
        open(f, pending.current);
      }} />
      <input ref={hdInput} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setHd(f); }} />
      <input ref={batchInput} type="file" accept="image/*" multiple hidden onChange={(e) => { const f = Array.from(e.target.files ?? []).slice(0, BATCH_MAX); e.target.value = ''; if (f.length) setBatch(f); }} />
      {hd ? <Enhance file={hd} onExit={() => setHd(null)} onEdit={(b) => { setHd(null); open(b); }} />
        : batch ? <Batch files={batch} recents={recents} onExit={() => setBatch(null)} />
        : entry
        ? <Editor key={entry.id} entry={entry} initialTool={tool} onExit={() => { setEntry(null); refresh(); }} onEnhance={(f) => { setEntry(null); refresh(); setHd(f); }} />
        : <Home recents={recents}
            onPick={(t) => {
              pending.current = t;
              (t === 'hd' ? hdInput : t === 'batch' ? batchInput : input).current?.click();
            }}
            onOpen={(r) => { setTool(undefined); setEntry({ id: r.id, file: r.file, state: r.state, assets: r.assets }); }}
            onClear={() => clearRecents().then(refresh)} />}
    </>
  );
}
