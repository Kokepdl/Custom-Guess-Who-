import React, { useEffect, useMemo, useRef, useState } from 'react';
import { initializeApp, getApps } from 'firebase/app';
import {
  collection, deleteDoc, doc, getDoc, getDocs, getFirestore, onSnapshot,
  query, serverTimestamp, setDoc, updateDoc
} from 'firebase/firestore';

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDPWnISqiS5mk2f8VWHXyj3CZgcioznnv8",
  authDomain: "guess-who-f931f.firebaseapp.com",
  projectId: "guess-who-f931f",
  storageBucket: "guess-who-f931f.firebasestorage.app",
  messagingSenderId: "293786998188",
  appId: "1:293786998188:web:1521e6ec5e464372b81609",
};

const app = getApps().length ? getApps()[0] : initializeApp(FIREBASE_CONFIG);
const db = getFirestore(app);
const FRAME_ASPECT = 0.74;

const uid = () => Math.random().toString(36).slice(2, 10);
const roomCode = () => Math.random().toString(36).slice(2, 7).toUpperCase();
const transparentDragImage = (() => {
  if (typeof Image === 'undefined') return null;
  const img = new Image();
  img.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
  return img;
})();
const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

function getImagePlacementStyle(imageAspect = 1, zoom = 1, panX = 0, panY = 0, frameAspect = FRAME_ASPECT) {
  const safeAspect = imageAspect > 0 ? imageAspect : 1;
  let widthPercent = 100;
  let heightPercent = 100;
  if (safeAspect > frameAspect) {
    heightPercent = 100 * zoom;
    widthPercent = (safeAspect / frameAspect) * 100 * zoom;
  } else {
    widthPercent = 100 * zoom;
    heightPercent = (frameAspect / safeAspect) * 100 * zoom;
  }
  const overflowX = Math.max(0, widthPercent - 100);
  const overflowY = Math.max(0, heightPercent - 100);
  const offsetX = (overflowX / 2) * clamp(panX, -1, 1);
  const offsetY = (overflowY / 2) * clamp(panY, -1, 1);
  return {
    width: `${widthPercent}%`,
    height: `${heightPercent}%`,
    left: `calc(50% + ${offsetX}%)`,
    top: `calc(50% + ${offsetY}%)`,
    transform: 'translate(-50%, -50%)'
  };
}

function getDragBounds(containerWidth, containerHeight, imageAspect = 1, zoom = 1) {
  const safeAspect = imageAspect > 0 ? imageAspect : 1;
  const containerAspect = containerWidth / Math.max(containerHeight, 1) || FRAME_ASPECT;
  let renderedWidth = containerWidth;
  let renderedHeight = containerHeight;
  if (safeAspect > containerAspect) {
    renderedHeight = containerHeight * zoom;
    renderedWidth = renderedHeight * safeAspect;
  } else {
    renderedWidth = containerWidth * zoom;
    renderedHeight = renderedWidth / safeAspect;
  }
  return {
    maxOffsetX: Math.max(0, (renderedWidth - containerWidth) / 2),
    maxOffsetY: Math.max(0, (renderedHeight - containerHeight) / 2),
  };
}

async function fileToCompressedDataUrl(file, maxSide = 1200, quality = 0.72) {
  const readAsDataUrl = (f) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(f);
  });

  const src = await readAsDataUrl(file);
  const img = await new Promise((resolve, reject) => {
    const el = new window.Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = src;
  });

  let { width, height } = img;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  width = Math.max(1, Math.round(width * scale));
  height = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, width, height);

  let q = quality;
  let out = canvas.toDataURL('image/jpeg', q);
  while (out.length > 900000 && q > 0.35) {
    q -= 0.07;
    out = canvas.toDataURL('image/jpeg', q);
  }
  return { dataUrl: out, aspect: width / Math.max(height, 1) };
}

function Button({ children, className = '', ...props }) {
  return <button className={`btn ${className}`} {...props}>{children}</button>;
}
function SecondaryButton({ children, className = '', ...props }) {
  return <button className={`btn btn-secondary ${className}`} {...props}>{children}</button>;
}
function Card({ children, className = '' }) {
  return <div className={`card ${className}`}>{children}</div>;
}
function Input(props) { return <input className="input" {...props} />; }


