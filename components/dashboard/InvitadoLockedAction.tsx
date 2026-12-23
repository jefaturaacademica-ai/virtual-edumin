'use client';

import React from 'react';

interface InvitadoLockedButtonProps {
  className?: string;
  mensaje?: string;
  children: React.ReactNode;
}

export function InvitadoLockedButton({
  className = '',
  mensaje,
  children,
}: InvitadoLockedButtonProps) {
  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    window.dispatchEvent(
      new CustomEvent('invitado-recurso-bloqueado', {
        detail: mensaje ? { mensaje } : undefined,
      })
    );
  };

  return (
    <button type="button" onClick={handleClick} className={`cursor-pointer ${className}`}>
      {children}
    </button>
  );
}
