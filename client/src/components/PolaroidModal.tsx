import { useEffect, useState } from 'react';
import { Download, Loader2, X } from 'lucide-react';
import type { PublicPuzzle, Room, User } from '../lib/api';
import { renderPolaroidDataUrl } from '../lib/polaroid';

interface PolaroidModalProps {
  room: Room;
  puzzle: PublicPuzzle;
  members: User[];
  elapsedLabel: string;
  onClose: () => void;
}

export function PolaroidModal({
  room,
  puzzle,
  members,
  elapsedLabel,
  onClose,
}: PolaroidModalProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setDataUrl(null);
    setError(null);

    renderPolaroidDataUrl({ room, puzzle, members, elapsedLabel })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setError('Não foi possível gerar a foto lembrança.');
      });

    return () => {
      cancelled = true;
    };
  }, [room, puzzle, members, elapsedLabel]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleDownload = () => {
    if (!dataUrl) return;
    const slug = (room.name.trim() || `sala-${room.code}`)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `preululu-${slug || room.code}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      className="polaroid-overlay ui-interactive"
      role="dialog"
      aria-modal="true"
      aria-label="Foto lembrança do quebra-cabeça"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="panel polaroid-modal">
        <div className="polaroid-modal-head">
          <h3>Foto lembrança</h3>
          <button
            type="button"
            className="btn-hud btn-hud-leave"
            onClick={onClose}
            aria-label="Fechar foto lembrança"
            style={{ padding: 6 }}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="polaroid-preview-stage">
          {error ? (
            <p className="polaroid-status">{error}</p>
          ) : !dataUrl ? (
            <div className="polaroid-status">
              <Loader2 size={22} className="polaroid-spin" aria-hidden="true" />
              <span>Revelando foto...</span>
            </div>
          ) : (
            <img
              src={dataUrl}
              alt="Foto lembrança estilo Polaroid do quebra-cabeça concluído"
              className="polaroid-img"
            />
          )}
        </div>

        <div className="polaroid-modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Fechar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleDownload}
            disabled={!dataUrl}
          >
            <Download size={16} aria-hidden="true" />
            Baixar foto
          </button>
        </div>
      </div>
    </div>
  );
}