function InviteBox({ roomCode, joinCode, setJoinCode, showJoinInput=false }) {
  const [copied, setCopied] = useState(false);
  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (e) {}
  };
  return (
    <Card>
      <div className="card-title mb12">Invitar</div>
      <div className="result-box">
        <div className="muted small">Código de sala</div>
        <div style={{fontSize:'1.5rem', fontWeight:700, letterSpacing:'.2em'}}>{roomCode}</div>
      </div>
      <Button className="mt8" onClick={copyCode}>{copied ? 'Copiado' : 'Copiar código'}</Button>
      {showJoinInput && (
        <div className="mt12">
          <div className="muted small mb12">Ingresar código</div>
          <Input value={joinCode} onChange={(e)=>setJoinCode(e.target.value.toUpperCase())} placeholder="Código de sala" />
        </div>
      )}
    </Card>
  );
}


function CharacterTile({
  character,
  crossed,
  onToggle,
  readOnly=false,
  spinning=false,
  className='',
  mainClassName='',
  draggable=false,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd
}) {
  const style = getImagePlacementStyle(character.imageAspect ?? 1, character.zoom || 1, character.panX ?? 0, character.panY ?? 0);
  return (
    <div className={`tile ${crossed ? 'crossed' : ''} ${spinning ? 'spinning' : ''} ${className}`}>
      <button
        className={`tile-main ${mainClassName}`}
        onClick={readOnly ? undefined : onToggle}
        draggable={draggable}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDrop={onDrop}
        onDragEnd={onDragEnd}
      >
        <div className="tile-image-wrap">
          {character.image ? <img src={character.image} alt={character.name} className="tile-image" style={style} draggable={false} /> : <div className="tile-empty">🖼️</div>}
        </div>
        <div className="tile-name">{character.name}</div>
      </button>
      {crossed && <div className="tile-cross">✕</div>}
    </div>
  );
}

