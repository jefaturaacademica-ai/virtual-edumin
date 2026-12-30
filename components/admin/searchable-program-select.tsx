'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Search, ChevronDown, X, Check } from 'lucide-react';

export interface SearchableProgramOption {
  value: string;
  label: string;
  badge?: string;
  disabled?: boolean;
  disabledLabel?: string;
}

interface SearchableProgramSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SearchableProgramOption[];
  placeholder: string;
  searchPlaceholder?: string;
  accent?: 'indigo' | 'emerald' | 'amber';
}

function normalizarBusqueda(texto: string): string {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

const ACCENT_STYLES = {
  indigo: {
    borderOpen: 'border-indigo-500 ring-2 ring-indigo-500/20',
    focusBorder: 'focus:border-indigo-500',
    badge: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
    selectedItem: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300',
    check: 'text-indigo-600 dark:text-indigo-400',
  },
  emerald: {
    borderOpen: 'border-emerald-500 ring-2 ring-emerald-500/20',
    focusBorder: 'focus:border-emerald-500',
    badge: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    selectedItem: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300',
    check: 'text-emerald-600 dark:text-emerald-400',
  },
  amber: {
    borderOpen: 'border-amber-500 ring-2 ring-amber-500/20',
    focusBorder: 'focus:border-amber-500',
    badge: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
    selectedItem: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300',
    check: 'text-amber-600 dark:text-amber-400',
  },
};

export function SearchableProgramSelect({
  value,
  onChange,
  options,
  placeholder,
  searchPlaceholder = 'Buscar por nombre o código...',
  accent = 'indigo',
}: SearchableProgramSelectProps) {
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const styles = ACCENT_STYLES[accent];

  const opcionSeleccionada = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value]
  );

  const opcionesFiltradas = useMemo(() => {
    const q = normalizarBusqueda(busqueda);
    if (!q) return options;
    return options.filter((opt) => {
      const target = normalizarBusqueda(`${opt.badge || ''} ${opt.label}`);
      return target.includes(q);
    });
  }, [options, busqueda]);

  useEffect(() => {
    if (!abierto) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setAbierto(false);
        setBusqueda('');
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAbierto(false);
        setBusqueda('');
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [abierto]);

  useEffect(() => {
    if (abierto && inputRef.current) {
      inputRef.current.focus();
    }
  }, [abierto]);

  const handleSelect = (opt: SearchableProgramOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setAbierto(false);
    setBusqueda('');
  };

  return (
    <div ref={containerRef} className="relative flex-1 w-full min-w-0">
      <button
        type="button"
        onClick={() => setAbierto((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border text-left text-xs font-bold rounded-xl p-3 outline-none transition-colors cursor-pointer ${
          abierto
            ? styles.borderOpen
            : `border-slate-200 dark:border-slate-700 ${styles.focusBorder}`
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {opcionSeleccionada ? (
            <>
              {opcionSeleccionada.badge && (
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${styles.badge}`}>
                  {opcionSeleccionada.badge}
                </span>
              )}
              <span className="truncate text-slate-900 dark:text-white">
                {opcionSeleccionada.label}
              </span>
            </>
          ) : (
            <span className="truncate text-slate-500 dark:text-slate-400 font-semibold">
              {placeholder}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {opcionSeleccionada && (
            <span
              role="button"
              tabIndex={0}
              title="Limpiar selección"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onChange('');
                }
              }}
              className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
            >
              <X className="size-3.5" />
            </span>
          )}
          <ChevronDown
            className={`size-4 text-slate-400 transition-transform ${abierto ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      {abierto && (
        <div className="absolute left-0 right-0 mt-1.5 z-40 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden animate-in fade-in duration-100">
          <div className="p-2 border-b border-slate-100 dark:border-slate-800">
            <div className="relative">
              <Search className="size-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder={searchPlaceholder}
                className={`w-full pl-8 pr-7 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white placeholder:text-slate-400 outline-none ${styles.focusBorder}`}
              />
              {busqueda && (
                <button
                  type="button"
                  onClick={() => setBusqueda('')}
                  title="Borrar búsqueda"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
            {opcionesFiltradas.length === 0 ? (
              <div className="py-6 px-3 text-center text-xs text-slate-500 dark:text-slate-400">
                No se encontraron resultados
              </div>
            ) : (
              opcionesFiltradas.map((opt) => {
                const seleccionado = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={opt.disabled}
                    onClick={() => handleSelect(opt)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left text-xs transition ${
                      opt.disabled
                        ? 'opacity-50 cursor-not-allowed text-slate-400 dark:text-slate-500'
                        : seleccionado
                        ? `${styles.selectedItem} font-bold cursor-pointer`
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {opt.badge && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                            opt.disabled
                              ? 'bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                              : styles.badge
                          }`}
                        >
                          {opt.badge}
                        </span>
                      )}
                      <span className="truncate">{opt.label}</span>
                    </div>
                    {opt.disabled && opt.disabledLabel ? (
                      <span className="text-[10px] font-semibold shrink-0">
                        {opt.disabledLabel}
                      </span>
                    ) : (
                      seleccionado && <Check className={`size-3.5 shrink-0 ${styles.check}`} />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
