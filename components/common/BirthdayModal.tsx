'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { esCookieInvitadoActiva } from '@/lib/invitado/sessionStore';

interface BirthdayData {
  userId: string;
  fechaHoy: string;
  nombre: string;
  plantilla: {
    id: string;
    nombre: string;
    html: string;
  };
}

export function BirthdayModal() {
  const [data, setData] = useState<BirthdayData | null>(null);
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (esCookieInvitadoActiva()) return;

    let cancelado = false;
    fetch('/api/dashboard/cumpleanos', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (cancelado || !payload?.mostrar || !payload?.plantilla?.html) return;
        const storageKey = `edumin_cumple_visto_${payload.userId}_${payload.fechaHoy}`;
        if (window.localStorage.getItem(storageKey) === '1') return;
        setData(payload);
        setAbierto(true);
      })
      .catch(() => {
        // Silencioso: no interrumpir la navegación si falla el check
      });

    return () => {
      cancelado = true;
    };
  }, []);

  const handleCerrar = () => {
    if (data && typeof window !== 'undefined') {
      const storageKey = `edumin_cumple_visto_${data.userId}_${data.fechaHoy}`;
      window.localStorage.setItem(storageKey, '1');
    }
    setAbierto(false);
  };

  if (!abierto || !data) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCerrar();
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl rounded-3xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl"
      >
        <button
          type="button"
          onClick={handleCerrar}
          aria-label="Cerrar saludo de cumpleaños"
          className="absolute top-3 right-3 z-10 size-9 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white flex items-center justify-center shadow-lg transition cursor-pointer backdrop-blur-xs"
        >
          <X className="w-4 h-4" />
        </button>

        <iframe
          title={`Feliz cumpleaños ${data.nombre}`}
          srcDoc={data.plantilla.html}
          sandbox="allow-scripts"
          className="w-full h-[500px] sm:h-[520px] border-0 block bg-white"
        />
      </div>
    </div>
  );
}