function Board({ title, secretName, subtitle, characters, crossedIds, onToggle, readOnly=false, gridCols=7 }) {
  return (
    <Card>
      <div className="board-head">
        <div>
          <div className="card-title">{title}</div>
          {subtitle ? <div className="muted small">{subtitle}</div> : null}
        </div>
        {secretName ? <div className="secret-pill">{secretName}</div> : null}
      </div>
      {characters.length === 0 ? <div className="empty-state">No hay personajes todavía.</div> : (
        <div className="grid-chars" style={{ gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))` }}>
          {characters.map(c => <CharacterTile key={c.id} character={c} crossed={crossedIds.includes(c.id)} onToggle={() => onToggle(c.id)} readOnly={readOnly} />)}
        </div>
      )}
    </Card>
  );
}

function CharacterEditor({ open, onClose, initialCharacter, onSave }) {
  const [name, setName] = useState('');
  const [image, setImage] = useState('');
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [zoom, setZoom] = useState(1.15);
  const [imageAspect, setImageAspect] = useState(1);
  const [dragging, setDragging] = useState(false);
  const previewRef = useRef(null);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  useEffect(() => {
    if (!open) return;
    setName(initialCharacter?.name || '');
    setImage(initialCharacter?.image || '');
    setPanX(initialCharacter?.panX ?? 0);
    setPanY(initialCharacter?.panY ?? 0);
    setZoom(initialCharacter?.zoom ?? 1.15);
    setImageAspect(initialCharacter?.imageAspect ?? 1);
  }, [open, initialCharacter]);

  useEffect(() => {
    if (!dragging) return;
    const move = (clientX, clientY) => {
      const rect = previewRef.current.getBoundingClientRect();
      const dx = clientX - dragStartRef.current.x;
      const dy = clientY - dragStartRef.current.y;
      const { maxOffsetX, maxOffsetY } = getDragBounds(rect.width, rect.height, imageAspect, zoom);
      setPanX(maxOffsetX > 0 ? clamp(dragStartRef.current.panX + dx / maxOffsetX, -1, 1) : 0);
      setPanY(maxOffsetY > 0 ? clamp(dragStartRef.current.panY + dy / maxOffsetY, -1, 1) : 0);
    };
    const mm = e => { e.preventDefault(); move(e.clientX, e.clientY); };
    const mu = () => setDragging(false);
    const tm = e => { if (!e.touches[0]) return; e.preventDefault(); move(e.touches[0].clientX, e.touches[0].clientY); };
    window.addEventListener('mousemove', mm);
    window.addEventListener('mouseup', mu);
    window.addEventListener('touchmove', tm, { passive: false });
    window.addEventListener('touchend', mu);
    return () => {
      window.removeEventListener('mousemove', mm);
      window.removeEventListener('mouseup', mu);
      window.removeEventListener('touchmove', tm);
      window.removeEventListener('touchend', mu);
    };
  }, [dragging, imageAspect, zoom]);

  if (!open) return null;
  const previewStyle = getImagePlacementStyle(imageAspect, zoom, panX, panY);

  return (
    <div className="modal-backdrop">
      <div className="modal">
        <div className="modal-head">
          <div className="card-title">{initialCharacter ? 'Editar personaje' : 'Nuevo personaje'}</div>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <div className="editor-grid">
          <div className="editor-side">
            <label className="label">Imagen</label>
            <input type="file" accept="image/*" onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const { dataUrl, aspect } = await fileToCompressedDataUrl(file);
                setImage(dataUrl);
                setImageAspect(aspect);
                setPanX(0);
                setPanY(0);
              } catch (err) {
                console.error('No se pudo procesar la imagen', err);
              }
            }} />
            <label className="label">Nombre</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre del personaje" />
            <label className="label">Zoom {zoom.toFixed(2)}x</label>
            <input type="range" min="0.7" max="5.5" step="0.01" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
            <SecondaryButton onClick={() => { setPanX(0); setPanY(0); setZoom(1.15); }}>Reset posición</SecondaryButton>
            <Button onClick={() => onSave({ id: initialCharacter?.id || uid(), name: name.trim() || 'Personaje', image, panX, panY, zoom, imageAspect })}>Guardar personaje</Button>
          </div>
          <div className="editor-preview-wrap">
            <div ref={previewRef} className={`editor-preview ${dragging ? 'dragging' : ''}`} onMouseDown={(e) => { if (!image) return; e.preventDefault(); setDragging(true); dragStartRef.current = { x: e.clientX, y: e.clientY, panX, panY }; }} onTouchStart={(e) => { if (!image || !e.touches[0]) return; setDragging(true); dragStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, panX, panY }; }}>
              {image ? <img src={image} alt="preview" className="preview-img" style={previewStyle} draggable={false} /> : <div className="tile-empty">🖼️</div>}
              <div className="preview-frame" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [screen, setScreen] = useState('home');
  const [homeRoomCode] = useState(roomCode());
  const [room, setRoom] = useState(homeRoomCode);
  const [joinCode, setJoinCode] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('host');
  const [characters, setCharacters] = useState([]);
  const PRESETS_STORAGE_KEY = 'guesswho_presets_filebackup_v1';
  const [presets, setPresets] = useState(() => {
    try {
      const raw = window.localStorage.getItem(PRESETS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [activePreset, setActivePreset] = useState('');
  const [presetOpen, setPresetOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCharacter, setEditingCharacter] = useState(null);
  const [player1Name, setPlayer1Name] = useState('Jugador 1');
  const [player2Name, setPlayer2Name] = useState('Jugador 2');
  const [spectators, setSpectators] = useState([]);
  const [player1Crossed, setPlayer1Crossed] = useState([]);
  const [player2Crossed, setPlayer2Crossed] = useState([]);
  const [player1SecretId, setPlayer1SecretId] = useState(null);
  const [player2SecretId, setPlayer2SecretId] = useState(null);
  const [rouletteIndex, setRouletteIndex] = useState(0);
  const [rouletteRunning, setRouletteRunning] = useState(false);
  const [secretsAssigned, setSecretsAssigned] = useState(false);
  const [error, setError] = useState('');
  const [gridCols, setGridCols] = useState(() => {
    try {
      const raw = window.localStorage.getItem('guesswho_gridcols_v1');
      const parsed = raw ? Number(raw) : 7;
      return Number.isFinite(parsed) ? Math.min(12, Math.max(6, parsed)) : 7;
    } catch {
      return 7;
    }
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const dragCharacterId = useRef(null);
  const clientId = useRef(uid()).current;

  const connectedList = useMemo(() => [player1Name, player2Name, ...spectators.map(s => s.name)].filter(Boolean), [player1Name, player2Name, spectators]);
  const mySecretName = role === 'player' ? characters.find(c => c.id === player2SecretId)?.name || '' : characters.find(c => c.id === player1SecretId)?.name || '';
  const mySecretCharacter = role === 'player'
    ? (characters.find(c => c.id === player2SecretId) || null)
    : (characters.find(c => c.id === player1SecretId) || null);
  const rouletteCharacter1 = rouletteRunning
    ? (characters[rouletteIndex] || null)
    : (characters.find(c => c.id === player1SecretId) || null);
  const rouletteCharacter2 = rouletteRunning
    ? (characters[(rouletteIndex + Math.max(1, Math.floor(characters.length / 2))) % Math.max(characters.length, 1)] || null)
    : (characters.find(c => c.id === player2SecretId) || null);
  const rouletteCharacter = role === 'player' ? rouletteCharacter2 : rouletteCharacter1;

  useEffect(() => {
    if (screen !== 'roulette' || !rouletteRunning || characters.length === 0) return;
    const interval = window.setInterval(() => {
      setRouletteIndex(prev => (prev + 1) % characters.length);
    }, 90);
    return () => window.clearInterval(interval);
  }, [screen, rouletteRunning, characters.length]);

  useEffect(() => {
    try { window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets)); } catch {}
  }, [presets]);

  useEffect(() => {
    try { window.localStorage.setItem('guesswho_gridcols_v1', String(gridCols)); } catch {}
  }, [gridCols]);

  useEffect(() => {
    if (screen === 'home' || !room) return;
    const roomRef = doc(db, 'rooms', room);
    const charsRef = collection(db, 'rooms', room, 'characters');
    const presenceRef = collection(db, 'rooms', room, 'presence');
    const boardsRef = collection(db, 'rooms', room, 'boards');

    const unsubRoom = onSnapshot(roomRef, (snap) => {
      const d = snap.data();
      if (!d) return;
      setScreen(d.status === 'game' ? 'game' : d.status === 'roulette' ? 'roulette' : 'lobby');
      setPlayer1SecretId(d.player1SecretId || null);
      setPlayer2SecretId(d.player2SecretId || null);
      setRouletteRunning(!!d.rouletteRunning);
      setSecretsAssigned(!!d.secretsAssigned);
    });
    const unsubChars = onSnapshot(query(charsRef), (snap) =>
      setCharacters(
        snap.docs
          .map(d => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999))
      )
    );
    const unsubPresence = onSnapshot(query(presenceRef), (snap) => {
      const all = snap.docs.map(d => d.data());
      setPlayer1Name(all.find(x => x.role === 'host')?.name || 'Jugador 1');
      setPlayer2Name(all.find(x => x.role === 'player')?.name || 'Jugador 2');
      setSpectators(all.filter(x => x.role === 'spectator'));
    });
    const unsubBoards = onSnapshot(query(boardsRef), (snap) => {
      const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setPlayer1Crossed(docs.find(x => x.id === 'player1')?.crossedIds || []);
      setPlayer2Crossed(docs.find(x => x.id === 'player2')?.crossedIds || []);
    });
  }, [room, screen]);

  const upsertPresence = async (targetRoom, roleValue) => {
    await setDoc(doc(db, 'rooms', targetRoom, 'presence', clientId), { clientId, name: name.trim() || (roleValue === 'spectator' ? `Spectator-${clientId.slice(0,4)}` : roleValue === 'host' ? 'Host' : 'Jugador 2'), role: roleValue, updatedAt: serverTimestamp() }, { merge: true });
  };

  const createRoom = async () => {
    const code = homeRoomCode;
    setRoom(code); setRole('host'); setError('');
    await setDoc(doc(db, 'rooms', code), { code, createdAt: serverTimestamp(), hostName: name.trim() || 'Host', status: 'lobby', player1SecretId: null, player2SecretId: null, rouletteRunning: false, secretsAssigned: false, activePresetName: '' }, { merge: true });
    await setDoc(doc(db, 'rooms', code, 'boards', 'player1'), { crossedIds: [] });
    await setDoc(doc(db, 'rooms', code, 'boards', 'player2'), { crossedIds: [] });
    await upsertPresence(code, 'host');
    setScreen('lobby');
  };

  const joinAs = async (joinRole) => {
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    const snap = await getDoc(doc(db, 'rooms', code));
    if (!snap.exists()) { setError('La sala no existe.'); return; }
    setRole(joinRole); setRoom(code); setError('');
    await upsertPresence(code, joinRole);
    setScreen('lobby');
  };

  const saveCharacter = async (character) => {
    const isEditing = !!editingCharacter;
    const nextOrder = isEditing ? (editingCharacter.order ?? 0) : characters.length;
    await setDoc(doc(db, 'rooms', room, 'characters', character.id), { ...character, order: nextOrder }, { merge: true });
    setEditorOpen(false);
    setEditingCharacter(null);
  };

  const savePreset = async (presetName) => {
    if (!presetName.trim()) return;
    if (presets.some(p => p.name.toLowerCase() === presetName.toLowerCase())) {
      if (!window.confirm(`Ya existe una plantilla llamada "${presetName}". ¿Quieres sobrescribirla?`)) return;
    }
    const next = [
      ...presets.filter(p => p.name.toLowerCase() !== presetName.toLowerCase()),
      { name: presetName, characters }
    ];
    setPresets(next);
    setActivePreset(presetName);
    setNewPresetName('');
  };

  const loadPreset = async (presetName) => {
    const preset = presets.find(p => p.name === presetName);
    if (!preset) return;
    const charsCol = collection(db, 'rooms', room, 'characters');
    const snap = await getDocs(charsCol);
    await Promise.all(snap.docs.map(d => deleteDoc(d.ref)));
    await Promise.all(
      preset.characters.map((character, index) =>
        setDoc(doc(db, 'rooms', room, 'characters', character.id), { ...character, order: index })
      )
    );
    setActivePreset(presetName);
    setPresetOpen(false);
  };

  const deletePreset = async (presetName) => {
    setPresets(prev => prev.filter(p => p.name !== presetName));
    if (activePreset === presetName) setActivePreset('');
  };

  const exportPresetsToFile = () => {
    const payload = {
      app: 'guess-who',
      version: 1,
      exportedAt: new Date().toISOString(),
      presets,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'guess-who-presets.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  };

  const importPresetsFromFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      const parsed = JSON.parse(content);
      const imported = Array.isArray(parsed) ? parsed : Array.isArray(parsed.presets) ? parsed.presets : [];
      if (!imported.length) {
        window.alert('El archivo no contiene plantillas válidas.');
        return;
      }
      setPresets(prev => {
        const map = new Map(prev.map(preset => [preset.name.toLowerCase(), preset]));
        imported.forEach(preset => {
          if (preset?.name && Array.isArray(preset.characters)) {
            map.set(preset.name.toLowerCase(), { name: preset.name, characters: preset.characters });
          }
        });
        return Array.from(map.values());
      });
      window.alert('Plantillas cargadas correctamente.');
    } catch (error) {
      console.error(error);
      window.alert('No se pudo leer el archivo de plantillas.');
    } finally {
      event.target.value = '';
    }
  };

  const removeCharacter = async (id) => { await deleteDoc(doc(db, 'rooms', room, 'characters', id)); };

  const persistCharacterOrder = async (nextCharacters) => {
    setCharacters(nextCharacters);
    await Promise.all(
      nextCharacters.map((character, index) =>
        setDoc(doc(db, 'rooms', room, 'characters', character.id), { order: index }, { merge: true })
      )
    );
  };

  const moveCharacter = async (dragId, targetId) => {
    if (!dragId || !targetId || dragId === targetId) return;
    const next = [...characters];
    const from = next.findIndex((c) => c.id === dragId);
    const to = next.findIndex((c) => c.id === targetId);
    if (from === -1 || to === -1) return;
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    await persistCharacterOrder(next);
  };

  const toggleCross = async (playerDoc, current, id, setState) => {
    const next = current.includes(id) ? current.filter(x => x !== id) : [...current, id];
    setState(next);
    await setDoc(doc(db, 'rooms', room, 'boards', playerDoc), { crossedIds: next }, { merge: true });
  };

  const startRoulette = async () => {
    if (!characters.length) return;
    await updateDoc(doc(db, 'rooms', room), { status: 'roulette', rouletteRunning: true, secretsAssigned: false });
    setRouletteIndex(0);
    window.setTimeout(async () => {
      const first = characters[Math.floor(Math.random() * characters.length)];
      let second = characters[Math.floor(Math.random() * characters.length)];
      if (characters.length > 1) while (second.id === first.id) second = characters[Math.floor(Math.random() * characters.length)];
      await updateDoc(doc(db, 'rooms', room), { player1SecretId: first.id, player2SecretId: second.id, rouletteRunning: false, secretsAssigned: true });
      setRouletteIndex(characters.findIndex(c => c.id === first.id));
    }, 2200);
  };

  const leaveToHome = () => { setScreen('home'); setRole('host'); setRoom(homeRoomCode); setJoinCode(''); setError(''); };
  const goBack = async () => {
    const roomRef = doc(db, 'rooms', room);
    if (screen === 'game') await updateDoc(roomRef, { status: 'roulette' });
    else if (screen === 'roulette') await updateDoc(roomRef, { status: 'lobby' });
    else if (screen === 'lobby') setScreen('home');
  };

  return (
    <div className="app">
      <div className="container">
        <div className="topbar">
          <div className="topbar-left">
            {screen !== 'home' && <SecondaryButton onClick={goBack}>← Volver</SecondaryButton>}
            <h1>Guess Who</h1>
          </div>
          <div className="topbar-right">
            {screen !== 'home' && (
              <>
                <div className="secret-pill">Sala {room}</div>
                <button className="icon-gear topbar-gear" onClick={() => setSettingsOpen(v => !v)} aria-label="Ajustes de cuadrícula">⚙</button>
              </>
            )}
            {screen !== 'home' && <SecondaryButton onClick={leaveToHome}>Cerrar partida</SecondaryButton>}
            {screen !== 'home' && settingsOpen ? (
              <div className="settings-popover">
                <div className="muted small">Tamaño de cuadrícula: {gridCols} columnas</div>
                <input
                  className="range-input"
                  type="range"
                  min="6"
                  max="12"
                  step="1"
                  value={gridCols}
                  onChange={(e) => setGridCols(Number(e.target.value))}
                />
              </div>
            ) : null}
          </div>
        </div>

        {error ? <Card><div className="error-box">{error}</div></Card> : null}

        {screen === 'home' && (
          <div className="home-grid">
            <Card>
              <div className="stack gap16">
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre" />
                <div className="row gap12 wrap">
                  <Button onClick={createRoom}>Crear sala</Button>
                  <SecondaryButton onClick={() => joinAs('player')}>Unirse como jugador</SecondaryButton>
                  <SecondaryButton onClick={() => joinAs('spectator')}>Ver como espectador</SecondaryButton>
                </div>
              </div>
            </Card>
            <InviteBox roomCode={screen === 'home' ? homeRoomCode : room} joinCode={joinCode} setJoinCode={setJoinCode} showJoinInput />
          </div>
        )}

        {screen === 'lobby' && (
          <div className="main-grid">
            <div className="stack gap16">
              <div className="two-cols">
                <Card><div className="player-slot"><div><div className="muted small">Puesto 1</div><div className="slot-name">{player1Name}</div></div><div className="badge">Listo</div></div></Card>
                <Card><div className="player-slot"><div><div className="muted small">Puesto 2</div><div className="slot-name">{player2Name}</div></div><div className="badge secondary">En línea</div></div></Card>
              </div>
              <Card>
                <div className="row between wrap gap12">
                  <div className="card-title">Personajes</div>
                  {role === 'host' && <Button onClick={() => { setEditingCharacter(null); setEditorOpen(true); }}>+ Añadir personaje</Button>}
                </div>
                {role === 'host' && (
                  <div className="preset-box">
                    <button className="preset-toggle" onClick={() => setPresetOpen(v => !v)}>
                      <div><div className="muted small">Plantillas</div><div>{activePreset || 'Sin plantilla seleccionada'}</div></div>
                      <span>{presetOpen ? '▴' : '▾'}</span>
                    </button>
                    {presetOpen && (
                      <div className="stack gap12 mt12">
                        {presets.length ? presets.map(p => (
                          <div key={p.name} className="preset-item">
                            <button className="preset-load" onClick={() => loadPreset(p.name)}>{p.name} <span className="muted small">({p.characters.length})</span></button>
                            <SecondaryButton onClick={() => deletePreset(p.name)}>Eliminar</SecondaryButton>
                          </div>
                        )) : <div className="muted">No hay plantillas cargadas.</div>}
                        <Input value={newPresetName} onChange={(e) => setNewPresetName(e.target.value)} placeholder="Nombre de nueva plantilla" />
                        <Button onClick={() => savePreset(newPresetName)}>Guardar plantilla actual</Button>
                        <div className="preset-actions">
                          <SecondaryButton onClick={exportPresetsToFile}>Descargar archivo</SecondaryButton>
                          <label className="secondary-btn file-import">
                            Cargar archivo
                            <input type="file" accept="application/json" onChange={importPresetsFromFile} style={{ display: 'none' }} />
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                )}
                {characters.length ? (
                  <>
                    {role === 'host' && <div className="muted small mt12">Arrastra las tarjetas para acomodarlas como quieras.</div>}
                    <div className="grid-chars mt12" style={{ gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))` }}>
                      {characters.map(c => (
                        <div
                          key={c.id}
                          className={`stack gap8 drag-card ${gridCols >= 9 ? 'drag-card-dense' : ''}`}
                        >
                          <CharacterTile
                            character={c}
                            crossed={false}
                            onToggle={() => {}}
                            readOnly
                            className="drag-tile-shell"
                            mainClassName="drag-handle"
                            draggable={role === 'host'}
                            onDragStart={(e) => { dragCharacterId.current = c.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.dropEffect = 'move'; if (transparentDragImage) e.dataTransfer.setDragImage(transparentDragImage, 0, 0); e.currentTarget.classList.add('dragging'); }}
                            onDragOver={(e) => { if (role === 'host') { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } }}
                            onDrop={async (e) => { e.preventDefault(); if (role === 'host') await moveCharacter(dragCharacterId.current, c.id); }}
                            onDragEnd={(e) => { e.currentTarget.classList.remove('dragging'); }}
                          />
                          {role === 'host' && (
                            <div className={`char-actions ${gridCols >= 9 ? "compact" : ""}`}>
                              <SecondaryButton onClick={() => { setEditingCharacter(c); setEditorOpen(true); }}>Editar</SecondaryButton>
                              <SecondaryButton onClick={() => removeCharacter(c.id)}>Quitar</SecondaryButton>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                ) : <div className="empty-state mt12">Aún no hay personajes.</div>}
              </Card>
            </div>
            <div className="stack gap16">
              <Card><div className="card-title mb12">Conectados</div><div className="stack gap8">{connectedList.map((n,i) => <div className="presence" key={`${n}-${i}`}>{n}</div>)}</div></Card>
              <Card>
                <div className="card-title mb12">Sala</div>
                <div className="muted">Jugadores: 2</div>
                <div className="muted mb12">Espectadores: {spectators.length}</div>
                {role === 'host' && <Button onClick={startRoulette}>Sortear personaje</Button>}
              </Card>
            </div>
          </div>
        )}

        {screen === 'roulette' && (
          <div className="main-grid">
            <div className="stack gap16">
              {role === 'spectator' ? (
                <div className="two-cols">
                  <Card>
                    <div className="card-title mb12">Sorteo Jugador 1</div>
                    <div className="roulette-wrap">
                      {rouletteCharacter1 ? <div className="roulette-card"><CharacterTile character={rouletteCharacter1} crossed={false} onToggle={() => {}} readOnly spinning={rouletteRunning} /></div> : <div className="muted">No hay personajes.</div>}
                    </div>
                    {secretsAssigned ? <div className="result-box mt12"><div className="muted small">Jugador 1</div><div>{characters.find(c => c.id === player1SecretId)?.name || '—'}</div></div> : null}
                  </Card>
                  <Card>
                    <div className="card-title mb12">Sorteo Jugador 2</div>
                    <div className="roulette-wrap">
                      {rouletteCharacter2 ? <div className="roulette-card"><CharacterTile character={rouletteCharacter2} crossed={false} onToggle={() => {}} readOnly spinning={rouletteRunning} /></div> : <div className="muted">No hay personajes.</div>}
                    </div>
                    {secretsAssigned ? <div className="result-box mt12"><div className="muted small">Jugador 2</div><div>{characters.find(c => c.id === player2SecretId)?.name || '—'}</div></div> : null}
                  </Card>
                </div>
              ) : (
                <Card>
                  <div className="card-title mb12">Sorteo</div>
                  <div className="roulette-wrap">
                    {rouletteCharacter ? <div className="roulette-card"><CharacterTile character={rouletteCharacter} crossed={false} onToggle={() => {}} readOnly spinning={rouletteRunning} /></div> : <div className="muted">No hay personajes.</div>}
                  </div>
                  {secretsAssigned ? <div className="result-box mt12"><div className="muted small">Tu personaje</div><div>{mySecretName || '—'}</div></div> : null}
                </Card>
              )}
            </div>
            <div className="stack gap16">
              <Card><div className="card-title mb12">Conectados</div><div className="stack gap8">{connectedList.map((n,i) => <div className="presence" key={`${n}-${i}`}>{n}</div>)}</div></Card>
              <Card>
                <div className="card-title mb12">Acción</div>
                <div className="muted mb12">{rouletteRunning ? 'Girando...' : secretsAssigned ? 'Listo para entrar a la partida.' : 'Prepara el sorteo.'}</div>
                {role === 'host' && <Button onClick={startRoulette} disabled={rouletteRunning}>Volver a girar</Button>}
                <SecondaryButton className="mt8" onClick={() => updateDoc(doc(db, 'rooms', room), { status: 'game' })} disabled={!secretsAssigned}>Entrar a la partida</SecondaryButton>
              </Card>
            </div>
          </div>
        )}


{screen === 'game' && role !== 'spectator' && (
          <div className="main-grid">
            <Board
              title="Tu tablero"
              subtitle="Solo tú puedes ver tu personaje."
              secretName=""
              characters={characters}
              crossedIds={role === 'player' ? player2Crossed : player1Crossed}
              onToggle={(id) => role === 'player' ? toggleCross('player2', player2Crossed, id, setPlayer2Crossed) : toggleCross('player1', player1Crossed, id, setPlayer1Crossed)}
              gridCols={gridCols}
            />
            <div className="stack gap16">
              <Card>
                <div className="card-title mb12">Tu personaje</div>
                {mySecretCharacter ? (
                  <div className="secret-preview">
                    <div className="secret-preview-image">
                      <img
                        src={mySecretCharacter.image}
                        alt={mySecretCharacter.name}
                        className="tile-image"
                        style={getImagePlacementStyle(mySecretCharacter.imageAspect ?? 1, mySecretCharacter.zoom || 1, mySecretCharacter.panX ?? 0, mySecretCharacter.panY ?? 0)}
                        draggable={false}
                      />
                    </div>
                    <div className="secret-preview-name">{mySecretCharacter.name}</div>
                  </div>
                ) : <div className="muted">Aún no hay personaje asignado.</div>}
              </Card>
              <Card><div className="card-title mb12">Conectados</div><div className="stack gap8">{connectedList.map((n,i) => <div className="presence" key={`${n}-${i}`}>{n}</div>)}</div></Card>
            </div>
          </div>
        )}

        {screen === 'game' && role === 'spectator' && (
          <div className="stack gap16">
            <div className="spectator-secret-row">
              <Card>
                <div className="card-title mb12">Secreto Jugador 1</div>
                <div className="spectator-secret-card">
                  {characters.find(c => c.id === player1SecretId) ? (
                    <CharacterTile
                      character={characters.find(c => c.id === player1SecretId)}
                      crossed={false}
                      onToggle={() => {}}
                      readOnly
                    />
                  ) : <div className="muted">Sin personaje</div>}
                </div>
              </Card>
              <Card>
                <div className="card-title mb12">Secreto Jugador 2</div>
                <div className="spectator-secret-card">
                  {characters.find(c => c.id === player2SecretId) ? (
                    <CharacterTile
                      character={characters.find(c => c.id === player2SecretId)}
                      crossed={false}
                      onToggle={() => {}}
                      readOnly
                    />
                  ) : <div className="muted">Sin personaje</div>}
                </div>
              </Card>
            </div>

            <div className="two-cols">
              <Board title="Jugador 1" subtitle="Vista completa para espectadores" secretName={characters.find(c => c.id === player1SecretId)?.name || ''} characters={characters} crossedIds={player1Crossed} onToggle={() => {}} readOnly gridCols={gridCols} />
              <Board title="Jugador 2" subtitle="Vista completa para espectadores" secretName={characters.find(c => c.id === player2SecretId)?.name || ''} characters={characters} crossedIds={player2Crossed} onToggle={() => {}} readOnly gridCols={gridCols} />
            </div>
          </div>
        )}

        <CharacterEditor open={editorOpen} onClose={() => { setEditorOpen(false); setEditingCharacter(null); }} initialCharacter={editingCharacter} onSave={saveCharacter} />
      </div>
    </div>
  );
}
