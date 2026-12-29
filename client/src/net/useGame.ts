import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Ack, ClientToServerEvents, RoomState, ServerToClientEvents, Session } from '../../../shared/types.ts';
import { savedSession } from '../lib/storage.ts';

type Events = ClientToServerEvents;
type Payload<E extends keyof Events> = Parameters<Events[E]>[0];
type Data<E extends keyof Events> = Parameters<Events[E]>[1] extends (r: Ack<infer D>) => void ? D : never;

export type Send = <E extends keyof Events>(event: E, payload: Payload<E>) => Promise<Ack<Data<E>>>;

export interface Snapshot extends RoomState {
  /** Momento en que llegó, para descontar el temporizador en el móvil. */
  receivedAt: number;
}

export interface Toast {
  id: number;
  text: string;
  tone: 'error' | 'info';
}

export function useGame() {
  const socketRef = useRef<Socket<ServerToClientEvents, ClientToServerEvents> | null>(null);
  const [state, setState] = useState<Snapshot | null>(null);
  const [online, setOnline] = useState(false);
  const [restoring, setRestoring] = useState(() => savedSession.active() !== null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const notify = useCallback((text: string, tone: Toast['tone'] = 'error') => {
    const id = ++toastId.current;
    setToasts((list) => [...list.filter((t) => t.text !== text), { id, text, tone }].slice(-3));
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4200);
  }, []);

  const send = useCallback<Send>(
    (event, payload) =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        const offline = () => {
          notify('Sin conexión. Reintentando…');
          resolve({ ok: false, code: 'OFFLINE', error: 'Sin conexión.' });
        };
        if (!socket?.connected) return offline();
        (socket.timeout(8000).emit as any)(event, payload, (timeout: Error | null, reply: Ack<any>) => {
          if (timeout) return offline();
          if (!reply.ok) notify(reply.error);
          else if (event === 'room:create' || event === 'room:join' || event === 'session:resume') {
            savedSession.save(reply.data as Session);
          } else if (event === 'room:leave') {
            savedSession.clear();
            setState(null);
          }
          resolve(reply);
        });
      }),
    [notify],
  );

  useEffect(() => {
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(import.meta.env.VITE_SERVER_URL || location.origin, {
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('connect', async () => {
      setOnline(true);
      const session = savedSession.active();
      if (session) {
        const reply = await send('session:resume', { token: session.token });
        if (!reply.ok && reply.code === 'SESSION_INVALID') {
          savedSession.clear();
          setState(null);
        }
      }
      setRestoring(false);
    });
    socket.on('disconnect', () => setOnline(false));
    socket.on('state', (next) => setState({ ...next, receivedAt: Date.now() }));
    socket.on('session:ended', ({ reason }) => {
      savedSession.clear();
      setState(null);
      notify(reason, 'info');
    });

    // Al desbloquear el móvil, reconecta sin esperar al siguiente reintento.
    const wake = () => {
      if (document.visibilityState === 'visible' && !socket.connected) socket.connect();
    };
    document.addEventListener('visibilitychange', wake);
    return () => {
      document.removeEventListener('visibilitychange', wake);
      socket.close();
    };
  }, [send, notify]);

  return { state, online, restoring, toasts, send, notify };
}
