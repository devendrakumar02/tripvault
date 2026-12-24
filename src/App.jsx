import { useState } from 'react';
import { clearSession, getSession } from './lib/crypto.js';
import Gallery from './pages/Gallery.jsx';
import Home from './pages/Home.jsx';

export default function App() {
  const [session, setSession] = useState(() => getSession());

  function handleExit() {
    clearSession();
    setSession(null);
  }

  if (!session) {
    return <Home onEnterAlbum={setSession} />;
  }

  return <Gallery session={session} onExit={handleExit} />;
}
