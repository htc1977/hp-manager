import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router';

export function BackButton({ fallback }: { fallback: string }) {
  const navigate = useNavigate();

  function goBack() {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (typeof idx === 'number' && idx > 0) {
      navigate(-1);
      return;
    }
    navigate(fallback);
  }

  return (
    <button
      type="button"
      className="icon-button back-button"
      aria-label="Zurück"
      title="Zurück"
      onClick={goBack}
    >
      <ArrowLeft className="size-5" aria-hidden />
    </button>
  );
}
