import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, ImagePlus, Upload, X } from 'lucide-react';
import {
  uploadRoomImage,
  type PublicPuzzle,
  type PuzzleProposal,
  type User,
} from '../lib/api';
import { calculatePuzzleGrids, prepareImageBlob } from '../lib/puzzleGrid';

interface PuzzleSetupOverlayProps {
  roomCode: string;
  isHost: boolean;
  currentUser: User;
  members: User[];
  puzzle: PublicPuzzle | null;
  proposal: PuzzleProposal | null;
  onProposePuzzle: (payload: {
    imageUrl: string;
    imageWidth: number;
    imageHeight: number;
    cols: number;
    rows: number;
  }) => void;
  onVoteProposal: (proposalId: string, approve: boolean) => void;
}

interface DraftImage {
  dataUrl: string;
  width: number;
  height: number;
}

export function PuzzleSetupOverlay({
  roomCode,
  isHost,
  currentUser,
  members,
  puzzle,
  proposal,
  onProposePuzzle,
  onVoteProposal,
}: PuzzleSetupOverlayProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<DraftImage | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const gridCalc = useMemo(() => {
    if (!draft) return null;
    return calculatePuzzleGrids(draft.width, draft.height);
  }, [draft]);

  useEffect(() => {
    if (gridCalc) {
      setSelectedIndex(gridCalc.defaultIndex);
    }
  }, [gridCalc]);

  const handleBlob = useCallback(async (blob: Blob) => {
    setError(null);
    try {
      const prepared = await prepareImageBlob(blob);
      setDraft(prepared);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar imagem.');
    }
  }, []);

  // Suporte silencioso a Ctrl+V para o líder quando a mesa está vazia ou o quebra-cabeça terminou
  useEffect(() => {
    if (!isHost || proposal) return;
    if (puzzle && puzzle.progress < 100) return;

    const onPaste = (e: ClipboardEvent) => {
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)
      ) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleBlob(blob);
            return;
          }
        }
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [isHost, puzzle, proposal, handleBlob]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleBlob(file);
    }
    e.target.value = '';
  };

  const handleConfirmProposal = async () => {
    if (!draft || !gridCalc) return;
    const chosen = gridCalc.options[selectedIndex] ?? gridCalc.options[0];
    setUploading(true);
    setError(null);
    try {
      const { imageUrl } = await uploadRoomImage(roomCode, draft.dataUrl);
      onProposePuzzle({
        imageUrl,
        imageWidth: draft.width,
        imageHeight: draft.height,
        cols: chosen.cols,
        rows: chosen.rows,
      });
      setDraft(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar imagem.');
    } finally {
      setUploading(false);
    }
  };

  // 1. Se existe uma proposta ativa, mostra o card de aprovação para toda a sala
  if (proposal) {
    const totalMembers = Math.max(1, members.length);
    const approvedCount = members.filter((m) => proposal.approvals.includes(m.id)).length;
    const iApproved = proposal.approvals.includes(currentUser.id);

    return createPortal(
      <div className="center-overlay">
        <section className="panel approval-card ui-interactive" aria-label="Aprovação do quebra-cabeça">
          <div className="approval-head">
            <h3>Aprovação da sala</h3>
            <span className="approval-sub">
              Enviado por <strong>{proposal.proposedBy.username}</strong>
            </span>
          </div>

          <div className="approval-preview-wrap">
            <img src={proposal.imageUrl} alt="Imagem proposta para o quebra-cabeça" className="approval-preview" />
          </div>

          <div className="approval-meta">
            <span>{proposal.pieceCount} peças</span>
            <span>
              Grade {proposal.cols} × {proposal.rows}
            </span>
            <span>
              {approvedCount}/{totalMembers} aprovaram
            </span>
          </div>

          <div className="approval-voters">
            {members.map((m) => {
              const ok = proposal.approvals.includes(m.id);
              return (
                <div
                  key={m.id}
                  className={`voter-chip ${ok ? 'approved' : ''}`}
                  title={ok ? `${m.username} aprovou` : `Aguardando ${m.username}`}
                >
                  <span className="voter-dot" style={{ backgroundColor: m.color }}>
                    {m.initial}
                  </span>
                  <span>{m.username}</span>
                  {ok && <Check size={14} aria-hidden="true" />}
                </div>
              );
            })}
          </div>

          <div className="approval-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onVoteProposal(proposal.id, false)}
            >
              <X size={16} aria-hidden="true" />
              Recusar
            </button>

            {iApproved ? (
              <button type="button" className="btn btn-secondary" disabled>
                Aguardando sala...
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onVoteProposal(proposal.id, true)}
              >
                <Check size={16} aria-hidden="true" />
                Aprovar
              </button>
            )}
          </div>
        </section>
      </div>,
      document.body
    );
  }

  // 2. Se não é o líder, não exibe botão de escolher/trocar imagem
  if (!isHost) {
    return null;
  }

  // 3. Se o líder já escolheu/colou uma imagem, mostra a escolha de quantidade de peças
  if (draft && gridCalc) {
    const chosen = gridCalc.options[selectedIndex] ?? gridCalc.options[0];
    const isSolo = members.length <= 1;

    return createPortal(
      <div className="center-overlay">
        <section className="panel approval-card ui-interactive" aria-label="Configurar quebra-cabeça">
          <div className="approval-head-row">
            <div>
              <h3>Configurar quebra-cabeça</h3>
              <span className="approval-sub">
                {draft.width} × {draft.height} px · Mín. {gridCalc.minPieces} / Máx. {gridCalc.maxPieces} peças
              </span>
            </div>
            <button
              type="button"
              className="btn-hud btn-hud-leave"
              onClick={() => setDraft(null)}
              aria-label="Trocar imagem"
              style={{ padding: 6 }}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="approval-preview-wrap">
            <img src={draft.dataUrl} alt="Prévia da imagem escolhida" className="approval-preview" />
          </div>

          <div className="piece-picker">
            <div className="piece-picker-top">
              <label htmlFor="piece-count-slider">Quantidade de peças</label>
              <strong className="piece-picker-value">
                {chosen.pieceCount} peças ({chosen.cols} × {chosen.rows})
              </strong>
            </div>

            <input
              id="piece-count-slider"
              type="range"
              min={0}
              max={gridCalc.options.length - 1}
              step={1}
              value={selectedIndex}
              onChange={(e) => setSelectedIndex(Number(e.target.value))}
              className="piece-slider"
            />

            <div className="piece-range-labels">
              <span>{gridCalc.minPieces} peças</span>
              <span>{gridCalc.maxPieces} peças</span>
            </div>
          </div>

          {error && <div className="form-error">{error}</div>}

          <div className="approval-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setDraft(null)}
              disabled={uploading}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleConfirmProposal}
              disabled={uploading}
            >
              <Upload size={16} aria-hidden="true" />
              {uploading
                ? 'Enviando...'
                : isSolo
                  ? 'Confirmar imagem'
                  : 'Enviar para aprovação'}
            </button>
          </div>
        </section>
      </div>,
      document.body
    );
  }

  // 4. Botão no topo central (apenas para o líder): "Escolher imagem" ou "Nova imagem"
  const buttonLabel = puzzle ? 'Nova imagem' : 'Escolher imagem';

  return (
    <div className="top-upload-wrap">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={handleFileChange}
        className="visually-hidden"
      />

      <button
        type="button"
        className={`btn ${puzzle ? 'btn-secondary' : 'btn-primary'} top-upload-btn ui-interactive`}
        onClick={() => fileInputRef.current?.click()}
      >
        <ImagePlus size={17} aria-hidden="true" />
        {buttonLabel}
      </button>

      {error && <div className="form-error ui-interactive">{error}</div>}
    </div>
  );
}
