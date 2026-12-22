import { useEffect, useRef, useState } from 'react';
import Home from './components/Home';
import Editor, { type Entry } from './components/Editor';
import { clearRecents, listRecents, type Recent } from './lib/store';

export default function App() {
  const [entry, setEntry] = useState<Entry | null>(null);
  const [tool, setTool] = useState<string | undefined>();
  const [recents, setRecents] = useState<Recent[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<string | undefined>(undefined);

  const refresh = () => listRecents().then(setRecents);
  useEffect(() => { refresh(); }, []);
  useEffect(() => {
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', entry ? '#161616' : '#ffffff');
    document.body.classList.toggle('dark', !!entry);
  }, [entry]);

  return (
    <>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => {
        const f = e.target.files?.[0]; e.target.value = '';
        if (!f) return;
        setTool(pending.current);
        setEntry({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, file: f });
      }} />
      {entry
        ? <Editor key={entry.id} entry={entry} initialTool={tool} onExit={() => { setEntry(null); refresh(); }} />
        : <Home recents={recents}
            onPick={(t) => { pending.current = t; input.current?.click(); }}
            onOpen={(r) => { setTool(undefined); setEntry({ id: r.id, file: r.file, state: r.state, assets: r.assets }); }}
            onClear={() => clearRecents().then(refresh)} />}
    </>
  );
}
